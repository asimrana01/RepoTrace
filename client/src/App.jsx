import { useCallback, useEffect, useState } from 'react';
import { fetchCurrentUser } from './api/auth.js';
import LoadingView from './components/LoadingView.jsx';
import SignInView from './components/SignInView.jsx';
import SignedInView from './components/SignedInView.jsx';

const OAUTH_ERROR_MESSAGES = {
  cancelled: {
    title: 'Sign-in cancelled on GitHub',
    message: 'You cancelled the authorization request on GitHub. Sign in again whenever you are ready.',
  },
  invalid_state: {
    title: 'Sign-in session expired',
    message: 'The security state check did not match your session. Start the sign-in again.',
  },
  token_exchange_failed: {
    title: 'Could not complete GitHub sign-in',
    message: 'GitHub did not accept the authorization code. Please try signing in again.',
  },
  profile_fetch_failed: {
    title: 'Could not load your GitHub profile',
    message: 'Your GitHub profile could not be retrieved. Please try signing in again.',
  },
  github_error: {
    title: 'GitHub returned an error',
    message: 'GitHub could not authorize this request. Please try signing in again.',
  },
  server_error: {
    title: 'Could not save your session',
    message: 'A server error interrupted sign-in. Please try again in a moment.',
  },
};

function getOAuthError(code) {
  if (!code) {
    return null;
  }
  return (
    OAUTH_ERROR_MESSAGES[code] || {
      title: 'Sign-in failed',
      message: 'Something interrupted GitHub sign-in. Please try again.',
    }
  );
}

export default function App() {
  const [status, setStatus] = useState('loading');
  const [user, setUser] = useState(null);
  const [error, setError] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return getOAuthError(params.get('error'));
  });
  const [isConnectionError, setIsConnectionError] = useState(false);

  // Remove ?error=... from the address bar after reading it so refreshes stay clean.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('error')) {
      params.delete('error');
      const nextQuery = params.toString();
      const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  const loadSession = useCallback(async ({ clearError = false } = {}) => {
    setStatus('loading');
    setIsConnectionError(false);
    if (clearError) {
      setError(null);
    }

    try {
      const result = await fetchCurrentUser();
      if (result.user) {
        setUser(result.user);
        setError(null);
        setStatus('signed_in');
      } else {
        setUser(null);
        setStatus('signed_out');
      }
    } catch (err) {
      setUser(null);
      setIsConnectionError(true);
      setError({
        title: 'Cannot reach the ReproTrace server',
        message: err.message || 'Check that the backend server and MongoDB are running, then retry.',
      });
      setStatus('signed_out');
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  function handleSignedOut() {
    setUser(null);
    setError(null);
    setIsConnectionError(false);
    setStatus('signed_out');
  }

  const handleSessionExpired = useCallback((message) => {
    setUser(null);
    setIsConnectionError(false);
    setError({
      title: 'Please sign in again',
      message: message || 'Your GitHub session is no longer valid. Please sign in again.',
    });
    setStatus('signed_out');
  }, []);

  return (
    <div className="page-shell">
      <header className="site-header">
        <div className="header-inner">
          <div className="brand">
            <svg
              className="brand-mark"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M4 17H9L12.5 8H20"
                stroke="#00232E"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M9 17L12.5 14H17"
                stroke="#4EA3CB"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="19" cy="14" r="2.2" fill="#CA391A" />
            </svg>
            <span className="brand-name">ReproTrace</span>
          </div>
          {status === 'signed_in' ? (
            <span className="header-status">Signed in</span>
          ) : null}
        </div>
      </header>

      <main className="page-main">
        {status === 'loading' ? <LoadingView /> : null}
        {status === 'signed_out' ? (
          <SignInView
            error={error}
            onDismissError={() => {
              setError(null);
              setIsConnectionError(false);
            }}
            onRetryConnection={() => loadSession({ clearError: true })}
            isConnectionError={isConnectionError}
          />
        ) : null}
        {status === 'signed_in' && user ? (
          <SignedInView
            user={user}
            onSignedOut={handleSignedOut}
            onSessionExpired={handleSessionExpired}
          />
        ) : null}
      </main>
    </div>
  );
}
