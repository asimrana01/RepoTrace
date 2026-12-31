import test from 'node:test';
import assert from 'node:assert/strict';
import { inFlight, retryStep, matchingReports } from '../src/services/progress.js';

const job = { projectId: 'project', requested: 5000, runId: 123 };
const sha = 'a'.repeat(40);
const file = 'test/orders.test.js';
const local = { projectId: job.projectId, testFile: file, sha, createdAt: new Date(6000) };

test('only match fresh local deliveries for this project, file and commit', () => {
  const old = { ...local, createdAt: new Date(0) };
  const unrelated = [old, { ...local, projectId: 'other' }, { ...local, sha: 'b'.repeat(40) },
    { ...local, testFile: 'other.test.js' }, { ...local, workflowRunId: 234 }];
  assert.deepEqual(matchingReports([...unrelated, local], job, sha, file), [local]);
  assert.deepEqual(matchingReports([local], job, undefined, file), []);
  assert.equal(matchingReports([{ ...old, lastDeliveryAt: new Date(7000) }], job, sha, file).length, 1);
  assert.equal(matchingReports([local], job, sha, '').length, 1);
});

test('match hosted reports by exact workflow, even before status arrives', () => {
  const hosted = { ...local, workflowRunId: 123 };
  assert.deepEqual(matchingReports([hosted, local], job, undefined, file), [hosted]);
});

test('never show retry six or a running state for a terminal error', () => {
  const run = { status: 'running', stage: 'test', attempts: [{ passed: false }] };
  assert.equal(retryStep(run), 'Running Docker retry 2 of 5');
  assert.match(retryStep({ ...run, attempts: Array(5) }), /classifying/);
  assert.equal(inFlight({ status: 'error' }), false);
  assert.equal(inFlight({ status: 'received' }), true);
});

test('a second run or rerun on the same commit selects only its own evidence', () => {
  const first = { ...local, workflowRunId: 123, workflowRunAttempt: 1 };
  const rerun = { ...first, workflowRunAttempt: 2 };
  const other = { ...first, workflowRunId: 124 };
  const runs = [other, rerun, first, local];
  assert.deepEqual(matchingReports(runs, job, sha, file, 1), [first]);
  assert.deepEqual(matchingReports(runs, job, sha, file, 2), [rerun]);
  assert.deepEqual(matchingReports(runs, job, sha, file, 3), []);
  assert.deepEqual(matchingReports(runs, { ...job, runId: 124 }, sha, file), [other]);
});
