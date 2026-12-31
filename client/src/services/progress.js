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

// A GitHub rerun keeps the run ID but increments the attempt number.
export function matchingReports(runs, job, sha, file, attempt) {
  const candidates = runs.filter(r => r.projectId === job.projectId && (!file || r.testFile === file));
  const exact = candidates.filter(r => r.workflowRunId && r.workflowRunId === job.runId);
  if (exact.length) {
    const latest = attempt ?? Math.max(...exact.map(r => r.workflowRunAttempt || 1));
    return exact.filter(r => (r.workflowRunAttempt || 1) === latest);
  }
  if (!sha) return [];
  return candidates.filter(r => !r.workflowRunId && r.sha === sha &&
    Date.parse(r.lastDeliveryAt || r.createdAt) >= job.requested);
}
