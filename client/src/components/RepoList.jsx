import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { connectProject, deleteProject, fetchProjects } from '../api/projects.js';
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

export default function RepoList({ onOpenProject, onSessionExpired }) {
  const [status, setStatus] = useState('loading');
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [repos, setRepos] = useState([]);
  const [projectsByRepoId, setProjectsByRepoId] = useState(() => new Map());
  const [error, setError] = useState(null);
  const [query, setQuery] = useState('');
  const [connectingRepoId, setConnectingRepoId] = useState(null);
  const [confirmDisconnectRepoId, setConfirmDisconnectRepoId] = useState(null);
  const [disconnectingRepoId, setDisconnectingRepoId] = useState(null);
  const [rowErrors, setRowErrors] = useState(() => new Map());
  const requestIdRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const setRowError = useCallback((repoId, message) => {
    setRowErrors((prev) => {
      const next = new Map(prev);
      if (message) {
        next.set(repoId, message);
      } else {
        next.delete(repoId);
      }
      return next;
    });
  }, []);

  const loadRepos = useCallback(async () => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    setStatus('loading');
    setError(null);
    setRowErrors(new Map());
    setConfirmDisconnectRepoId(null);

    try {
      const [reposResult, projectsResult] = await Promise.all([
        fetchUserRepos(),
        fetchProjects(),
      ]);

      if (requestIdRef.current !== requestId) {
        return;
      }

      if (reposResult.status === 'reauth_required') {
        onSessionExpired(reposResult.error);
        return;
      }

      if (projectsResult.status === 'reauth_required') {
        onSessionExpired(projectsResult.error);
        return;
      }

      if (reposResult.status === 'rate_limited') {
        setError({
          title: 'GitHub rate limit reached',
          message: reposResult.error,
        });
        setStatus('error');
        return;
      }

      const nextMap = new Map();
      for (const project of projectsResult.projects) {
        nextMap.set(project.githubRepoId, project);
      }

      setRepos(reposResult.repos);
      setProjectsByRepoId(nextMap);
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

  useEffect(() => {
    if (confirmDisconnectRepoId == null) {
      return undefined;
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape' && disconnectingRepoId == null) {
        setConfirmDisconnectRepoId(null);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmDisconnectRepoId, disconnectingRepoId]);

  const refreshProjectsOnly = useCallback(async () => {
    const result = await fetchProjects();
    if (!isMountedRef.current) {
      return;
    }
    if (result.status === 'reauth_required') {
      onSessionExpired(result.error);
      return;
    }
    const nextMap = new Map();
    for (const project of result.projects) {
      nextMap.set(project.githubRepoId, project);
    }
    setProjectsByRepoId(nextMap);
  }, [onSessionExpired]);

  async function handleConnect(repo) {
    setConnectingRepoId(repo.id);
    setRowError(repo.id, '');
    setConfirmDisconnectRepoId(null);

    try {
      const result = await connectProject(repo.id);
      if (!isMountedRef.current) {
        return;
      }

      if (result.status === 'reauth_required') {
        onSessionExpired(result.error);
        return;
      }

      if (result.status === 'already_connected') {
        if (result.projectId) {
          await refreshProjectsOnly();
          if (isMountedRef.current) {
            setRowError(repo.id, 'This repository is already connected to your account.');
          }
        } else {
          setRowError(repo.id, result.error);
        }
        return;
      }

      if (result.status === 'rate_limited') {
        setRowError(repo.id, result.error);
        return;
      }

      setProjectsByRepoId((prev) => {
        const next = new Map(prev);
        next.set(result.project.githubRepoId, result.project);
        return next;
      });
      onOpenProject(result.project.id);
    } catch (err) {
      if (isMountedRef.current) {
        setRowError(repo.id, err.message || 'Could not connect this repository.');
      }
    } finally {
      if (isMountedRef.current) {
        setConnectingRepoId(null);
      }
    }
  }

  async function handleDisconnect(repo, project) {
    setDisconnectingRepoId(repo.id);
    setRowError(repo.id, '');

    try {
      const result = await deleteProject(project.id);
      if (!isMountedRef.current) {
        return;
      }

      if (result.status === 'reauth_required') {
        onSessionExpired(result.error);
        return;
      }

      setProjectsByRepoId((prev) => {
        const next = new Map(prev);
        next.delete(repo.id);
        return next;
      });
      setConfirmDisconnectRepoId(null);

      if (result.status === 'not_found') {
        setRowError(repo.id, 'This repository was already disconnected.');
      }
    } catch (err) {
      if (isMountedRef.current) {
        setRowError(repo.id, err.message || 'Could not disconnect this repository.');
      }
    } finally {
      if (isMountedRef.current) {
        setDisconnectingRepoId(null);
      }
    }
  }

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

  const connectedCount = useMemo(() => {
    let count = 0;
    for (const repo of repos) {
      if (projectsByRepoId.has(repo.id)) {
        count += 1;
      }
    }
    return count;
  }, [repos, projectsByRepoId]);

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
              {connectedCount > 0 ? ` · ${connectedCount} connected` : ''}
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
            const connectedProject = projectsByRepoId.get(repo.id) || null;
            const isConnecting = connectingRepoId === repo.id;
            const isDisconnecting = disconnectingRepoId === repo.id;
            const isConfirming = confirmDisconnectRepoId === repo.id;
            const rowError = rowErrors.get(repo.id) || '';
            const busyElsewhere =
              (connectingRepoId != null && connectingRepoId !== repo.id) ||
              (disconnectingRepoId != null && disconnectingRepoId !== repo.id);

            return (
              <li key={repo.id} className="repo-item">
                <div className="repo-row-layout">
                  <div className="repo-info">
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

                    <div className="repo-meta">
                      {connectedProject ? (
                        <span className="status-connected">
                          <span className="status-dot" aria-hidden="true" />
                          Connected
                        </span>
                      ) : null}
                      {repo.language ? <span>{repo.language}</span> : null}
                      {repo.defaultBranch ? (
                        <span className="mono">{repo.defaultBranch}</span>
                      ) : null}
                    </div>
                  </div>

                  <div className="repo-actions">
                    {connectedProject ? (
                      <>
                        <a
                          className="btn-secondary btn-compact"
                          href={`/projects/${encodeURIComponent(connectedProject.id)}`}
                          onClick={(event) => {
                            if (
                              !event.metaKey &&
                              !event.ctrlKey &&
                              !event.shiftKey &&
                              !event.altKey &&
                              event.button === 0
                            ) {
                              event.preventDefault();
                              onOpenProject(connectedProject.id);
                            }
                          }}
                        >
                          View setup
                        </a>
                        <button
                          type="button"
                          className="text-button text-button-danger"
                          onClick={() => {
                            setRowError(repo.id, '');
                            setConfirmDisconnectRepoId(isConfirming ? null : repo.id);
                          }}
                          disabled={isDisconnecting || busyElsewhere}
                        >
                          Disconnect
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn-secondary btn-compact"
                        onClick={() => handleConnect(repo)}
                        disabled={isConnecting || busyElsewhere}
                      >
                        {isConnecting ? 'Connecting...' : 'Connect'}
                      </button>
                    )}
                  </div>
                </div>

                {connectedProject && isConfirming ? (
                  <div
                    className="inline-confirm"
                    role="region"
                    aria-label={`Confirm disconnecting ${repo.fullName || repo.name}`}
                  >
                    <p className="inline-confirm-text">
                      Disconnect <strong>{repo.fullName || repo.name}</strong>? Its stored webhook
                      secret will be deleted.
                    </p>
                    <div className="inline-confirm-actions">
                      <button
                        type="button"
                        className="btn-secondary btn-compact"
                        onClick={() => setConfirmDisconnectRepoId(null)}
                        disabled={isDisconnecting}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="btn-danger btn-compact"
                        onClick={() => handleDisconnect(repo, connectedProject)}
                        disabled={isDisconnecting}
                      >
                        {isDisconnecting ? 'Disconnecting...' : 'Disconnect repository'}
                      </button>
                    </div>
                  </div>
                ) : null}

                {rowError ? (
                  <p className="row-error" role="alert">
                    {rowError}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
