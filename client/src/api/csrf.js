let currentCsrfToken = '';

export function setCsrfToken(token) {
  currentCsrfToken = typeof token === 'string' ? token : '';
}

export function getCsrfToken() {
  return currentCsrfToken;
}

export function clearCsrfToken() {
  currentCsrfToken = '';
}
