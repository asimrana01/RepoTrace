import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { encryptToken } from '../config/crypto.js';
import { destroySessionAndClearCookie } from '../config/session.js';
import { generateCsrfToken } from '../middleware/csrfProtection.js';
import { resumeActionsSync } from '../runner/actionsSync.js';
import { User } from '../models/User.js';

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_USER_URL = 'https://api.github.com/user';
const GITHUB_SCOPE = 'read:user';
const FETCH_TIMEOUT_MS = 10_000;

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((err) => {
      if (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });
}

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });
}

function statesMatch(expected, actual) {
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

function redirectWithError(res, code) {
  return res.redirect(`${env.clientUrl}/login?error=${encodeURIComponent(code)}`);
}

async function exchangeCodeForAccessToken(code) {
  const response = await fetch(GITHUB_TOKEN_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      client_id: env.githubClientId,
      client_secret: env.githubClientSecret,
      code,
      redirect_uri: env.githubCallbackUrl,
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`GitHub token endpoint returned HTTP ${response.status}.`);
  }

  const payload = await response.json();

  if (typeof payload?.access_token !== 'string' || payload.access_token.length === 0) {
    const providerError = typeof payload?.error === 'string' ? payload.error : 'missing_token';
    throw new Error(`GitHub token exchange failed (${providerError}).`);
  }

  return payload.access_token;
}

async function fetchGitHubUser(accessToken) {
  const response = await fetch(GITHUB_USER_URL, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'ReproTrace',
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`GitHub user endpoint returned HTTP ${response.status}.`);
  }

  const profile = await response.json();

  if (profile?.id == null || typeof profile?.login !== 'string' || profile.login.length === 0) {
    throw new Error('GitHub user response was missing required fields.');
  }

  return {
    githubId: String(profile.id),
    username: profile.login,
    name: typeof profile.name === 'string' ? profile.name : '',
    avatarUrl: typeof profile.avatar_url === 'string' ? profile.avatar_url : '',
  };
}

export async function startGitHubAuth(req, res) {
  const state = crypto.randomBytes(32).toString('hex');
  req.session.oauthState = state;
  await saveSession(req);

  const authorizeUrl = new URL(GITHUB_AUTHORIZE_URL);
  authorizeUrl.searchParams.set('client_id', env.githubClientId);
  authorizeUrl.searchParams.set('redirect_uri', env.githubCallbackUrl);
  authorizeUrl.searchParams.set('scope', GITHUB_SCOPE);
  authorizeUrl.searchParams.set('state', state);

  return res.redirect(authorizeUrl.toString());
}

export async function handleGitHubCallback(req, res) {
  const { code, state, error } = req.query;
  const expectedState = req.session?.oauthState;

  // Always clear the stored state immediately so it can never be reused.
  if (req.session && 'oauthState' in req.session) {
    delete req.session.oauthState;
    await saveSession(req);
  }

  if (typeof error === 'string' && error.length > 0) {
    if (error === 'access_denied') {
      return redirectWithError(res, 'cancelled');
    }
    return redirectWithError(res, 'github_error');
  }

  if (typeof code !== 'string' || code.length === 0 || !statesMatch(expectedState, state)) {
    return redirectWithError(res, 'invalid_state');
  }

  // Encrypt the access token server-side with AES-256-GCM; never log it or send it to the browser.
  let accessToken;
  try {
    accessToken = await exchangeCodeForAccessToken(code);
  } catch (err) {
    console.error('OAuth token exchange failed:', err.message);
    return redirectWithError(res, 'token_exchange_failed');
  }

  let githubProfile;
  try {
    githubProfile = await fetchGitHubUser(accessToken);
  } catch (err) {
    console.error('GitHub profile fetch failed:', err.message);
    return redirectWithError(res, 'profile_fetch_failed');
  }

  try {
    const encryptedAccessToken = encryptToken(accessToken);
    const user = await User.findOneAndUpdate(
      { githubId: githubProfile.githubId },
      { $set: { ...githubProfile, encryptedAccessToken } },
      {
        upsert: true,
        returnDocument: 'after',
        runValidators: true,
      },
    );

    await regenerateSession(req);
    req.session.userId = user._id.toString();
    req.session.csrfToken = generateCsrfToken();
    await saveSession(req);

    // Recover completed reports from the signed-out interval without delaying the browser.
    resumeActionsSync(user._id);
    return res.redirect(`${env.clientUrl}/dashboard?signin=github`);
  } catch (err) {
    console.error('Failed to persist user session:', err.message);
    return redirectWithError(res, 'server_error');
  }
}

export async function logout(req, res) {
  const userId = req.session?.userId;

  if (userId && mongoose.isValidObjectId(userId)) {
    try {
      await User.findByIdAndUpdate(userId, { $set: { encryptedAccessToken: '' } });
    } catch (err) {
      console.error('Failed to clear stored access token on logout:', err.message);
    }
  }

  await destroySessionAndClearCookie(req, res);
  return res.status(204).end();
}
