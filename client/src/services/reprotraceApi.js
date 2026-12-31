import { fetchCurrentUser, logoutUser } from '../api/auth.js';
import { fetchUserRepos } from '../api/repos.js';
import {
  fetchProjects,
  fetchProjectRuns,
  fetchProject,
  connectProject,
  deleteProject,
} from '../api/projects.js';
import {
  catalog,
  sampleRuns,
  sampleUser,
  reports,
  historicalRates,
} from '../data/mockReproTraceData.js';

async function checked(request) {
  const result = await request;
  if (result.status !== 'ok') throw Object.assign(new Error(result.error), { status: result.status });
  return result;
}

export function registry(runs, sample) {
  const byFile = new Map();
  for (const run of runs) {
    if (run.status === 'passed') continue;
    const key = run.projectId + '/' + run.testFile;
    const item = byFile.get(key) || { key, run, count: 0, flaky: 0 };
    item.count++;
    if (run.status === 'flaky') {
      item.flaky++;
      item.last ||= run.createdAt;
      item.first = run.createdAt;
    }
    byFile.set(key, item);
  }
  return [...byFile.values()]
    .filter((item) => item.flaky)
    .map((item) => ({
      ...item,
      status:
        sample && item.run.testFile.endsWith('/cart-update.test.js')
          ? 'Fixed'
          : sample && item.run.testFile === reports[1].file
            ? 'Needs Review'
            : 'Open',
      rate: sample ? historicalRates[item.run.testFile] : Math.round((100 * item.flaky) / item.count),
    }))
    .sort((a, b) => b.rate - a.rate);
}

export async function loadWorkspace(mode, connected) {
  if (mode === 'sample') {
    const projects = catalog.filter((repo) => connected.includes(repo.id));
    return {
      user: sampleUser,
      projects,
      reports: reports.filter((_, i) => connected.includes(catalog[i].id)),
      runs: sampleRuns().filter((run) => connected.includes(run.projectId)),
    };
  }
  const { user } = await fetchCurrentUser();
  if (!user) return { user: null, projects: [], runs: [], reports: [] };
  const { projects } = await checked(fetchProjects());
  const lists = await Promise.all(projects.map((p) => checked(fetchProjectRuns(p.id))));
  const runs = lists
    .flatMap((list) => list.runs)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return { user, projects, runs, reports: [] };
}

export const api = {
  logout: logoutUser,
  async runs(projectId) {
    return (await checked(fetchProjectRuns(projectId))).runs;
  },
  async activity(signal) {
    const response = await fetch('/api/activity', { signal, cache: 'no-store' });
    if (!response.ok) throw Error('Activity unavailable.');
    return response.json();
  },
  async available(sample) {
    if (sample) return catalog;
    const { repos } = await checked(fetchUserRepos());
    return repos.map((repo) => ({ ...repo, githubRepoId: repo.id }));
  },
  async secret(id) {
    return (await checked(fetchProject(id))).project.webhookSecret;
  },
  async connect(repo) {
    return (await checked(connectProject(repo.githubRepoId))).project;
  },
  disconnect: (id) => checked(deleteProject(id)),
};
