import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Project } from '../models/Project.js';
import { Run } from '../models/Run.js';
import { hostedActivity, repository } from '../runner/actionsSync.js';

const execute = promisify(execFile);

export async function dockerActivity() {
  const { stdout } = await execute('docker', ['ps', '--filter', 'label=reprotrace.run',
    '--format', '{{.Label "reprotrace.run"}} {{.Label "reprotrace.task"}}'],
    { timeout: 3500, windowsHide: true });
  const counts = new Map();
  for (const line of stdout.trim().split(/\r?\n/)) {
    const [runId, kind] = line.split(' ');
    if (!/^[a-f0-9]{24}$/.test(runId) || kind !== 'retry') continue;
    const key = runId + kind;
    const item = counts.get(key) || { runId, kind, count: 0 };
    item.count++;
    counts.set(key, item);
  }
  return [...counts.values()];
}

export async function activity(req, res) {
  res.set('Cache-Control', 'no-store');
  const projects = await Project.find({ userId: req.session.userId }).select('fullName githubRepoId userId').lean();
  const ids = projects.map(p => String(p._id));
  const [containers, hosted] = await Promise.all([
    dockerActivity().catch(() => null),
    hostedActivity(projects.find(p => p.fullName === repository)).catch(() => null),
  ]);
  const runs = containers?.length
    ? await Run.find({
        projectId: { $in: ids },
        _id: { $in: containers.map(c => c.runId) },
      }).select('projectId sha').lean()
    : [];
  const owned = new Map(runs.map(r => [String(r._id), r]));
  const local = containers?.filter(c => owned.has(c.runId)).map(c => {
    const { projectId, sha } = owned.get(c.runId);
    return { ...c, projectId, sha };
  }) ?? null;
  res.json({ local, hosted });
}
