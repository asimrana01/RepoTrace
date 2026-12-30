import assert from 'node:assert/strict';
import test from 'node:test';
import { demoFor, validSelection, dispatchTest, testStatus } from '../controllers/demoActions.js';

const sample = { githubRepoId: 1515155274, fullName: 'asimrana01/Sample_Repo' };
const orders = { githubRepoId: 1517533675, fullName: 'asimrana01/Consistent-Failure-Repo' };

test('requires both the connected repository ID and the full name', () => {
  assert.equal(demoFor({ ...sample, githubRepoId: orders.githubRepoId }), undefined);
  assert.equal(demoFor({ ...sample, fullName: 'someone/Sample_Repo' }), undefined);
  assert.equal(validSelection(undefined, { fixture: 'stable' }), false);
});

test('only accepts a single fixture supported by the chosen workflow', () => {
  for (const [project, choices] of [[sample, ['users', 'broken', 'stable', 'suite']], [orders, ['orders', 'stable', 'suite']]]) {
    const demo = demoFor(project);
    for (const fixture of ['users', 'broken', 'orders', 'stable', 'suite']) {
      assert.equal(validSelection(demo, { fixture }), choices.includes(fixture));
    }
    for (const invalid of [null, {}, { fixture: ['stable'] }, { fixture: '../stable' },
      { fixture: 'stable', ref: 'other' }, { fixture: 'stable', workflow: 'another.yml' }]) {
      assert.equal(validSelection(demo, invalid), false);
    }
  }
});

test('rejects foreign origins and invalid status IDs before accessing GitHub', async () => {
  const res = { status(code) { return { json() { return code; } }; } };
  assert.equal(await dispatchTest({ get: () => 'https://invalid.example' }, res), 403);
  assert.equal(await testStatus({ params: { runId: '../jobs' } }, res), 400);
});
