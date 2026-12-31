import { runChanged } from '../runner/progress.js';
import crypto from 'node:crypto';
import { decryptToken } from '../config/crypto.js';
import { Project } from '../models/Project.js';
import { Run } from '../models/Run.js';
import { enqueueRun } from '../runner/runQueue.js';

const SIGNATURE_HEADER_REGEX = /^sha256=([0-9a-fA-F]{64})$/;
const SHA_REGEX = /^[0-9a-f]{40}$/i;
const WINDOWS_DRIVE_REGEX = /^[A-Za-z]:/;
const UNSAFE_PATH_CHARS_REGEX = /[\x00-\x1f\x7f\\;|`$&<>(){}!'"*?\r\n\t]/;
const MAX_TEST_FILE_LENGTH = 500;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function serializeAttempt(attempt) {
  return {
    number: attempt.number,
    passed: Boolean(attempt.passed),
    durationMs: attempt.durationMs,
    log: typeof attempt.log === 'string' ? attempt.log : '',
  };
}

function serializeRun(doc) {
  return {
    id: doc._id.toString(),
    projectId: doc.projectId.toString(),
    sha: doc.sha,
    workflowRunId: doc.workflowRunId,
    workflowRunAttempt: doc.workflowRunAttempt,
    testFile: doc.testFile,
    status: doc.status,
    attempts: Array.isArray(doc.attempts) ? doc.attempts.map(serializeAttempt) : [],
    errorMessage: typeof doc.errorMessage === 'string' ? doc.errorMessage : '',
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : doc.updatedAt,
  };
}

function verifySignature(rawBody, signatureHex, secret) {
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest();
  const actual = Buffer.from(signatureHex, 'hex');

  if (expected.length !== actual.length) {
    return false;
  }

  return crypto.timingSafeEqual(expected, actual);
}

function isSafeTestFilePath(value) {
  if (typeof value !== 'string') {
    return false;
  }

  if (value.length === 0 || value.length > MAX_TEST_FILE_LENGTH) {
    return false;
  }

  if (value.trim() !== value) {
    return false;
  }

  if (value.startsWith('-') || value.startsWith('/') || value.endsWith('/')) {
    return false;
  }

  if (!value.endsWith('.test.js')) {
    return false;
  }

  if (WINDOWS_DRIVE_REGEX.test(value) || UNSAFE_PATH_CHARS_REGEX.test(value)) {
    return false;
  }

  const segments = value.split('/');
  for (const segment of segments) {
    if (segment.length === 0 || segment === '.' || segment === '..') {
      return false;
    }
  }

  return true;
}

export async function handleWebhook(req, res) {
  if (!Buffer.isBuffer(req.body)) {
    return res.status(400).json({ error: 'Expected a raw JSON request body.' });
  }

  const rawBody = req.body;
  let payload;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Request body must be valid JSON.' });
  }

  if (!isPlainObject(payload)) {
    return res.status(400).json({ error: 'Request body must be a JSON object.' });
  }

  const { repo, sha, testFile } = payload;
  if (typeof repo !== 'string' || repo.length === 0) {
    return res.status(400).json({ error: 'repo must be a non-empty string.' });
  }

  const signatureHeader = req.get('x-signature-256');
  const signatureMatch =
    typeof signatureHeader === 'string' ? signatureHeader.match(SIGNATURE_HEADER_REGEX) : null;
  if (!signatureMatch) {
    return res.status(401).json({ error: 'Invalid webhook signature or unknown repository.' });
  }

  const project = await Project.findOne({ fullName: repo }).select('+webhookSecret').lean();
  if (!project) {
    return res.status(401).json({ error: 'Invalid webhook signature or unknown repository.' });
  }

  let webhookSecret;
  try {
    webhookSecret = decryptToken(project.webhookSecret);
  } catch (err) {
    console.error('Failed to decrypt project webhook secret:', err.message);
    return res.status(500).json({ error: 'Could not verify webhook signature.' });
  }

  if (!verifySignature(rawBody, signatureMatch[1], webhookSecret)) {
    return res.status(401).json({ error: 'Invalid webhook signature or unknown repository.' });
  }

  if (typeof sha !== 'string' || !SHA_REGEX.test(sha)) {
    return res.status(400).json({ error: 'sha must be a valid 40-character hex commit SHA.' });
  }

  if (!isSafeTestFilePath(testFile)) {
    return res.status(400).json({
      error: 'testFile must be a safe relative path ending in .test.js.',
    });
  }

  const { workflowRunId, workflowRunAttempt } = payload;
  const identified = workflowRunId !== undefined || workflowRunAttempt !== undefined;
  if (identified && ![workflowRunId, workflowRunAttempt].every(n => Number.isSafeInteger(n) && n > 0)) {
    return res.status(400).json({ error: 'workflowRunId and workflowRunAttempt must both be positive integers.' });
  }

  // Equality on null also matches pre-upgrade records with missing fields.
  const identity = {
    projectId: project._id, sha: sha.toLowerCase(), testFile,
    workflowRunId: workflowRunId ?? null,
    workflowRunAttempt: workflowRunAttempt ?? null,
  };
  try {
    const created = await Run.create({ ...identity, status: 'received' });

    res.status(201).json({ run: serializeRun(created), duplicate: false });
    runChanged(project);
    enqueueRun(created._id.toString());
    return;
  } catch (err) {
    if (err?.code === 11000) {
      // A redelivery of the same Actions attempt must never erase its outcome.
      const resetRun = !identified && await Run.findOneAndUpdate(
        { ...identity, status: 'error' },
        {
          $set: {
            status: 'received',
            lastDeliveryAt: new Date(),
            attempts: [],
            errorMessage: '',
          },
        },
        { returnDocument: 'after' },
      ).lean();

      if (resetRun) {
        res.status(200).json({ run: serializeRun(resetRun), duplicate: true });
        runChanged(project);
        enqueueRun(resetRun._id.toString());
        return;
      }

      // Keep the original verdict and timestamps when a signed delivery is reused.
      const existing = await Run.findOneAndUpdate(identity,
        { $set: { lastDeliveryAt: new Date() } }, { returnDocument: 'after', timestamps: false }).lean();

      if (existing) {
        runChanged(project);
        return res.status(200).json({ run: serializeRun(existing), duplicate: true });
      }
    }
    throw err;
  }
}
