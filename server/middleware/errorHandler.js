import { env } from '../config/env.js';

export function errorHandler(err, _req, res, _next) {
  const status = Number.isInteger(err?.status) && err.status >= 400 ? err.status : 500;

  // Log only safe error metadata so sensitive request or token details never leak.
  console.error(`Request failed (${status}):`, err?.message || 'Unexpected error');

  if (res.headersSent) {
    return;
  }

  const message =
    status >= 500 && env.isProduction
      ? 'Internal server error.'
      : err?.message || 'Internal server error.';

  res.status(status).json({ error: message });
}
