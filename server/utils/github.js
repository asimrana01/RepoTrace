import mongoose from 'mongoose';
import { destroySessionAndClearCookie } from '../config/session.js';
import { User } from '../models/User.js';

export const GITHUB_API_ORIGIN = 'https://api.github.com';
export const FETCH_TIMEOUT_MS = 10_000;

export function getGitHubHeaders(accessToken) {
  return {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'ReproTrace',
  };
}

export function isRateLimitedResponse(response, bodyText) {
  if (response.status === 429) {
    return true;
  }

  if (response.status === 403) {
    if (response.headers.get('x-ratelimit-remaining') === '0') {
      return true;
    }
    if (response.headers.get('retry-after')) {
      return true;
    }
    if (typeof bodyText === 'string' && bodyText.toLowerCase().includes('rate limit')) {
      return true;
    }
  }

  return false;
}

export function buildRateLimitInfo(response) {
  const retryAfterHeader = response.headers.get('retry-after');
  if (retryAfterHeader) {
    const seconds = Number(retryAfterHeader);
    if (Number.isFinite(seconds) && seconds > 0) {
      const roundedSeconds = Math.ceil(seconds);
      const retryAt = new Date(Date.now() + roundedSeconds * 1000).toISOString();
      const message =
        roundedSeconds < 60
          ? `GitHub API rate limit reached. Try again in ${roundedSeconds} seconds.`
          : `GitHub API rate limit reached. Try again in about ${Math.ceil(roundedSeconds / 60)} minute${Math.ceil(roundedSeconds / 60) === 1 ? '' : 's'}.`;
      return { message, retryAt, retryAfterSeconds: roundedSeconds };
    }
  }

  const resetHeader = response.headers.get('x-ratelimit-reset');
  if (resetHeader) {
    const resetEpoch = Number(resetHeader);
    if (Number.isFinite(resetEpoch) && resetEpoch > 0) {
      const resetDate = new Date(resetEpoch * 1000);
      const retryAfterSeconds = Math.max(1, Math.ceil(resetEpoch - Date.now() / 1000));
      const utcTime = `${resetDate.toISOString().slice(11, 16)} UTC`;
      return {
        message: `GitHub API rate limit reached. Try again after ${utcTime}.`,
        retryAt: resetDate.toISOString(),
        retryAfterSeconds,
      };
    }
  }

  return {
    message: 'GitHub API rate limit reached. Please wait a few minutes and try again.',
    retryAt: null,
    retryAfterSeconds: null,
  };
}

export async function invalidateUserAuth(req, res, userId) {
  if (userId && mongoose.isValidObjectId(userId)) {
    try {
      await User.findByIdAndUpdate(userId, { $set: { encryptedAccessToken: '' } });
    } catch (err) {
      console.error('Failed to clear invalid stored token:', err.message);
    }
  }

  await destroySessionAndClearCookie(req, res);
  return res.status(401).json({
    error: 'Your GitHub session is no longer valid. Please sign in again.',
    code: 'reauth_required',
  });
}
