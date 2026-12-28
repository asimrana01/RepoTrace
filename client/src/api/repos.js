export async function fetchUserRepos() {
  const response = await fetch('/api/repos', {
    method: 'GET',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
    },
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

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

  if (!response.ok) {
    throw new Error(data?.error || `Could not load repositories (HTTP ${response.status}).`);
  }

  if (!Array.isArray(data?.repos)) {
    throw new Error('The server returned an unexpected repository list.');
  }

  return { status: 'ok', repos: data.repos };
}
