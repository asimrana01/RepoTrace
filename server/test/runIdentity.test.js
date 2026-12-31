import assert from 'node:assert/strict';
import test from 'node:test';
import { createHmac } from 'node:crypto';
import { encryptToken } from '../config/crypto.js';
import { handleWebhook } from '../controllers/webhookController.js';
import { Run } from '../models/Run.js';
import { Project } from '../models/Project.js';
import { ensureRunIndexes } from '../config/runIndexes.js';

test('webhook redeliveries only select the signed run and attempt', async t => {
  const secret = 'local test fixture';
  const project = { _id: 'project', userId: 'user', webhookSecret: encryptToken(secret) };
  t.mock.method(Project, 'findOne', () => ({ select: () => ({ lean: async () => project }) }));
  const writes = [];
  t.mock.method(Run, 'create', async record => {
    writes.push(record);
    throw Object.assign(new Error('duplicate'), { code: 11000 });
  });
  t.mock.method(Run, 'findOneAndUpdate', filter => {
    const { status, ...identity } = writes.at(-1);
    assert.deepEqual(filter, identity);
    return { lean: async () => ({ ...identity, _id: 'report', status: 'flaky' }) };
  });
  async function deliver(fields) {
    const body = Buffer.from(JSON.stringify({
      repo: 'test/orders', sha: 'a'.repeat(40), testFile: 'test/orders.test.js', ...fields,
    }));
    const get = () => 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
    const res = { status: code => ({ json: data => ({ code, ...data }) }) };
    return handleWebhook({ body, get }, res);
  }
  for (const [workflowRunId, workflowRunAttempt] of [[101,1], [102,1], [102,2]]) {
    const result = await deliver({ workflowRunId, workflowRunAttempt });
    assert.equal(result.duplicate, true);
    assert.equal(result.run.workflowRunId, workflowRunId);
    assert.equal(result.run.workflowRunAttempt, workflowRunAttempt);
  }
  for (const fields of [{ workflowRunId: 3 }, { workflowRunAttempt: 1 },
    { workflowRunId: 123, workflowRunAttempt: 0 }, { workflowRunId: '123', workflowRunAttempt: 1 }]) {
    assert.equal((await deliver(fields)).code, 400);
  }
  assert.equal(writes.length, 3);
});

test('index migration verifies the replacement before removing only the old constraint', async () => {
  const dropped = [];
  const legacy = { name: 'projectId_1_sha_1_testFile_1', unique: true, key: { projectId: 1, sha: 1, testFile: 1 } };
  const indexes = [legacy, { name: 'unrelated' }];
  const model = { createIndexes: async () => {}, collection: {
    indexes: async () => indexes, dropIndex: async name => dropped.push(name),
  } };
  await assert.rejects(ensureRunIndexes(model));
  assert.deepEqual(dropped, []);
  const [key, opts] = Run.schema.indexes().find(([,o]) => o.name === 'unique_workflow_file');
  assert.deepEqual(Object.keys(key), ['projectId', 'sha', 'testFile', 'workflowRunId', 'workflowRunAttempt']);
  indexes.push({ key, ...opts });
  await ensureRunIndexes(model);
  assert.deepEqual(dropped, [legacy.name]);
});
