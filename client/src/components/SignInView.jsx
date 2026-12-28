export default function SignInView({
  error,
  onDismissError,
  onRetryConnection,
  isConnectionError,
}) {
  return (
    <section className="content-column" aria-labelledby="sign-in-heading">
      <h1 id="sign-in-heading" className="page-heading">
        Sign in to ReproTrace
      </h1>
      <p className="page-description">
        Investigate flaky Node.js and PostgreSQL integration tests from GitHub Actions.
      </p>

      {error ? (
        <div className="alert-error" role="alert">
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
          <div className="alert-body">
            <p className="alert-title">{error.title}</p>
            <p className="alert-message">{error.message}</p>
            <div className="alert-actions">
              {isConnectionError ? (
                <button
                  type="button"
                  className="text-button"
                  onClick={onRetryConnection}
                >
                  Retry connection
                </button>
              ) : (
                <button
                  type="button"
                  className="text-button"
                  onClick={onDismissError}
                >
                  Dismiss
                </button>
              )}
            </div>
          </div>
        </div>
      ) : null}

      <div className="action-block">
        <a className="btn-primary" href="/auth/github">
          <svg
            className="btn-icon"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 2C6.48 2 2 6.58 2 12.23c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.49 0-.24-.01-1.05-.01-1.9-2.78.62-3.37-1.2-3.37-1.2-.45-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.9 1.57 2.35 1.12 2.92.86.09-.66.35-1.12.63-1.38-2.22-.26-4.55-1.14-4.55-5.06 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.27 2.75 1.05A9.34 9.34 0 0 1 12 6.95c.85 0 1.7.12 2.5.34 1.91-1.32 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.93-2.34 4.8-4.57 5.05.36.32.68.94.68 1.9 0 1.37-.01 2.47-.01 2.81 0 .27.18.6.69.49A10.22 10.22 0 0 0 22 12.23C22 6.58 17.52 2 12 2Z" />
          </svg>
          <span>Sign in with GitHub</span>
        </a>
        <p className="scope-note">
          Requests read-only profile access (<code>read:user</code>).
        </p>
      </div>
    </section>
  );
}
