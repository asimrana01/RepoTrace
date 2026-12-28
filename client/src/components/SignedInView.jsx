import { useEffect, useState } from 'react';
import { logoutUser } from '../api/auth.js';

export default function SignedInView({ user, onSignedOut }) {
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');

  useEffect(() => {
    setAvatarFailed(false);
  }, [user.avatarUrl]);

  const displayName = user.name || user.username;
  const showAvatarImage = Boolean(user.avatarUrl) && !avatarFailed;

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError('');

    try {
      await logoutUser();
      onSignedOut();
    } catch (err) {
      setSignOutError(err.message || 'Unable to sign out right now. Please try again.');
      setSigningOut(false);
    }
  }

  return (
    <section className="content-column" aria-labelledby="account-heading">
      <h1 id="account-heading" className="page-heading">
        Account
      </h1>

      <div className="profile-header">
        {showAvatarImage ? (
          <img
            className="avatar"
            src={user.avatarUrl}
            alt={`${displayName}'s GitHub avatar`}
            width="56"
            height="56"
            referrerPolicy="no-referrer"
            onError={() => setAvatarFailed(true)}
          />
        ) : (
          <div className="avatar avatar-fallback" aria-hidden="true">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="8.5" r="4" />
              <path d="M5 20c0-3.5 3.1-6 7-6s7 2.5 7 6" />
            </svg>
          </div>
        )}

        <div className="profile-identity">
          <p className="profile-name" title={displayName}>
            {displayName}
          </p>
          <p className="profile-username">@{user.username}</p>
        </div>
      </div>

      <dl className="detail-list">
        <div className="detail-row">
          <dt>GitHub ID</dt>
          <dd className="mono">{user.githubId}</dd>
        </div>
        <div className="detail-row">
          <dt>Profile scope</dt>
          <dd className="mono">read:user</dd>
        </div>
      </dl>

      {signOutError ? (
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
            <p className="alert-title">Could not sign out</p>
            <p className="alert-message">{signOutError}</p>
          </div>
        </div>
      ) : null}

      <div className="action-block">
        <button
          type="button"
          className="btn-secondary"
          onClick={handleSignOut}
          disabled={signingOut}
        >
          {signingOut ? 'Signing out...' : 'Sign out'}
        </button>
      </div>
    </section>
  );
}
