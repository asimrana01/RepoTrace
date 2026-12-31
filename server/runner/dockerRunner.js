import { runChanged } from './progress.js';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { MAX_ATTEMPT_LOG_CHARS, Run } from '../models/Run.js';

const NODE_IMAGE = 'node:20-alpine';
const POSTGRES_IMAGE = 'postgres:16-alpine';
const ATTEMPT_COUNT = 5;

const IMAGE_INSPECT_TIMEOUT_MS = 15_000;
const IMAGE_PULL_TIMEOUT_MS = 10 * 60_000;
const CLONE_TIMEOUT_MS = 120_000;
const CHECKOUT_TIMEOUT_MS = 60_000;
const INSTALL_TIMEOUT_MS = 180_000;
const PG_START_TIMEOUT_MS = 30_000;
const PG_READY_TIMEOUT_MS = 45_000;
const PG_READY_POLL_MS = 500;
const PG_READY_CHECK_TIMEOUT_MS = 5_000;
const TEST_TIMEOUT_MS = 120_000;
const CLEANUP_TIMEOUT_MS = 15_000;
const KILL_GRACE_MS = 2_000;

const ALLOWED_HOST_ENV_KEYS = [
  'PATH',
  'SystemRoot',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'ProgramData',
  'ProgramFiles',
  'TEMP',
  'TMP',
];

const REPO_FULL_NAME_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const SHA_REGEX = /^[0-9a-f]{40}$/;
const WINDOWS_DRIVE_REGEX = /^[A-Za-z]:/;
const UNSAFE_PATH_CHARS_REGEX = /[\x00-\x1f\x7f\\;|`$&<>(){}!'"*?\r\n\t]/;

function buildMinimalHostEnv(extra = {}) {
  const hostEnv = {};
  for (const key of ALLOWED_HOST_ENV_KEYS) {
    const value = process.env[key];
    if (typeof value === 'string' && value.length > 0) {
      hostEnv[key] = value;
    }
  }
  return { ...hostEnv, ...extra };
}

function createTailBuffer(maxChars = MAX_ATTEMPT_LOG_CHARS) {
  let content = '';
  const stdoutDecoder = new StringDecoder('utf8');
  const stderrDecoder = new StringDecoder('utf8');

  function appendText(text) {
    if (!text) {
      return;
    }
    content += text;
    if (content.length > maxChars) {
      content = content.slice(-maxChars);
    }
  }

  return {
    appendStdout(chunk) {
      appendText(stdoutDecoder.write(chunk));
    },
    appendStderr(chunk) {
      appendText(stderrDecoder.write(chunk));
    },
    value() {
      appendText(stdoutDecoder.end());
      appendText(stderrDecoder.end());
      return content;
    },
  };
}

function truncateErrorMessage(message, maxChars = 300) {
  if (typeof message !== 'string') {
    return 'Unexpected runner error.';
  }
  const singleLine = message.replace(/\s+/g, ' ').trim();
  if (!singleLine) {
    return 'Unexpected runner error.';
  }
  return singleLine.length > maxChars ? `${singleLine.slice(0, maxChars - 3)}...` : singleLine;
}

function runCommand(command, args, { timeoutMs, env, cwd } = {}) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const tail = createTailBuffer(MAX_ATTEMPT_LOG_CHARS);
    let timedOut = false;
    let settled = false;
    let spawnError = null;
    let timeoutTimer = null;
    let killTimer = null;

    const child = spawn(command, args, {
      shell: false,
      env: env || buildMinimalHostEnv(),
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    function finish(exitCode) {
      if (settled) {
        return;
      }
      settled = true;
      if (timeoutTimer) {
        clearTimeout(timeoutTimer);
      }
      if (killTimer) {
        clearTimeout(killTimer);
      }
      resolve({
        exitCode,
        timedOut,
        spawnError,
        durationMs: Math.max(0, Date.now() - startedAt),
        log: tail.value(),
      });
    }

    if (typeof timeoutMs === 'number' && timeoutMs > 0) {
      timeoutTimer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill('SIGTERM');
        } catch {
          // Process may have already exited.
        }
        killTimer = setTimeout(() => {
          try {
            child.kill('SIGKILL');
          } catch {
            // Process may have already exited.
          }
        }, KILL_GRACE_MS);
      }, timeoutMs);
    }

    child.stdout?.on('data', (chunk) => tail.appendStdout(chunk));
    child.stderr?.on('data', (chunk) => tail.appendStderr(chunk));

    child.on('error', (err) => {
      spawnError = err;
      finish(null);
    });

    child.on('close', (code) => {
      finish(code);
    });
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isSafeTestFile(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 500) {
    return false;
  }
  if (value.trim() !== value) {
    return false;
  }
  if (value.startsWith('-') || value.startsWith('/') || value.endsWith('/')) {
    return false;
  }
  if (!value.endsWith('.test.js')) {
    return false;
  }
  if (WINDOWS_DRIVE_REGEX.test(value) || UNSAFE_PATH_CHARS_REGEX.test(value)) {
    return false;
  }
  const segments = value.split('/');
  for (const segment of segments) {
    if (segment.length === 0 || segment === '.' || segment === '..') {
      return false;
    }
  }
  return true;
}

async function fileExists(filePath) {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile();
  } catch {
    return false;
  }
}

async function verifyTestFileInsideRepo(repoDir, testFile) {
  const realRepoDir = await fs.realpath(repoDir);
  const candidatePath = path.resolve(realRepoDir, ...testFile.split('/'));

  let realTarget;
  try {
    realTarget = await fs.realpath(candidatePath);
  } catch {
    throw new Error(`Test file "${testFile}" was not found in the repository at this commit.`);
  }

  const relative = path.relative(realRepoDir, realTarget);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('Test file path resolves outside the repository.');
  }

  const stat = await fs.stat(realTarget);
  if (!stat.isFile()) {
    throw new Error(`Test file "${testFile}" is not a regular file.`);
  }
}

async function ensureDockerImage(image) {
  const inspectResult = await runCommand('docker', ['image', 'inspect', image], {
    timeoutMs: IMAGE_INSPECT_TIMEOUT_MS,
  });

  if (inspectResult.spawnError) {
    throw new Error(`Could not run Docker CLI: ${inspectResult.spawnError.message}`);
  }
  if (inspectResult.exitCode === 0) {
    return;
  }

  const pullResult = await runCommand('docker', ['pull', image], {
    timeoutMs: IMAGE_PULL_TIMEOUT_MS,
  });

  if (pullResult.spawnError) {
    throw new Error(`Could not run Docker CLI: ${pullResult.spawnError.message}`);
  }
  if (pullResult.timedOut) {
    throw new Error(`Timed out pulling Docker image ${image}.`);
  }
  if (pullResult.exitCode !== 0) {
    throw new Error(`Failed to pull Docker image ${image}: ${truncateErrorMessage(pullResult.log)}`);
  }
}

async function removeContainer(name) {
  if (!name) {
    return;
  }
  await runCommand('docker', ['rm', '-f', name], {
    timeoutMs: CLEANUP_TIMEOUT_MS,
  });
}

async function removeNetwork(name) {
  if (!name) {
    return;
  }
  await runCommand('docker', ['network', 'rm', name], {
    timeoutMs: CLEANUP_TIMEOUT_MS,
  });
}

async function waitForPostgresReady(pgContainerName) {
  const deadline = Date.now() + PG_READY_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const remainingMs = deadline - Date.now();
    const check = await runCommand(
      'docker',
      [
        'exec',
        pgContainerName,
        'pg_isready',
        '-h',
        '127.0.0.1',
        '-p',
        '5432',
        '-U',
        'reprotrace',
        '-d',
        'reprotrace_test',
      ],
      { timeoutMs: Math.min(PG_READY_CHECK_TIMEOUT_MS, Math.max(1_000, remainingMs)) },
    );

    if (check.exitCode === 0) {
      return;
    }

    await delay(PG_READY_POLL_MS);
  }

  throw new Error('PostgreSQL did not accept TCP connections before timeout.');
}

async function updateRunIfExists(runId, update) {
  try {
    await Run.updateOne({ _id: runId }, update);
  } catch (err) {
    console.error(`Failed to update run ${runId}:`, err.message);
  }
}

export function computeVerdict(attempts) {
  const passedCount = attempts.filter((attempt) => attempt.passed).length;
  if (passedCount === attempts.length) {
    return 'not_reproduced';
  }
  if (passedCount === 0) {
    return 'consistently_failing';
  }
  return 'flaky';
}

export async function executeRun(run, project) {
  const labels = ['--label', 'reprotrace.run=' + run._id, '--label', 'reprotrace.task=retry'];
  const runId = run._id.toString();
  const step = stage => runChanged(project, runId, stage);
  const shortRunId = runId.slice(-8);
  const fullName = project?.fullName;
  const sha = typeof run.sha === 'string' ? run.sha.toLowerCase() : '';
  const testFile = run.testFile;

  if (typeof fullName !== 'string' || !REPO_FULL_NAME_REGEX.test(fullName)) {
    await updateRunIfExists(run._id, {
      $set: {
        status: 'error',
        errorMessage: 'Repository name is invalid.',
      },
    });
    return;
  }

  if (!SHA_REGEX.test(sha)) {
    await updateRunIfExists(run._id, {
      $set: {
        status: 'error',
        errorMessage: 'Commit SHA is invalid.',
      },
    });
    return;
  }

  if (!isSafeTestFile(testFile)) {
    await updateRunIfExists(run._id, {
      $set: {
        status: 'error',
        errorMessage: 'Test file path is invalid.',
      },
    });
    return;
  }

  let tempDir = '';
  let installContainerName = '';
  const attempts = [];

  try {
    step('checkout');
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'reprotrace-run-'));
    const repoDir = path.join(tempDir, 'repo');
    const emptyHooksDir = path.join(tempDir, 'empty-hooks');
    await fs.mkdir(emptyHooksDir);

    const repoUrl = `https://github.com/${fullName}.git`;
    const gitEnv = buildMinimalHostEnv({ GIT_TERMINAL_PROMPT: '0' });

    const cloneResult = await runCommand(
      'git',
      [
        '-c',
        `core.hooksPath=${emptyHooksDir}`,
        '-c',
        'core.symlinks=false',
        'clone',
        '--no-checkout',
        '--',
        repoUrl,
        repoDir,
      ],
      { timeoutMs: CLONE_TIMEOUT_MS, env: gitEnv },
    );

    if (cloneResult.spawnError) {
      throw new Error(`Could not run git: ${cloneResult.spawnError.message}`);
    }
    if (cloneResult.timedOut) {
      throw new Error('Timed out cloning repository.');
    }
    if (cloneResult.exitCode !== 0) {
      throw new Error(`Git clone failed: ${truncateErrorMessage(cloneResult.log)}`);
    }

    const checkoutResult = await runCommand(
      'git',
      [
        '-C',
        repoDir,
        '-c',
        `core.hooksPath=${emptyHooksDir}`,
        '-c',
        'core.symlinks=false',
        'checkout',
        '--detach',
        '--force',
        sha,
      ],
      { timeoutMs: CHECKOUT_TIMEOUT_MS, env: gitEnv },
    );

    if (checkoutResult.timedOut) {
      throw new Error('Timed out checking out commit.');
    }
    if (checkoutResult.exitCode !== 0) {
      throw new Error(`Git checkout failed for ${sha.slice(0, 7)}: ${truncateErrorMessage(checkoutResult.log)}`);
    }

    await verifyTestFileInsideRepo(repoDir, testFile);

    step('node');
    await ensureDockerImage(NODE_IMAGE);
    step('postgres');
    await ensureDockerImage(POSTGRES_IMAGE);

    const hasPackageJson = await fileExists(path.join(repoDir, 'package.json'));
    if (hasPackageJson) {
      const hasLockfile = await fileExists(path.join(repoDir, 'package-lock.json'));
      const installSubcmd = hasLockfile ? 'ci' : 'install';
      installContainerName = `reprotrace-install-${shortRunId}-${crypto.randomBytes(4).toString('hex')}`;

      step('install');
      const installResult = await runCommand(
        'docker',
        [
          'run',
          ...labels,
          '--rm',
          '--name',
          installContainerName,
          '--memory=1g',
          '--cpus=1',
          '--pids-limit=256',
          '--cap-drop=ALL',
          '--security-opt=no-new-privileges',
          '-e',
          'HOME=/tmp',
          '-v',
          `${repoDir}:/workspace`,
          '-w',
          '/workspace',
          NODE_IMAGE,
          'npm',
          installSubcmd,
          '--ignore-scripts',
          '--no-fund', '--no-audit',
        ],
        { timeoutMs: INSTALL_TIMEOUT_MS },
      );

      if (installResult.timedOut) {
        throw new Error('Timed out installing dependencies inside Docker.');
      }
      if (installResult.exitCode !== 0) {
        throw new Error(
          `Dependency install failed (exit ${installResult.exitCode}): ${truncateErrorMessage(installResult.log)}`,
        );
      }

      installContainerName = '';
    }

    for (let attemptNumber = 1; attemptNumber <= ATTEMPT_COUNT; attemptNumber += 1) {
      const suffix = crypto.randomBytes(4).toString('hex');
      const networkName = `reprotrace-net-${shortRunId}-a${attemptNumber}-${suffix}`;
      const pgContainerName = `reprotrace-pg-${shortRunId}-a${attemptNumber}-${suffix}`;
      const testContainerName = `reprotrace-test-${shortRunId}-a${attemptNumber}-${suffix}`;

      try {
        step('database');
        const netResult = await runCommand(
          'docker',
          ['network', 'create', '--internal', networkName],
          { timeoutMs: CLEANUP_TIMEOUT_MS },
        );
        if (netResult.exitCode !== 0) {
          throw new Error(
            `Could not create isolated Docker network: ${truncateErrorMessage(netResult.log)}`,
          );
        }

        const pgStartResult = await runCommand(
          'docker',
          [
            'run',
            ...labels,
            '-d',
            '--name',
            pgContainerName,
            '--network',
            networkName,
            '--tmpfs', '/var/lib/postgresql/data',
            '--network-alias',
            'postgres',
            '--memory=512m',
            '--cpus=1',
            '--pids-limit=256',
            '--security-opt=no-new-privileges',
            '-e',
            'POSTGRES_USER=reprotrace',
            '-e',
            'POSTGRES_PASSWORD=reprotrace',
            '-e',
            'POSTGRES_DB=reprotrace_test',
            POSTGRES_IMAGE,
          ],
          { timeoutMs: PG_START_TIMEOUT_MS },
        );

        if (pgStartResult.timedOut) {
          throw new Error(`Timed out starting PostgreSQL for attempt ${attemptNumber}.`);
        }
        if (pgStartResult.exitCode !== 0) {
          throw new Error(
            `Could not start PostgreSQL for attempt ${attemptNumber}: ${truncateErrorMessage(pgStartResult.log)}`,
          );
        }

        await waitForPostgresReady(pgContainerName);

        step('test');
        const testResult = await runCommand(
          'docker',
          [
            'run',
            ...labels,
            '--rm',
            '--name',
            testContainerName,
            '--network',
            networkName,
            '--memory=512m',
            '--cpus=1',
            '--pids-limit=256',
            '--cap-drop=ALL',
            '--security-opt=no-new-privileges',
            '--tmpfs',
            '/tmp',
            '-v',
            `${repoDir}:/workspace:ro`,
            '-w',
            '/workspace',
            '-e',
            'NODE_ENV=test',
            '-e',
            'DATABASE_URL=postgresql://reprotrace:reprotrace@postgres:5432/reprotrace_test',
            NODE_IMAGE,
            'node',
            '--test',
            '--test-reporter=tap',
            '--',
            testFile,
          ],
          { timeoutMs: TEST_TIMEOUT_MS },
        );

        if (testResult.timedOut) {
          const attemptRecord = {
            number: attemptNumber,
            passed: false,
            durationMs: testResult.durationMs,
            log: testResult.log,
          };
          attempts.push(attemptRecord);
          await updateRunIfExists(run._id, {
            $set: {
              status: 'error',
              attempts,
              errorMessage: `Attempt ${attemptNumber} timed out.`,
            },
          });
          return;
        }

        if (testResult.exitCode !== 0 && testResult.exitCode !== 1) {
          const attemptRecord = {
            number: attemptNumber,
            passed: false,
            durationMs: testResult.durationMs,
            log: testResult.log,
          };
          attempts.push(attemptRecord);
          const codeLabel = testResult.exitCode == null ? 'unknown' : String(testResult.exitCode);
          await updateRunIfExists(run._id, {
            $set: {
              status: 'error',
              attempts,
              errorMessage: `Attempt ${attemptNumber} exited unexpectedly (code ${codeLabel}).`,
            },
          });
          return;
        }

        const attemptRecord = {
          number: attemptNumber,
          passed: testResult.exitCode === 0,
          durationMs: testResult.durationMs,
          log: testResult.log,
        };
        attempts.push(attemptRecord);

        await updateRunIfExists(run._id, {
          $set: { attempts },
        });
        step('cleanup');
      } finally {
        await removeContainer(testContainerName);
        await removeContainer(pgContainerName);
        await removeNetwork(networkName);
      }
    }

    const verdict = computeVerdict(attempts);
    await updateRunIfExists(run._id, {
      $set: {
        status: verdict,
        attempts,
        errorMessage: '',
      },
    });
  } catch (err) {
    console.error(`Run ${runId} failed:`, err.message);
    await updateRunIfExists(run._id, {
      $set: {
        status: 'error',
        attempts,
        errorMessage: truncateErrorMessage(err.message),
      },
    });
  } finally {
    step(null);
    if (installContainerName) {
      await removeContainer(installContainerName);
    }
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true }).catch((err) => {
        console.error(`Failed to remove temp directory for run ${runId}:`, err.message);
      });
    }
  }
}
