import { execFile } from 'node:child_process';
import path from 'node:path';
import { env } from '../config/env.js';
import { decryptToken } from '../config/crypto.js';
import { User } from '../models/User.js';
import { Project } from '../models/Project.js';
import { GITHUB_API_ORIGIN, getGitHubHeaders } from '../utils/github.js';

// Only these public demo repositories have the known ci.yml workflow_dispatch contract.
const demos = [
  { id: 1515155274, repo: 'asimrana01/Sample_Repo', fixtures: ['users', 'broken', 'stable', 'suite'] },
  { id: 1517533675, repo: 'asimrana01/Consistent-Failure-Repo', fixtures: ['orders', 'stable', 'suite'] },
];
const enabled = process.env.REPROTRACE_DESKTOP_ACTIONS === '1' && !env.isProduction && process.platform === 'win32';
const pending = new Set();

export function demoFor(project) {
  return demos.find(d => d.id === project.githubRepoId && d.repo === project.fullName);
}

export function demoFixtures(project) {
  return enabled ? demoFor(project)?.fixtures : undefined;
}

export function validSelection(demo, body) {
  return !!demo && !!body && Object.keys(body).length === 1 && demo.fixtures.includes(body.fixture);
}

async function context(req, res) {
  const { id } = req.params;
  const { userId } = req.session;
  if (!enabled || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) {
    res.status(403).json({ error: 'Use the desktop launcher to enable test runs.' });
    return;
  }
  const project = /^[a-f0-9]{24}$/.test(id) && await Project.findOne({ _id: id, userId }).lean();
  const demo = project && demoFor(project);
  if (!demo) {
    res.status(404).json({ error: 'This project has no supported demo workflow.' });
    return;
  }
  const user = await User.findById(userId).select('githubId username +encryptedAccessToken').lean();
  if (!user?.encryptedAccessToken || user.username !== demo.repo.split('/')[0]) {
    res.status(403).json({ error: 'Sign in as the repository owner to run this workflow.' });
    return;
  }
  return { demo, user };
}

// Use the Desktop user's existing Git Credential Manager session only for dispatch.
// Never prompt, log the response, store its token, or accept a client-supplied remote.
function desktopToken() {
  return new Promise((resolve, reject) => {
    const git = path.join(process.env.ProgramFiles, 'Git', 'cmd', 'git.exe');
    const child = execFile(git, ['credential-manager', 'get'], {
      cwd: path.dirname(git), timeout: 12000, windowsHide: true,
      env: { ...process.env, GCM_INTERACTIVE: 'never', GIT_TERMINAL_PROMPT: '0' },
    }, (err, output) => {
      const token = !err && output.match(/^password=([^\r\n]+)/m)?.[1];
      if (token) resolve(token);
      else reject(new Error('GitHub sign-in unavailable'));
    });
    child.stdin.on('error', reject);
    child.stdin.end('protocol=https\nhost=github.com\n\n');
  });
}

async function github(token, route, body) {
  const response = await fetch(GITHUB_API_ORIGIN + route, {
    method: body ? 'POST' : 'GET',
    headers: { ...getGitHubHeaders(token), 'X-GitHub-Api-Version': '2026-03-10', 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Object.assign(new Error('GitHub request failed'), { status: response.status });
  return response.status === 204 ? {} : response.json();
}

export async function dispatchTest(req, res) {
  if (req.get('origin') !== new URL(env.clientUrl).origin) {
    return res.status(403).json({ error: 'Run tests from the local RepoTrace dashboard.' });
  }
  const ctx = await context(req, res);
  if (!ctx) return;
  const { demo, user } = ctx;
  if (!validSelection(demo, req.body)) return res.status(400).json({ error: 'Choose a listed test.' });
  if (pending.has(demo.id)) return res.status(409).json({ error: 'A test was just requested. Check GitHub Actions.' });
  pending.add(demo.id);
  let sent = false;
  try {
    const token = await desktopToken();
    const base = '/repos/' + demo.repo;
    const [account, repo] = await Promise.all([github(token, '/user'), github(token, base)]);
    if (String(account.id) !== user.githubId || account.id !== repo.owner?.id ||
        repo.id !== demo.id || repo.private || !repo.permissions?.push) {
      return res.status(403).json({ error: 'The GitHub account in Git for Windows must own this repository.' });
    }
    sent = true;
    const result = await github(token, base + '/actions/workflows/ci.yml/dispatches', {
      ref: 'main', inputs: { fixture: req.body.fixture },
    });
    const runId = result.workflow_run_id;
    return res.status(202).json({ runId: Number.isSafeInteger(runId) ? runId : null });
  } catch (error) {
    if ([401, 403, 404, 422, 429].includes(error.status)) {
      return res.status(403).json({ error: 'GitHub declined the request. Check Actions access and the ci.yml workflow on main.' });
    }
    return res.status(502).json({ error: sent
      ? 'Could not confirm the run. Check GitHub Actions before trying again.'
      : 'Could not connect to GitHub. Check your network and Git for Windows sign-in.' });
  } finally {
    if (sent) setTimeout(() => pending.delete(demo.id), 10000).unref();
    else pending.delete(demo.id);
  }
}

export async function testStatus(req, res) {
  const { runId } = req.params;
  if (!/^[1-9]\d{0,15}$/.test(runId)) return res.status(400).json({ error: 'Invalid workflow run.' });
  const ctx = await context(req, res);
  if (!ctx) return;
  const { demo, user } = ctx;
  try {
    const run = await github(decryptToken(user.encryptedAccessToken), '/repos/' + demo.repo + '/actions/runs/' + runId);
    if (run.repository?.id !== demo.id || run.event !== 'workflow_dispatch' || run.head_branch !== 'main' ||
        run.path !== '.github/workflows/ci.yml' || String(run.id) !== runId) {
      return res.status(404).json({ error: 'No matching demo run.' });
    }
    let step;
    if (run.status === 'in_progress') {
      // GitHub owns hosted containers. Display only the step GitHub reports.
      const jobs = await github(decryptToken(user.encryptedAccessToken),
        '/repos/' + demo.repo + '/actions/runs/' + runId + '/jobs').catch(() => null);
      step = jobs?.jobs?.flatMap(job => job.steps || [])
        .find(item => item.status === 'in_progress')?.name;
    }
    return res.json({ status: run.status, conclusion: run.conclusion, sha: run.head_sha, runAttempt: run.run_attempt, step });
  } catch {
    return res.status(502).json({ error: 'GitHub status unavailable.' });
  }
}
