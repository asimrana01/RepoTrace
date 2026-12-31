export const inFlight = run => run.status === 'received' || run.status === 'running';

export function retryStep(run) {
  if (run.status === 'received') return 'Queued for Docker';
  const n = run.attempts.length;
  if (n === 5) return 'Finishing cleanup and classifying results';
  switch (run.stage) {
    case 'checkout': return 'Checking out the failed commit';
    case 'node': return 'Preparing the Node.js Docker image';
    case 'postgres': return 'Preparing the PostgreSQL Docker image';
    case 'install': return 'Installing dependencies in Docker';
    case 'database': return 'Starting PostgreSQL for retry ' + (n + 1) + ' of 5';
    case 'test': return 'Running Docker retry ' + (n + 1) + ' of 5';
    case 'cleanup': return 'Cleaning up after retry ' + n + ' of 5';
    default: return 'Preparing Docker retries';
  }
}

// Hosted reports have a workflow ID. Local webhooks identify a commit and
// file, so also require a new delivery to avoid presenting old results as new.
export function matchingReports(runs, job, sha, file) {
  return runs.filter(run => {
    if (run.projectId !== job.projectId) return false;
    if (run.workflowRunId) return run.workflowRunId === job.runId;
    if (!sha || run.sha !== sha || (file && run.testFile !== file)) return false;
    return Date.parse(run.lastDeliveryAt || run.createdAt) >= job.requested;
  });
}
