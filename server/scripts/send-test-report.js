import crypto from 'node:crypto';
import { parseArgs } from 'node:util';

function usageAndExit(message) {
  if (message) {
    console.error(`Error: ${message}\n`);
  }
  console.error(
    'Usage:\n' +
      '  node server/scripts/send-test-report.js \\\n' +
      '    --repo owner/name \\\n' +
      '    --sha <40-char-hex-sha> \\\n' +
      '    --test-file test/users.test.js \\\n' +
      '    [--secret <hex-secret>]   (or set REPROTRACE_SECRET) \\\n' +
      '    [--url http://localhost:3000]',
  );
  process.exit(1);
}

let values;
try {
  ({ values } = parseArgs({
    options: {
      url: { type: 'string', default: 'http://localhost:3000' },
      secret: { type: 'string' },
      repo: { type: 'string' },
      sha: { type: 'string' },
      'test-file': { type: 'string' },
    },
    strict: true,
  }));
} catch (err) {
  usageAndExit(err.message);
}

const baseUrl = (values.url || '').trim().replace(/\/+$/, '');
const secret = values.secret || process.env.REPROTRACE_SECRET || '';
const repo = values.repo || '';
const sha = values.sha || '';
const testFile = values['test-file'] || '';

if (!baseUrl) {
  usageAndExit('Missing --url value.');
}
if (!secret) {
  usageAndExit('Missing --secret or REPROTRACE_SECRET environment variable.');
}
if (!repo) {
  usageAndExit('Missing --repo (for example, owner/name).');
}
if (!sha) {
  usageAndExit('Missing --sha (40-character hex commit SHA).');
}
if (!testFile) {
  usageAndExit('Missing --test-file (for example, test/users.test.js).');
}

const body = JSON.stringify({ repo, sha, testFile });
const signature = crypto.createHmac('sha256', secret).update(body, 'utf8').digest('hex');

const targetUrl = `${baseUrl}/webhook`;

try {
  const response = await fetch(targetUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-signature-256': `sha256=${signature}`,
    },
    body,
  });

  const text = await response.text();
  console.log(`POST ${targetUrl} -> HTTP ${response.status}`);
  console.log(text);

  if (!response.ok) {
    process.exit(1);
  }
} catch (err) {
  console.error(`Request failed: ${err.message}`);
  process.exit(1);
}
