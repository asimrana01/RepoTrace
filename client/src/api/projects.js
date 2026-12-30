import { getCsrfToken } from './csrf.js';

async function parseJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function buildCsrfHeaders(extra = {}) {
  const headers = {
    Accept: 'application/json',
    ...extra,
  };

  const csrfToken = getCsrfToken();
  if (csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  return headers;
}

export async function fetchProjects() {
  const response = await fetch('/api/projects', {
    method: 'GET',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
    },
  });

  const data = await parseJsonSafe(response);

  if (response.status === 401) {
    return {
      status: 'reauth_required',
      error: data?.error || 'Your GitHub session is no longer valid. Please sign in again.',
    };
  }

  if (!response.ok) {
    throw new Error(data?.error || `Could not load connected repositories (HTTP ${response.status}).`);
  }

  if (!Array.isArray(data?.projects)) {
    throw new Error('The server returned an unexpected projects list.');
  }

  return { status: 'ok', projects: data.projects };
}

export async function runDemoTest(projectId, fixture) {
  const response = await fetch('/api/projects/' + encodeURIComponent(projectId) + '/test-runs', {
    method: 'POST',
    headers: buildCsrfHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ fixture }),
    signal: AbortSignal.timeout(45000),
  });
  const data = await parseJsonSafe(response);
  if (!response.ok || !data) {
    throw new Error(data?.error || 'Could not confirm the run. Check GitHub Actions before retrying.');
  }
  return data.runId;
}

export async function demoTestStatus(projectId, runId, signal) {
  const response = await fetch('/api/projects/' + encodeURIComponent(projectId) +
    '/test-runs/' + encodeURIComponent(runId), { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('GitHub status unavailable.');
  return response.json();
}

export async function fetchProject(id) {
  const response = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
    method: 'GET',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
    },
  });

  const data = await parseJsonSafe(response);

  if (response.status === 401) {
    return {
      status: 'reauth_required',
      error: data?.error || 'Your GitHub session is no longer valid. Please sign in again.',
    };
  }

  if (response.status === 404) {
    return {
      status: 'not_found',
      error: data?.error || 'This project could not be found.',
    };
  }

  if (!response.ok) {
    throw new Error(data?.error || `Could not load project details (HTTP ${response.status}).`);
  }

  if (!data?.project) {
    throw new Error('The server returned an unexpected project response.');
  }

  return { status: 'ok', project: data.project };
}

export async function connectProject(githubRepoId) {
  const response = await fetch('/api/projects', {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildCsrfHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ githubRepoId }),
  });

  const data = await parseJsonSafe(response);

  if (response.status === 401) {
    return {
      status: 'reauth_required',
      error: data?.error || 'Your GitHub session is no longer valid. Please sign in again.',
    };
  }

  if (response.status === 429) {
    return {
      status: 'rate_limited',
      error: data?.error || 'GitHub API rate limit reached. Please wait a few minutes and try again.',
      retryAt: data?.retryAt || null,
    };
  }

  if (response.status === 409 && data?.code === 'already_connected') {
    return {
      status: 'already_connected',
      error: data?.error || 'This repository is already connected.',
      projectId: typeof data?.projectId === 'string' ? data.projectId : null,
    };
  }

  if (!response.ok) {
    throw new Error(data?.error || `Could not connect repository (HTTP ${response.status}).`);
  }

  if (!data?.project) {
    throw new Error('The server returned an unexpected project response.');
  }

  return { status: 'ok', project: data.project };
}

export async function deleteProject(id) {
  const response = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: buildCsrfHeaders(),
  });

  if (response.status === 204) {
    return { status: 'ok' };
  }

  const data = await parseJsonSafe(response);

  if (response.status === 401) {
    return {
      status: 'reauth_required',
      error: data?.error || 'Your GitHub session is no longer valid. Please sign in again.',
    };
  }

  if (response.status === 404) {
    return {
      status: 'not_found',
      error: data?.error || 'This project is no longer connected.',
    };
  }

  throw new Error(data?.error || `Could not disconnect repository (HTTP ${response.status}).`);
}

export async function fetchProjectRuns(projectId) {
  const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/runs`, {
    method: 'GET',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
    },
  });

  const data = await parseJsonSafe(response);

  if (response.status === 401) {
    return {
      status: 'reauth_required',
      error: data?.error || 'Your GitHub session is no longer valid. Please sign in again.',
    };
  }

  if (response.status === 404) {
    return {
      status: 'not_found',
      error: data?.error || 'This project could not be found.',
    };
  }

  if (!response.ok) {
    throw new Error(data?.error || `Could not load runs (HTTP ${response.status}).`);
  }

  if (!Array.isArray(data?.runs)) {
    throw new Error('The server returned an unexpected runs response.');
  }

  return { status: 'ok', runs: data.runs };
}
