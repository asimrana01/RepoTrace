export const catalog = [
  'auth-api',
  'orders-service',
  'search-indexer',
  'payments-gateway',
  'notification-service',
].map((name, index) => ({
  id: name,
  githubRepoId: index + 1,
  fullName: 'acme-labs/' + name,
  defaultBranch: 'main',
}));

export const sampleUser = { name: 'Muhammad Asim', username: 'asimsadiq' };
const tests = [
  [
    'auth-session',
    'rotates the refresh token once',
    'Expected: 1 active session\n    Received: 2 active sessions',
    42,
  ],
  [
    'order-checkout',
    'accepts the payment callback',
    'Expected: 201 Created\n    Received: 409 Conflict',
    28,
  ],
  ['index-refresh', 'waits for the new document', 'Expected document count: 1\n    Received: 0', 14],
  ['token-expiry', 'rejects an expired token', 'Expected: 401 Unauthorized\n    Received: 200 OK', 12],
  ['cart-update', 'returns the updated item count', 'Expected quantity: 2\n    Received: 1', 8],
  ['search-query', 'returns the first page', 'Expected 10 results, received 0'],
  ['user-profile', 'loads the active user', 'Expected: 200 OK\n    Received: 503 Service Unavailable'],
  [
    'inventory-sync',
    'reads the current stock level',
    'error: relation "stock_snapshots" does not exist\n    at pg-pool/index.js:45:11',
  ],
  ['worker-retry', 'schedules the next batch', 'Expected mock to be called once, received 0 calls'],
];
const file = (index) => `tests/integration/${tests[index][0]}.test.js`;
export const historicalRates = Object.fromEntries(
  tests.slice(0, 5).map((test, i) => [file(i), test[3]]),
);

function attempt(index, number, passed, seed) {
  const [, title, detail] = tests[index];
  const durationMs = 986 + ((seed * 353 + number * 193) % 1532);
  const result = passed ? 'passed' : 'failed';
  const failure = passed
    ? ''
    : `
  ● ${title}

    ${detail}

      at Object.<anonymous> (${file(index)}:48:19)
      at processTicksAndRejections (node:internal/process/task_queues:95:5)
`;
  const log = `$ npx jest --runInBand --runTestsByPath ${file(index)}
Node.js 22 · PostgreSQL 16 · container rt-${seed + 101}-${number}
${passed ? 'PASS' : 'FAIL'} ${file(index)}
  ${passed ? '✓' : '✕'} ${title} (${durationMs} ms)
${failure}
Test Suites: 1 ${result}, 1 total
Tests:       1 ${result}, 1 total
Snapshots:   0 total
Time:        ${durationMs / 1000} s`;
  return { number, passed, durationMs, log };
}

// Daily CI reports and the subset confirmed flaky, oldest first.
const totals = [
  1, 2, 3, 2, 1, 3, 4, 3, 2, 4, 1, 2, 3, 1, 4, 3, 2, 4, 3, 5, 2, 3, 4, 2, 5, 4, 3, 5, 2, 4,
];
const flaky = [0, 1, 2, 1, 1, 1, 2, 0, 1, 2, 0, 1, 1, 0, 2, 1, 0, 1, 1, 2, 0, 1, 2, 1, 2, 1, 0, 2, 1, 2];

export function sampleRuns(now = new Date()) {
  const runs = [];
  let intermittent = 0,
    stable = 0;
  for (let day = 0; day < totals.length; day++) {
    const i = totals.length - day - 1;
    for (let j = 0; j < totals[i]; j++) {
      const n = runs.length;
      const isFlaky = j < flaky[i];
      const consistent = !isFlaky && stable++ % 4 === 0;
      const index = isFlaky ? intermittent++ % 5 : consistent ? 7 : [5, 6, 8][n % 3];
      const status = isFlaky ? 'flaky' : consistent ? 'consistently_failing' : 'not_reproduced';
      const date = new Date(now);
      date.setDate(now.getDate() - day);
      if (day) date.setHours(21 - j * 4, (13 * n) % 60);
      else
        date.setTime(Math.max(new Date(now).setHours(0, 0, 0, 0), now - [12, 56, 98, 143][j] * 60000));
      const pattern = n % 2 ? [false, false, true, true, true] : [false, true, false, true, false];
      runs.push({
        id: String(2481 - n),
        projectId: catalog[index % 3].id,
        testFile: file(index),
        status,
        sha:
          ['7a3f91c', 'd8b2e44', 'c42a0f1', 'b10d29e'][n] ||
          (((n + 81) * 2654435761) >>> 0).toString(16).padStart(8, '0').slice(0, 7),
        branch:
          ['feat/session-refresh', 'fix/checkout-timeout', 'main', 'chore/jest-workers'][n] || 'main',
        createdAt: date.toISOString(),
        validated: isFlaky && [0, 2, 4].includes(index) && (day < 14 ? intermittent < 16 : index !== 2),
        attempts: pattern.map((pass, k) => attempt(index, k + 1, isFlaky ? pass : !consistent, n)),
      });
    }
  }
  return runs;
}

export const reports = [
  {
    id: 'auth',
    file: file(0),
    category: 'Shared Database State',
    confidence: 94,
    cause:
      'Two Jest workers reuse the same account. A session left by one worker appears in the other worker’s query, so the refresh test sometimes finds two active sessions.',
    evidence:
      'Three of five runs returned two rows for the same user. Assigning each test a unique user isolates the session query.',
    validation: '30/30 container reruns passed',
    diff: `diff --git a/tests/integration/auth-session.test.js b/tests/integration/auth-session.test.js
--- a/tests/integration/auth-session.test.js
+++ b/tests/integration/auth-session.test.js
@@ -1,8 +1,10 @@
+import { randomUUID } from 'node:crypto';
 import request from 'supertest';
 import app from '../../src/app.js';
 import { seedUser, removeUser } from '../fixtures/users.js';
 
-const userId = 'refresh-test';
+let userId;
 
 beforeEach(async () => {
+  userId = randomUUID();
   await seedUser(userId);
@@ -11,5 +13,5 @@
-afterAll(async () => {
+afterEach(async () => {
   await removeUser(userId);
 });
 
 describe('session refresh', () => {
`,
  },
  {
    id: 'checkout',
    file: file(1),
    category: 'Async Race Condition',
    confidence: 81,
    cause:
      'The payment callback can arrive before PostgreSQL commits the order. The callback handler cannot find the order and returns HTTP 409.',
    evidence:
      'The callback preceded COMMIT in both failing attempts. Increasing the timeout, retrying the lookup and delaying the callback each left at least one failing rerun.',
    validation: '3/3 patch attempts failed validation',
  },
];
