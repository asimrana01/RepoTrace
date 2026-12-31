import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { runChanged, stageFor, watchRuns } from '../runner/progress.js';

test('progress is private to the project owner and cleared on completion', () => {
  const project = { _id: 'repo', userId: 'owner' };
  const run = { _id: 'run', status: 'running' };
  const messages = [];
  const res = Object.assign(new EventEmitter(), { set() {}, write: data => messages.push(data) });
  watchRuns({ session: { userId: 'owner' } }, res);
  try {
    runChanged({ ...project, userId: 'other' });
    assert.equal(messages.length, 1);
    runChanged(project, run._id, 'checkout');
    assert.equal(messages[1], 'data: repo\n\n');
    assert.equal(stageFor(run), 'checkout');
    runChanged(project, run._id, 'test');
    assert.equal(stageFor(run), 'test');
    assert.equal(stageFor({ ...run, status: 'error' }), undefined);
    runChanged(project, run._id);
    assert.equal(stageFor(run), undefined);
  } finally {
    res.emit('close');
  }
  runChanged(project);
  assert.equal(messages.length, 4);
});
