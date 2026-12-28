export async function fetchCurrentUser() {
  const response = await fetch('/api/me', {
    method: 'GET',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
    },
  });

  if (response.status === 401) {
    return { user: null };
  }

  if (!response.ok) {
    throw new Error(`Could not check your session (HTTP ${response.status}).`);
  }

  const data = await response.json();
  if (!data?.user) {
    throw new Error('The server returned an unexpected session response.');
  }

  return { user: data.user };
}

export async function logoutUser() {
  const response = await fetch('/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Sign-out failed (HTTP ${response.status}). Please try again.`);
  }
}
