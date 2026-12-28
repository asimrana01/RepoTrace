import { clearCsrfToken, getCsrfToken, setCsrfToken } from './csrf.js';

export async function fetchCurrentUser() {
  const response = await fetch('/api/me', {
    method: 'GET',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
    },
  });

  if (response.status === 401) {
    clearCsrfToken();
    return { user: null };
  }

  if (!response.ok) {
    throw new Error(`Could not check your session (HTTP ${response.status}).`);
  }

  const data = await response.json();
  if (!data?.user) {
    throw new Error('The server returned an unexpected session response.');
  }

  if (typeof data.csrfToken === 'string' && data.csrfToken.length > 0) {
    setCsrfToken(data.csrfToken);
  } else {
    throw new Error('The server did not provide a valid security token.');
  }

  return { user: data.user };
}

export async function logoutUser() {
  const headers = {
    Accept: 'application/json',
  };

  const csrfToken = getCsrfToken();
  if (csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  const response = await fetch('/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers,
  });

  if (!response.ok) {
    throw new Error(`Sign-out failed (HTTP ${response.status}). Please try again.`);
  }

  clearCsrfToken();
}
