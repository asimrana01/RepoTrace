import crypto from 'node:crypto';
import { env } from '../config/env.js';

const CLIENT_ORIGIN = new URL(env.clientUrl).origin;

export function generateCsrfToken() {
  return crypto.randomBytes(32).toString('hex');
}

function tokensMatch(expected, actual) {
  if (typeof expected !== 'string' || typeof actual !== 'string') {
    return false;
  }
  if (expected.length === 0 || actual.length === 0) {
    return false;
  }

  const expectedBuffer = Buffer.from(expected, 'utf8');
  const actualBuffer = Buffer.from(actual, 'utf8');

  if (expectedBuffer.length !== actualBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

function isAllowedOrigin(rawOrigin) {
  try {
    return new URL(rawOrigin).origin === CLIENT_ORIGIN;
  } catch {
    return false;
  }
}

export function requireCsrf(req, res, next) {
  const origin = req.get('origin');
  if (typeof origin === 'string' && !isAllowedOrigin(origin)) {
    return res.status(403).json({
      error: 'Cross-site request blocked.',
      code: 'invalid_csrf',
    });
  }

  const providedToken = req.get('x-csrf-token');
  const expectedToken = req.session?.csrfToken;

  if (!tokensMatch(expectedToken, providedToken)) {
    return res.status(403).json({
      error: 'Invalid or missing CSRF token.',
      code: 'invalid_csrf',
    });
  }

  return next();
}
