import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteProject, fetchProject } from '../api/projects.js';
import ProjectRuns from './ProjectRuns.jsx';

const SKELETON_DELAY_MS = 300;
const COPY_FEEDBACK_MS = 2000;

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

function formatCreatedAt(isoString) {
  if (!isoString) {
    return '';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return dateFormatter.format(date);
}

function buildWorkflowSnippet() {
  return `- name: Report test failure to ReproTrace
  if: failure()
  env:
    REPROTRACE_URL: \${{ secrets.REPROTRACE_URL }}
    REPROTRACE_SECRET: \${{ secrets.REPROTRACE_SECRET }}
    REPO: \${{ github.repository }}
    SHA: \${{ github.sha }}
    TEST_FILE: test/users.test.js
  run: |
    node --input-type=module -e '
      import crypto from "node:crypto";

      const baseUrl = (process.env.REPROTRACE_URL || "").replace(/\\/+$/, "");
      const secret = process.env.REPROTRACE_SECRET || "";
      if (!baseUrl || !secret) {
        throw new Error("Missing REPROTRACE_URL or REPROTRACE_SECRET.");
      }

      const body = JSON.stringify({
        repo: process.env.REPO,
        sha: process.env.SHA,
        testFile: process.env.TEST_FILE,
      });
      const signature = crypto
        .createHmac("sha256", secret)
        .update(body, "utf8")
        .digest("hex");

      const res = await fetch(\`\${baseUrl}/webhook\`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-signature-256": \`sha256=\${signature}\`,
        },
        body,
      });
      if (!res.ok) {
        throw new Error(\`ReproTrace webhook returned HTTP \${res.status}\`);
      }
    '`
    .split('\n')
    .map((line) => (line.length > 0 ? `      ${line}` : line))
    .join('\n');
}

const WORKFLOW_SNIPPET = buildWorkflowSnippet();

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

function useCopyState() {
  const [copiedKey, setCopiedKey] = useState('');
  const [copyError, setCopyError] = useState('');
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const copyText = useCallback(async (key, text) => {
    setCopyError('');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopiedKey('');
      }, COPY_FEEDBACK_MS);
    } catch {
      setCopyError('Could not copy automatically. Select the text and copy it manually.');
    }
  }, []);

  return { copiedKey, copyError, copyText };
}

export default function ProjectView({ projectId, onBack, onSessionExpired }) {
  const [status, setStatus] = useState('loading');
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [project, setProject] = useState(null);
  const [error, setError] = useState(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectError, setDisconnectError] = useState('');
  const requestIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const { copiedKey, copyError, copyText } = useCopyState();

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadProject = useCallback(async () => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    setStatus('loading');
    setError(null);
    setConfirmDisconnect(false);
    setDisconnectError('');

    try {
      const result = await fetchProject(projectId);
      if (requestIdRef.current !== requestId) {
        return;
      }

      if (result.status === 'reauth_required') {
        onSessionExpired(result.error);
        return;
      }

      if (result.status === 'not_found') {
        setProject(null);
        setError({
          title: 'Project not found',
          message: result.error || 'This repository may have been disconnected.',
        });
        setStatus('not_found');
        return;
      }

      setProject(result.project);
      setStatus('loaded');
    } catch (err) {
      if (requestIdRef.current !== requestId) {
        return;
      }
      setError({
        title: 'Could not load project',
        message: err.message || 'Please check your connection and try again.',
      });
      setStatus('error');
    }
  }, [projectId, onSessionExpired]);

  useEffect(() => {
    loadProject();
    return () => {
      requestIdRef.current += 1;
    };
  }, [loadProject]);

  useEffect(() => {
    if (status !== 'loading') {
      setShowSkeleton(false);
      return undefined;
    }

    const timer = window.setTimeout(() => setShowSkeleton(true), SKELETON_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    if (!confirmDisconnect) {
      return undefined;
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape' && !disconnecting) {
        setConfirmDisconnect(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmDisconnect, disconnecting]);

  async function handleDisconnect() {
    if (!project) {
      return;
    }
    setDisconnecting(true);
    setDisconnectError('');

    try {
      const result = await deleteProject(project.id);
      if (!isMountedRef.current) {
        return;
      }

      if (result.status === 'reauth_required') {
        onSessionExpired(result.error);
        return;
      }

      onBack();
    } catch (err) {
      if (isMountedRef.current) {
        setDisconnectError(err.message || 'Could not disconnect this repository.');
        setDisconnecting(false);
      }
    }
  }

  const backLink = (
    <a
      href="/"
      className="back-link"
      onClick={(event) => {
        if (
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey &&
          event.button === 0
        ) {
          event.preventDefault();
          onBack();
        }
      }}
    >
      Back to repositories
    </a>
  );

  if (status === 'loading') {
    return (
      <section className="repos-section" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading project setup</span>
        {backLink}
        {showSkeleton ? (
          <div className="project-skeleton" aria-hidden="true">
            <div className="skeleton skeleton-heading" />
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-input" />
            <div className="skeleton skeleton-code" />
          </div>
        ) : null}
      </section>
    );
  }

  if ((status === 'error' || status === 'not_found') && error) {
    return (
      <section className="repos-section">
        {backLink}
        <div className="alert-error" role="alert">
          <AlertIcon />
          <div className="alert-body">
            <p className="alert-title">{error.title}</p>
            <p className="alert-message">{error.message}</p>
            <div className="alert-actions">
              {status === 'error' ? (
                <button type="button" className="text-button" onClick={loadProject}>
                  Retry
                </button>
              ) : (
                <button type="button" className="text-button" onClick={onBack}>
                  Return to repositories
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (!project) {
    return null;
  }

  const connectedDate = formatCreatedAt(project.createdAt);

  return (
    <section className="repos-section" aria-labelledby="project-heading">
      {backLink}

      <div className="project-header">
        <div className="project-title-group">
          <h2 id="project-heading" className="section-heading project-heading">
            {project.fullName}
          </h2>
          <p className="project-meta">
            <span className="status-connected">
              <span className="status-dot" aria-hidden="true" />
              Connected
            </span>
            {connectedDate ? <span className="tabular"> on {connectedDate}</span> : null}
          </p>
        </div>

        <button
          type="button"
          className="text-button text-button-danger"
          onClick={() => {
            setDisconnectError('');
            setConfirmDisconnect((prev) => !prev);
          }}
          disabled={disconnecting}
        >
          Disconnect
        </button>
      </div>

      {confirmDisconnect ? (
        <div
          className="inline-confirm"
          role="region"
          aria-label={`Confirm disconnecting ${project.fullName}`}
        >
          <p className="inline-confirm-text">
            Disconnect <strong>{project.fullName}</strong>? Its stored webhook secret will be
            deleted.
          </p>
          <div className="inline-confirm-actions">
            <button
              type="button"
              className="btn-secondary btn-compact"
              onClick={() => setConfirmDisconnect(false)}
              disabled={disconnecting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-danger btn-compact"
              onClick={handleDisconnect}
              disabled={disconnecting}
            >
              {disconnecting ? 'Disconnecting...' : 'Disconnect repository'}
            </button>
          </div>
        </div>
      ) : null}

      {disconnectError ? (
        <p className="row-error" role="alert">
          {disconnectError}
        </p>
      ) : null}

      <ProjectRuns projectId={project.id} onSessionExpired={onSessionExpired} />

      <div className="setup-section">
        <h3 className="setup-heading">Webhook secret</h3>
        <p className="setup-description">
          Store this secret in GitHub Actions so ReproTrace can verify incoming webhook signatures.
          Do not commit it to your repository.
        </p>
        <label htmlFor="webhook-secret" className="search-label">
          Signing secret (<code>REPROTRACE_SECRET</code>)
        </label>
        <div className="secret-row">
          <input
            id="webhook-secret"
            type="text"
            className="secret-input mono"
            value={project.webhookSecret}
            readOnly
            spellCheck={false}
            autoComplete="off"
            onFocus={(event) => event.target.select()}
          />
          <button
            type="button"
            className="btn-secondary btn-compact"
            onClick={() => copyText('secret', project.webhookSecret)}
          >
            {copiedKey === 'secret' ? 'Copied' : 'Copy'}
          </button>
        </div>
        {copyError ? (
          <p className="row-error" role="alert">
            {copyError}
          </p>
        ) : null}
      </div>

      <div className="setup-section">
        <h3 className="setup-heading">Where to add GitHub Actions secrets</h3>
        <p className="setup-description">
          In <strong>{project.fullName}</strong> on GitHub, open{' '}
          <strong>Settings</strong> &rarr; <strong>Secrets and variables</strong> &rarr;{' '}
          <strong>Actions</strong>, then select <strong>New repository secret</strong> and add both
          values below.
        </p>
        <dl className="secret-guide">
          <div className="secret-guide-row">
            <dt>
              <code>REPROTRACE_URL</code>
            </dt>
            <dd>
              Public base URL of your ReproTrace server without a trailing <code>/webhook</code>{' '}
              (for example, <code>https://reprotrace.example.com</code>). GitHub Actions cannot
              reach <code>localhost</code>.
            </dd>
          </div>
          <div className="secret-guide-row">
            <dt>
              <code>REPROTRACE_SECRET</code>
            </dt>
            <dd>The webhook secret copied from the field above.</dd>
          </div>
        </dl>
      </div>

      <div className="setup-section">
        <div className="setup-heading-row">
          <h3 className="setup-heading">GitHub Actions step</h3>
          <button
            type="button"
            className="btn-secondary btn-compact"
            onClick={() => copyText('snippet', WORKFLOW_SNIPPET)}
          >
            {copiedKey === 'snippet' ? 'Copied' : 'Copy step'}
          </button>
        </div>
        <p className="setup-description">
          Add this step after your test command. When tests fail, it POSTs{' '}
          <code>{'{ repo, sha, testFile }'}</code> to <code>REPROTRACE_URL/webhook</code>, signed
          with HMAC-SHA256 in the <code>x-signature-256</code> header. Set <code>TEST_FILE</code> to
          your failing test file path.
        </p>
        <p className="setup-description">
          Paste at the very start of an empty line, under your last step. This assumes steps are
          indented by 6 spaces.
        </p>
        <pre className="code-block">
          <code>{WORKFLOW_SNIPPET}</code>
        </pre>
      </div>
    </section>
  );
}
