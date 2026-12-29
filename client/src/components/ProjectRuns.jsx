import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchProjectRuns } from '../api/projects.js';

const POLL_INTERVAL_MS = 5_000;
const SKELETON_DELAY_MS = 300;

const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const SUMMARY_CARDS = [
  {
    key: 'pending',
    label: 'Pending',
    statuses: ['received', 'running'],
    accentClass: 'summary-card-pending',
  },
  {
    key: 'flaky',
    label: 'Flaky',
    statuses: ['flaky'],
    accentClass: 'summary-card-flaky',
  },
  {
    key: 'consistently_failing',
    label: 'Consistently failing',
    statuses: ['consistently_failing'],
    accentClass: 'summary-card-failing',
  },
  {
    key: 'not_reproduced',
    label: 'Not reproduced',
    statuses: ['not_reproduced'],
    accentClass: 'summary-card-clear',
  },
];

const STATUS_META = {
  received: { label: 'Received', className: 'status-badge-pending' },
  running: { label: 'Running', className: 'status-badge-pending' },
  flaky: { label: 'Flaky', className: 'status-badge-flaky' },
  consistently_failing: { label: 'Consistently failing', className: 'status-badge-failing' },
  not_reproduced: { label: 'Not reproduced', className: 'status-badge-clear' },
  error: { label: 'Error', className: 'status-badge-error' },
};

function formatLocalDateTime(isoString) {
  if (!isoString) {
    return '';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return dateTimeFormatter.format(date);
}

function getShortSha(sha) {
  if (typeof sha !== 'string') {
    return '';
  }
  return sha.slice(0, 7);
}

function formatDuration(durationMs) {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs < 0) {
    return '';
  }
  if (durationMs < 1_000) {
    return `${Math.round(durationMs)} ms`;
  }
  return `${(durationMs / 1_000).toFixed(1)} s`;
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

export default function ProjectRuns({ projectId, onSessionExpired }) {
  const [status, setStatus] = useState('loading');
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [runs, setRuns] = useState([]);
  const [error, setError] = useState('');
  const [activeFilter, setActiveFilter] = useState(null);
  const [expandedAttempt, setExpandedAttempt] = useState(null);
  const requestIdRef = useRef(0);
  const hasLoadedRef = useRef(false);

  const loadRuns = useCallback(
    async ({ showLoading = false } = {}) => {
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;

      if (showLoading) {
        setStatus('loading');
      }

      try {
        const result = await fetchProjectRuns(projectId);
        if (requestIdRef.current !== requestId) {
          return;
        }

        if (result.status === 'reauth_required') {
          onSessionExpired(result.error);
          return;
        }

        if (result.status === 'not_found') {
          setError(result.error || 'This project could not be found.');
          setStatus('error');
          return;
        }

        setRuns(result.runs);
        setError('');
        hasLoadedRef.current = true;
        setStatus('loaded');
      } catch (err) {
        if (requestIdRef.current !== requestId) {
          return;
        }

        setError(err.message || 'Could not load runs. Please try again.');
        if (!hasLoadedRef.current) {
          setStatus('error');
        }
      }
    },
    [projectId, onSessionExpired],
  );

  useEffect(() => {
    hasLoadedRef.current = false;
    setRuns([]);
    setError('');
    setActiveFilter(null);
    setExpandedAttempt(null);
    loadRuns({ showLoading: true });

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadRuns({ showLoading: false });
      }
    }, POLL_INTERVAL_MS);

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        loadRuns({ showLoading: false });
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      requestIdRef.current += 1;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [loadRuns]);

  useEffect(() => {
    if (status !== 'loading') {
      setShowSkeleton(false);
      return undefined;
    }

    const timer = window.setTimeout(() => setShowSkeleton(true), SKELETON_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [status]);

  const counts = useMemo(() => {
    const result = {
      pending: 0,
      flaky: 0,
      consistently_failing: 0,
      not_reproduced: 0,
    };

    for (const run of runs) {
      if (run.status === 'received' || run.status === 'running') {
        result.pending += 1;
      } else if (run.status === 'flaky') {
        result.flaky += 1;
      } else if (run.status === 'consistently_failing') {
        result.consistently_failing += 1;
      } else if (run.status === 'not_reproduced') {
        result.not_reproduced += 1;
      }
    }

    return result;
  }, [runs]);

  const activeCard = useMemo(
    () => SUMMARY_CARDS.find((card) => card.key === activeFilter) || null,
    [activeFilter],
  );

  const filteredRuns = useMemo(() => {
    if (!activeCard) {
      return runs;
    }
    return runs.filter((run) => activeCard.statuses.includes(run.status));
  }, [runs, activeCard]);

  function handleCardClick(cardKey) {
    setActiveFilter((prev) => (prev === cardKey ? null : cardKey));
  }

  function handleAttemptToggle(runId, attemptNumber) {
    setExpandedAttempt((prev) =>
      prev && prev.runId === runId && prev.number === attemptNumber
        ? null
        : { runId, number: attemptNumber },
    );
  }

  return (
    <div className="setup-section" aria-labelledby="runs-heading">
      <div className="setup-heading-row">
        <h3 id="runs-heading" className="setup-heading">
          Runs
        </h3>
        {activeCard ? (
          <button
            type="button"
            className="text-button"
            onClick={() => setActiveFilter(null)}
          >
            Clear filter
          </button>
        ) : null}
      </div>

      {status === 'loading' ? (
        <div className="runs-loading" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading runs</span>
          {showSkeleton ? (
            <div aria-hidden="true">
              <div className="summary-grid">
                {SUMMARY_CARDS.map((card) => (
                  <div key={card.key} className="skeleton skeleton-summary-card" />
                ))}
              </div>
              <ul className="run-list">
                {[0, 1, 2].map((item) => (
                  <li key={item} className="run-item">
                    <div className="skeleton skeleton-run-file" />
                    <div className="skeleton skeleton-run-meta" />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {status === 'error' && error ? (
        <div className="alert-error" role="alert">
          <AlertIcon />
          <div className="alert-body">
            <p className="alert-title">Could not load runs</p>
            <p className="alert-message">{error}</p>
            <div className="alert-actions">
              <button
                type="button"
                className="text-button"
                onClick={() => loadRuns({ showLoading: true })}
              >
                Retry
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {status === 'loaded' ? (
        <>
          <div className="summary-grid" role="group" aria-label="Filter runs by status">
            {SUMMARY_CARDS.map((card) => {
              const isActive = activeFilter === card.key;
              return (
                <button
                  key={card.key}
                  type="button"
                  className={`summary-card ${card.accentClass}${isActive ? ' is-active' : ''}`}
                  aria-pressed={isActive}
                  onClick={() => handleCardClick(card.key)}
                >
                  <span className="summary-card-label">{card.label}</span>
                  <span className="summary-card-count tabular">{counts[card.key]}</span>
                </button>
              );
            })}
          </div>

          {error ? (
            <div className="alert-error alert-compact" role="alert">
              <AlertIcon />
              <div className="alert-body">
                <p className="alert-message">{error}</p>
                <div className="alert-actions">
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => loadRuns({ showLoading: false })}
                  >
                    Retry
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {runs.length === 0 ? (
            <div className="empty-state">
              <p className="empty-title">No test failure reports yet</p>
              <p className="empty-message">
                Reports sent to <code>POST /webhook</code> from GitHub Actions or the local test
                script will appear here. This list refreshes every 5 seconds.
              </p>
            </div>
          ) : filteredRuns.length === 0 && activeCard ? (
            <div className="empty-state">
              <p className="empty-title">No {activeCard.label.toLowerCase()} runs</p>
              <p className="empty-message">
                No reports currently match the {activeCard.label} filter.
              </p>
              <button
                type="button"
                className="text-button"
                onClick={() => setActiveFilter(null)}
              >
                Show all runs
              </button>
            </div>
          ) : (
            <ul className="run-list">
              {filteredRuns.map((run) => {
                const statusMeta = STATUS_META[run.status] || {
                  label: run.status,
                  className: 'status-badge-pending',
                };
                const formattedTime = formatLocalDateTime(run.createdAt);
                const attempts = Array.isArray(run.attempts) ? run.attempts : [];
                const activeAttempt =
                  expandedAttempt && expandedAttempt.runId === run.id
                    ? attempts.find((attempt) => attempt.number === expandedAttempt.number) || null
                    : null;

                return (
                  <li key={run.id} className="run-item">
                    <div className="run-row">
                      <div className="run-main">
                        <span className="run-file mono">{run.testFile}</span>
                        <div className="run-meta">
                          <span className="run-sha mono" title={run.sha}>
                            {getShortSha(run.sha)}
                          </span>
                          {formattedTime ? (
                            <time className="run-time tabular" dateTime={run.createdAt}>
                              {formattedTime}
                            </time>
                          ) : null}
                        </div>
                      </div>
                      <span className={`status-badge ${statusMeta.className}`}>
                        {statusMeta.label}
                      </span>
                    </div>

                    {run.errorMessage ? (
                      <p className="run-error-message">{run.errorMessage}</p>
                    ) : null}

                    {attempts.length > 0 ? (
                      <div className="attempts-block">
                        <div
                          className="attempt-marks"
                          role="group"
                          aria-label={`Test attempts for ${run.testFile}`}
                        >
                          {attempts.map((attempt) => {
                            const isExpanded =
                              activeAttempt !== null && activeAttempt.number === attempt.number;
                            const duration = formatDuration(attempt.durationMs);
                            const label = attempt.passed ? 'Pass' : 'Fail';

                            return (
                              <button
                                key={attempt.number}
                                type="button"
                                className={`attempt-mark ${
                                  attempt.passed ? 'attempt-mark-pass' : 'attempt-mark-fail'
                                }${isExpanded ? ' is-expanded' : ''}`}
                                aria-expanded={isExpanded}
                                onClick={() => handleAttemptToggle(run.id, attempt.number)}
                              >
                                <span className="tabular">#{attempt.number}</span>
                                <span>{label}</span>
                                {duration ? (
                                  <span className="attempt-mark-duration tabular">{duration}</span>
                                ) : null}
                              </button>
                            );
                          })}
                        </div>

                        {activeAttempt ? (
                          <div className="attempt-log-panel">
                            <div className="attempt-log-header">
                              <span className="attempt-log-title">
                                Attempt #{activeAttempt.number} log (
                                {activeAttempt.passed ? 'Pass' : 'Fail'}
                                {formatDuration(activeAttempt.durationMs)
                                  ? `, ${formatDuration(activeAttempt.durationMs)}`
                                  : ''}
                                )
                              </span>
                              <button
                                type="button"
                                className="text-button"
                                onClick={() => setExpandedAttempt(null)}
                              >
                                Hide log
                              </button>
                            </div>
                            <pre className="attempt-log">
                              <code>{activeAttempt.log || 'No output captured.'}</code>
                            </pre>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : null}
    </div>
  );
}
