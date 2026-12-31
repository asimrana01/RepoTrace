import { Project } from '../models/Project.js';
import { Run } from '../models/Run.js';
import { executeRun } from './dockerRunner.js';

const pendingQueue = [];
const queuedIds = new Set();
let isProcessing = false;

async function processNext() {
  if (isProcessing || pendingQueue.length === 0) {
    return;
  }

  isProcessing = true;
  const runId = pendingQueue.shift();

  try {
    const run = await Run.findById(runId).lean();
    if (!run || (run.status !== 'received' && run.status !== 'running')) {
      return;
    }

    const project = await Project.findById(run.projectId).select('fullName userId').lean();
    if (!project) {
      return;
    }

    const claimed = await Run.findOneAndUpdate(
      { _id: run._id, status: 'received' },
      { $set: { status: 'running', attempts: [], errorMessage: '' } },
      { returnDocument: 'after' },
    ).lean();

    if (!claimed) {
      return;
    }

    await executeRun(claimed, project);
  } catch (err) {
    console.error(`Queue worker error for run ${runId}:`, err.message);
  } finally {
    queuedIds.delete(runId);
    isProcessing = false;
    if (pendingQueue.length > 0) {
      setImmediate(() => {
        processNext();
      });
    }
  }
}

export function enqueueRun(runId) {
  if (!runId) {
    return;
  }

  const normalizedId = String(runId);
  if (queuedIds.has(normalizedId)) {
    return;
  }

  queuedIds.add(normalizedId);
  pendingQueue.push(normalizedId);

  if (!isProcessing) {
    setImmediate(() => {
      processNext();
    });
  }
}

export async function requeueIncompleteRuns() {
  const incompleteRuns = await Run.find({
    status: { $in: ['received', 'running'] },
  })
    .sort({ createdAt: 1 })
    .select('_id status')
    .lean();

  if (incompleteRuns.length === 0) {
    return;
  }

  await Run.updateMany(
    { _id: { $in: incompleteRuns.map((run) => run._id) }, status: 'running' },
    { $set: { status: 'received', attempts: [], errorMessage: '' } },
  );

  for (const run of incompleteRuns) {
    enqueueRun(run._id.toString());
  }

  console.log(`Requeued ${incompleteRuns.length} incomplete run(s).`);
}
