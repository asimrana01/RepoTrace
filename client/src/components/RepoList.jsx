import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchUserRepos } from '../api/repos.js';

const SKELETON_DELAY_MS = 300;
const DAY_MS = 24 * 60 * 60 * 1000;

const relativeTimeFormatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
const shortDateFormatter = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});
const fullDateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatUpdatedAt(isoString) {
  if (!isoString) {
    return { label: '', title: '' };
  }

  const timestamp = Date.parse(isoString);
  if (Number.isNaN(timestamp)) {
    return { label: '', title: '' };
  }

  const date = new Date(timestamp);
  const title = fullDateTimeFormatter.format(date);
  const diffMs = Date.now() - timestamp;

  if (diffMs < 0 || diffMs < 60_000) {
    return { label: 'just now', title };
  }

  if (diffMs < 60 * 60_000) {
    const minutes = Math.floor(diffMs / 60_000);
    return { label: relativeTimeFormatter.format(-minutes, 'minute'), title };
  }

  if (diffMs < DAY_MS) {
    const hours = Math.floor(diffMs / (60 * 60_000));
    return { label: relativeTimeFormatter.format(-hours, 'hour'), title };
  }

  if (diffMs < 30 * DAY_MS) {
    const days = Math.floor(diffMs / DAY_MS);
    return { label: relativeTimeFormatter.format(-days, 'day'), title };
  }

  return { label: shortDateFormatter.format(date), title };
}

function getSafeUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    return '';
  }
  return rawUrl.startsWith('https://') || rawUrl.startsWith('http://') ? rawUrl : '';
}

function AlertIcon() {
  return (
    <svg
      className="alert-icon"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <line x1="12" y1="8" x2="12" y2="12.5" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  );
}

export default function RepoList({ onSessionExpired }) {
  const [status, setStatus] = useState('loading');
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [repos, setRepos] = useState([]);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState('');
  const requestIdRef = useRef(0);

  const loadRepos = useCallback(async () => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    setStatus('loading');
    setError(null);

    try {
      const result = await fetchUserRepos();

      if (requestIdRef.current !== requestId) {
        return;
      }

      if (result.status === 'reauth_required') {
        onSessionExpired(result.error);
        return;
      }

      if (result.status === 'rate_limited') {
        setError({
          title: 'GitHub rate limit reached',
          message: result.error,
        });
        setStatus('error');
        return;
      }

      setRepos(result.repos);
      setStatus('loaded');
    } catch (err) {
      if (requestIdRef.current !== requestId) {
        return;
      }

      setError({
        title: 'Could not load repositories',
        message: err.message || 'Please check your connection and try again.',
      });
      setStatus('error');
    }
  }, [onSessionExpired]);

  useEffect(() => {
    loadRepos();
    return () => {
      requestIdRef.current += 1;
    };
  }, [loadRepos]);

  useEffect(() => {
    if (status !== 'loading') {
      setShowSkeleton(false);
      return undefined;
    }

    const timer = window.setTimeout(() => setShowSkeleton(true), SKELETON_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [status]);

  const trimmedQuery = query.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();

  const filteredRepos = useMemo(() => {
    if (!normalizedQuery) {
      return repos;
    }
    return repos.filter((repo) => repo.name.toLowerCase().includes(normalizedQuery));
  }, [repos, normalizedQuery]);

  const countLabel =
    status === 'loaded'
      ? normalizedQuery
        ? `${filteredRepos.length} of ${repos.length}`
        : `${repos.length}`
      : '';

  return (
    <section className="repos-section" aria-labelledby="repos-heading">
      <div className="repos-header">
        <div className="repos-title-group">
          <h2 id="repos-heading" className="section-heading">
            Public repositories
          </h2>
          {countLabel ? (
            <span className="repo-count tabular" aria-live="polite">
              {countLabel}
            </span>
          ) : null}
        </div>

        <button
          type="button"
          className="text-button"
          onClick={loadRepos}
          disabled={status === 'loading'}
        >
          {status === 'loading' ? 'Loading...' : 'Refresh'}
        </button>
      </div>

      {status === 'loaded' && repos.length > 0 ? (
        <div className="search-field">
          <label htmlFor="repo-search" className="search-label">
            Search by name
          </label>
          <div className="search-input-row">
            <input
              id="repo-search"
              type="search"
              className="search-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="e.g. reprotrace"
              autoComplete="off"
              spellCheck={false}
            />
            {query ? (
              <button
                type="button"
                className="btn-secondary btn-compact"
                onClick={() => setQuery('')}
              >
                Clear
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {status === 'loading' ? (
        <div className="repo-loading" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading public repositories</span>
          {showSkeleton ? (
            <ul className="repo-list" aria-hidden="true">
              {[0, 1, 2].map((item) => (
                <li key={item} className="repo-item">
                  <div className="repo-row-top">
                    <div className="skeleton skeleton-repo-name" />
                    <div className="skeleton skeleton-repo-date" />
                  </div>
                  <div className="skeleton skeleton-repo-desc" />
                  <div className="skeleton skeleton-repo-meta" />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {status === 'error' && error ? (
        <div className="alert-error" role="alert">
          <AlertIcon />
          <div className="alert-body">
            <p className="alert-title">{error.title}</p>
            <p className="alert-message">{error.message}</p>
            <div className="alert-actions">
              <button type="button" className="text-button" onClick={loadRepos}>
                Retry
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {status === 'loaded' && repos.length === 0 ? (
        <div className="empty-state">
          <p className="empty-title">No public repositories found</p>
          <p className="empty-message">
            Public repositories owned by your GitHub account will appear here.
          </p>
          <button type="button" className="text-button" onClick={loadRepos}>
            Refresh list
          </button>
        </div>
      ) : null}

      {status === 'loaded' && repos.length > 0 && filteredRepos.length === 0 ? (
        <div className="empty-state">
          <p className="empty-title">No matching repositories</p>
          <p className="empty-message">
            No public repository name contains &ldquo;{trimmedQuery}&rdquo;.
          </p>
          <button type="button" className="text-button" onClick={() => setQuery('')}>
            Clear search
          </button>
        </div>
      ) : null}

      {status === 'loaded' && filteredRepos.length > 0 ? (
        <ul className="repo-list">
          {filteredRepos.map((repo) => {
            const updated = formatUpdatedAt(repo.updatedAt);
            const safeUrl = getSafeUrl(repo.url);

            return (
              <li key={repo.id} className="repo-item">
                <div className="repo-row-top">
                  {safeUrl ? (
                    <a
                      className="repo-name"
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={repo.fullName || repo.name}
                    >
                      {repo.name}
                    </a>
                  ) : (
                    <span className="repo-name" title={repo.fullName || repo.name}>
                      {repo.name}
                    </span>
                  )}
                  {updated.label ? (
                    <time
                      className="repo-updated tabular"
                      dateTime={repo.updatedAt}
                      title={updated.title}
                    >
                      Updated {updated.label}
                    </time>
                  ) : null}
                </div>

                {repo.description ? (
                  <p className="repo-description">{repo.description}</p>
                ) : null}

                {repo.language || repo.defaultBranch ? (
                  <div className="repo-meta">
                    {repo.language ? <span>{repo.language}</span> : null}
                    {repo.defaultBranch ? (
                      <span className="mono">{repo.defaultBranch}</span>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
