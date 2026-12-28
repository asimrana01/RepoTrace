import mongoose from 'mongoose';
import { decryptToken } from '../config/crypto.js';
import { User } from '../models/User.js';
import {
  buildRateLimitInfo,
  FETCH_TIMEOUT_MS,
  getGitHubHeaders,
  GITHUB_API_ORIGIN,
  invalidateUserAuth,
  isRateLimitedResponse,
} from '../utils/github.js';

const GITHUB_REPOS_PATHNAME = '/user/repos';
const GITHUB_REPOS_URL =
  'https://api.github.com/user/repos?visibility=public&affiliation=owner&per_page=100';
const MAX_PAGES = 20;

function parseNextPageUrl(linkHeader) {
  if (typeof linkHeader !== 'string' || linkHeader.length === 0) {
    return null;
  }

  const segments = linkHeader.split(',');
  for (const segment of segments) {
    const match = segment.match(/^\s*<([^>]+)>\s*;(.*)/);
    if (!match) {
      continue;
    }

    const [, rawUrl, params] = match;
    if (!/(?:^|;)\s*rel="next"\s*(?:;|$)/i.test(params)) {
      continue;
    }

    try {
      const parsed = new URL(rawUrl);
      if (parsed.origin !== GITHUB_API_ORIGIN || parsed.pathname !== GITHUB_REPOS_PATHNAME) {
        return null;
      }
      return parsed.toString();
    } catch {
      return null;
    }
  }

  return null;
}

function mapRepository(repo) {
  return {
    id: repo.id,
    name: typeof repo.name === 'string' ? repo.name : '',
    fullName: typeof repo.full_name === 'string' ? repo.full_name : '',
    description: typeof repo.description === 'string' ? repo.description : '',
    language: typeof repo.language === 'string' ? repo.language : '',
    defaultBranch: typeof repo.default_branch === 'string' ? repo.default_branch : '',
    updatedAt: typeof repo.updated_at === 'string' ? repo.updated_at : '',
    url: typeof repo.html_url === 'string' ? repo.html_url : '',
  };
}

function sortByUpdatedDesc(a, b) {
  const timeA = Date.parse(a.updatedAt);
  const timeB = Date.parse(b.updatedAt);
  return (Number.isNaN(timeB) ? 0 : timeB) - (Number.isNaN(timeA) ? 0 : timeA);
}

export async function getUserRepos(req, res) {
  const { userId } = req.session;

  if (!mongoose.isValidObjectId(userId)) {
    return invalidateUserAuth(req, res, null);
  }

  const user = await User.findById(userId).select('+encryptedAccessToken').lean();

  if (!user || !user.encryptedAccessToken) {
    return invalidateUserAuth(req, res, userId);
  }

  let accessToken;
  try {
    accessToken = decryptToken(user.encryptedAccessToken);
  } catch (err) {
    console.error('Failed to decrypt stored GitHub token:', err.message);
    return invalidateUserAuth(req, res, userId);
  }

  const repos = [];
  const visitedUrls = new Set();
  let nextUrl = GITHUB_REPOS_URL;
  let pageCount = 0;

  while (nextUrl && pageCount < MAX_PAGES) {
    if (visitedUrls.has(nextUrl)) {
      break;
    }
    visitedUrls.add(nextUrl);
    pageCount += 1;

    let response;
    try {
      response = await fetch(nextUrl, {
        headers: getGitHubHeaders(accessToken),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch (err) {
      console.error('GitHub repos request failed:', err.message);
      return res.status(502).json({
        error: 'Could not reach GitHub. Please check your connection and try again.',
      });
    }

    if (response.status === 401) {
      return invalidateUserAuth(req, res, userId);
    }

    if (response.status === 403 || response.status === 429) {
      const bodyText = await response.text().catch(() => '');
      if (isRateLimitedResponse(response, bodyText)) {
        const rateLimit = buildRateLimitInfo(response);
        if (rateLimit.retryAfterSeconds != null) {
          res.set('Retry-After', String(rateLimit.retryAfterSeconds));
        }
        return res.status(429).json({
          error: rateLimit.message,
          code: 'rate_limited',
          retryAt: rateLimit.retryAt,
        });
      }

      console.error(`GitHub repos endpoint returned HTTP ${response.status}.`);
      return res.status(502).json({
        error: 'Could not load repositories from GitHub. Please try again.',
      });
    }

    if (!response.ok) {
      console.error(`GitHub repos endpoint returned HTTP ${response.status}.`);
      return res.status(502).json({
        error: 'Could not load repositories from GitHub. Please try again.',
      });
    }

    let pageData;
    try {
      pageData = await response.json();
    } catch {
      return res.status(502).json({
        error: 'GitHub returned an unreadable repository list. Please try again.',
      });
    }

    if (!Array.isArray(pageData)) {
      return res.status(502).json({
        error: 'GitHub returned an unexpected repository response. Please try again.',
      });
    }

    for (const repo of pageData) {
      if (repo && typeof repo === 'object') {
        repos.push(mapRepository(repo));
      }
    }

    nextUrl = parseNextPageUrl(response.headers.get('link'));
  }

  repos.sort(sortByUpdatedDesc);
  return res.status(200).json({ repos });
}
