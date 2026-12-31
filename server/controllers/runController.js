import { stageFor } from '../runner/progress.js';
import mongoose from 'mongoose';
import { Project } from '../models/Project.js';
import { ActionsRun } from '../models/ActionsRun.js';
import { Run } from '../models/Run.js';
import { invalidateUserAuth } from '../utils/github.js';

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
    testFile: doc.testFile,
    branch: doc.branch,
    workflowRunId: doc.workflowRunId,
    workflowRunAttempt: doc.workflowRunAttempt,
    jobId: doc.jobId,
    status: doc.status,
    stage: stageFor(doc),
    lastDeliveryAt: doc.lastDeliveryAt,
    attempts: Array.isArray(doc.attempts) ? doc.attempts.map(serializeAttempt) : [],
    errorMessage: typeof doc.errorMessage === 'string' ? doc.errorMessage : '',
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : doc.updatedAt,
  };
}

export async function listProjectRuns(req, res) {
  const { userId } = req.session;
  if (!mongoose.isValidObjectId(userId)) {
    return invalidateUserAuth(req, res, null);
  }

  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(404).json({ error: 'Project not found.' });
  }

  const project = await Project.findOne({ _id: id, userId }).select('_id').lean();
  if (!project) {
    return res.status(404).json({ error: 'Project not found.' });
  }

  const lists = await Promise.all([Run, ActionsRun].map(Model => Model.find({ projectId: project._id }).select('-review').lean()));
  const runs = lists.flat().sort((a, b) => b.createdAt - a.createdAt);
  return res.status(200).json({ runs: runs.map(serializeRun) });
}
