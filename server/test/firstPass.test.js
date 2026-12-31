import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { readReports } from '../runner/actionsSync.js';
import { ActionsRun } from '../models/ActionsRun.js';
import { Run } from '../models/Run.js';

const testFile = 'test/users.test.js';
const initial = { number: 1, passed: true, durationMs: 323, log: 'ok 1 - new user is saved' };
const retries = Array.from({length: 5}, (_, i) => ({ ...initial, number: i + 1 }));

function notice(attempts, firstPass) {
  const data = gzipSync(JSON.stringify({ testFile, attempts, firstPass })).toString('base64');
  return { message: ['REPROTRACE_V2', randomUUID(), 1, 1, data].join(' ') };
}

test('keep first passes and five passing retries distinct in hosted reports', () => {
  const results = readReports([
    notice([initial], true),
    notice(retries),
    notice([{ ...initial, passed: false }, ...retries.slice(1)], false),
  ]);
  assert.deepEqual(results.map(r => r.status), ['passed','not_reproduced','flaky']);
  assert.deepEqual(results[0].attempts, [initial]);
  assert.ok(ActionsRun.schema.path('status').enumValues.includes('passed'));
  assert.ok(!Run.schema.path('status').enumValues.includes('passed'));
});

test('never infer a first pass from a partial retry batch or a failing test', t => {
  t.mock.method(console, 'warn', () => {});
  assert.deepEqual(readReports([
    notice([initial]), notice([initial], false), notice([{ ...initial, passed: false }], true),
    notice(retries, true), notice([initial], 'true'),
  ]), []);
});
