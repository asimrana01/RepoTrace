import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { decryptToken, encryptToken } from '../config/crypto.js';
import { Project } from '../models/Project.js';
import { ActionsRun } from '../models/ActionsRun.js';
import { Run } from '../models/Run.js';
import { User } from '../models/User.js';
import { demoFixtures } from './demoActions.js';
import {
  buildRateLimitInfo,
  FETCH_TIMEOUT_MS,
  getGitHubHeaders,
  GITHUB_API_ORIGIN,
  invalidateUserAuth,
  isRateLimitedResponse,
} from '../utils/github.js';

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function serializeProject(doc) {
  return {
    id: doc._id.toString(),
    githubRepoId: doc.githubRepoId,
    fullName: doc.fullName,
    testFixtures: demoFixtures(doc),
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
  };
}

function respondAlreadyConnected(res, existingProject, userId) {
  if (existingProject && String(existingProject.userId) === String(userId)) {
    return res.status(409).json({
      error: 'This repository is already connected.',
      code: 'already_connected',
      projectId: existingProject._id.toString(),
    });
  }

  return res.status(409).json({
    error: 'This repository is already connected.',
    code: 'already_connected',
  });
}

export async function createProject(req, res) {
  if (!isPlainObject(req.body)) {
    return res.status(400).json({ error: 'Request body must contain only githubRepoId.' });
  }

  const keys = Object.keys(req.body);
  if (keys.length !== 1 || keys[0] !== 'githubRepoId') {
    return res.status(400).json({ error: 'Request body must contain only githubRepoId.' });
  }

  const { githubRepoId } = req.body;
  if (typeof githubRepoId !== 'number' || !Number.isSafeInteger(githubRepoId) || githubRepoId <= 0) {
    return res.status(400).json({ error: 'githubRepoId must be a positive integer.' });
  }

  const { userId } = req.session;
  if (!mongoose.isValidObjectId(userId)) {
    return invalidateUserAuth(req, res, null);
  }

  const user = await User.findById(userId).select('githubId +encryptedAccessToken').lean();
  if (!user || !user.encryptedAccessToken) {
    return invalidateUserAuth(req, res, userId);
  }

  let accessToken;
  try {
    accessToken = decryptToken(user.encryptedAccessToken);
  } catch (err) {
    console.error('Failed to decrypt stored GitHub token:', err.message);
    return invalidateUserAuth(req, res, userId);
  }

  let response;
  try {
    response = await fetch(`${GITHUB_API_ORIGIN}/repositories/${githubRepoId}`, {
      headers: getGitHubHeaders(accessToken),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    console.error('GitHub repository lookup failed:', err.message);
    return res.status(502).json({
      error: 'Could not reach GitHub. Please check your connection and try again.',
    });
  }

  if (response.status === 401) {
    return invalidateUserAuth(req, res, userId);
  }

  if (response.status === 403 || response.status === 429) {
    const bodyText = await response.text().catch(() => '');
    if (isRateLimitedResponse(response, bodyText)) {
      const rateLimit = buildRateLimitInfo(response);
      if (rateLimit.retryAfterSeconds != null) {
        res.set('Retry-After', String(rateLimit.retryAfterSeconds));
      }
      return res.status(429).json({
        error: rateLimit.message,
        code: 'rate_limited',
        retryAt: rateLimit.retryAt,
      });
    }

    console.error(`GitHub repository lookup returned HTTP ${response.status}.`);
    return res.status(502).json({
      error: 'Could not verify this repository on GitHub. Please try again.',
    });
  }

  if (response.status === 404) {
    return res.status(404).json({
      error: 'Repository not found on GitHub or is not publicly accessible.',
    });
  }

  if (!response.ok) {
    console.error(`GitHub repository lookup returned HTTP ${response.status}.`);
    return res.status(502).json({
      error: 'Could not verify this repository on GitHub. Please try again.',
    });
  }

  let repo;
  try {
    repo = await response.json();
  } catch {
    return res.status(502).json({
      error: 'GitHub returned an unreadable repository response. Please try again.',
    });
  }

  if (!isPlainObject(repo) || repo.id !== githubRepoId) {
    return res.status(502).json({
      error: 'GitHub returned an unexpected repository response. Please try again.',
    });
  }

  const isPublic =
    repo.private === false &&
    (!('visibility' in repo) || repo.visibility == null || repo.visibility === 'public');
  if (!isPublic) {
    return res.status(403).json({
      error: 'Only public repositories can be connected.',
    });
  }

  if (repo.owner?.id == null || String(repo.owner.id) !== String(user.githubId)) {
    return res.status(403).json({
      error: 'You can only connect public repositories that you own.',
    });
  }

  if (typeof repo.full_name !== 'string' || repo.full_name.trim().length === 0) {
    return res.status(502).json({
      error: 'GitHub returned an unexpected repository response. Please try again.',
    });
  }

  const existing = await Project.findOne({ githubRepoId: repo.id }).select('_id userId').lean();
  if (existing) {
    return respondAlreadyConnected(res, existing, user._id);
  }

  const webhookSecretPlain = crypto.randomBytes(32).toString('hex');
  const encryptedWebhookSecret = encryptToken(webhookSecretPlain);

  let created;
  try {
    created = await Project.create({
      userId: user._id,
      githubRepoId: repo.id,
      fullName: repo.full_name.trim(),
      webhookSecret: encryptedWebhookSecret,
    });
  } catch (err) {
    if (err?.code === 11000) {
      const conflict = await Project.findOne({ githubRepoId: repo.id }).select('_id userId').lean();
      return respondAlreadyConnected(res, conflict, user._id);
    }
    throw err;
  }

  return res.status(201).json({ project: serializeProject(created) });
}

export async function listProjects(req, res) {
  const { userId } = req.session;
  if (!mongoose.isValidObjectId(userId)) {
    return invalidateUserAuth(req, res, null);
  }

  const projects = await Project.find({ userId }).sort({ createdAt: -1 }).lean();
  return res.status(200).json({ projects: projects.map(serializeProject) });
}

export async function getProject(req, res) {
  const { userId } = req.session;
  if (!mongoose.isValidObjectId(userId)) {
    return invalidateUserAuth(req, res, null);
  }

  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(404).json({ error: 'Project not found.' });
  }

  const project = await Project.findOne({ _id: id, userId }).select('+webhookSecret').lean();
  if (!project) {
    return res.status(404).json({ error: 'Project not found.' });
  }

  let webhookSecret;
  try {
    webhookSecret = decryptToken(project.webhookSecret);
  } catch (err) {
    console.error('Failed to decrypt project webhook secret:', err.message);
    return res.status(500).json({ error: 'Could not read the project webhook secret.' });
  }

  return res.status(200).json({
    project: {
      ...serializeProject(project),
      webhookSecret,
    },
  });
}

export async function deleteProject(req, res) {
  const { userId } = req.session;
  if (!mongoose.isValidObjectId(userId)) {
    return invalidateUserAuth(req, res, null);
  }

  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(404).json({ error: 'Project not found.' });
  }

  const deleted = await Project.findOneAndDelete({ _id: id, userId }).lean();
  if (!deleted) {
    return res.status(404).json({ error: 'Project not found.' });
  }

  await Promise.all([Run, ActionsRun].map(Model => Model.deleteMany({ projectId: deleted._id })));

  return res.status(204).end();
}
