import test from 'node:test';
import assert from 'node:assert/strict';
import { registry } from '../src/services/reprotraceApi.js';
import { matchingReports } from '../src/services/progress.js';

test('initial passes are selectable but do not dilute retry flakiness', () => {
  const pass = { projectId: 'p', testFile: 'test/users.test.js', workflowRunId: 16, status: 'passed' };
  const mixed = { ...pass, workflowRunId: 17, status: 'flaky' };
  const runs = [pass, mixed];
  assert.deepEqual(matchingReports(runs, {projectId: 'p', runId: 16}, null, pass.testFile), [pass]);
  assert.equal(registry(runs, false)[0].rate, 100);
  assert.equal(registry(runs, false)[0].run, mixed);
});
