import { EventEmitter } from 'node:events';

// Queue and API share one process. Only the current step is transient. Attempts
// and verdicts remain in MongoDB and interrupted jobs restart from checkout.
const stages = new Map();
const updates = new EventEmitter();

export function stageFor(run) {
  return run.status === 'running' ? stages.get(String(run._id)) : undefined;
}

export function runChanged(project, runId, stage) {
  if (stage) stages.set(String(runId), stage);
  else if (runId) stages.delete(String(runId));
  updates.emit(String(project.userId), String(project._id));
}

export function watchRuns(req, res) {
  // Send invalidations only. The normal project endpoint rechecks ownership
  // and the current session before returning any results or logs.
  const owner = String(req.session.userId);
  res.set({ 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' });
  res.write('retry: 3000\n\n');
  const notify = id => res.write('data: ' + id + '\n\n');
  updates.on(owner, notify);
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 20000);
  res.on('close', () => {
    clearInterval(heartbeat);
    updates.off(owner, notify);
  });
}
