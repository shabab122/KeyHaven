import { useContext } from 'react';
import { AccountContext } from '../account-context';
import { api } from '../api';
import { Brand, Guide, Notice, useAction } from './Common';

export function Header() {
  const account = useContext(AccountContext);
  const { busy, error, perform } = useAction();
  return (
    <>
      <header className="topbar">
        <div className="container">
          <Brand />
          <nav className="header-actions" aria-label="Account navigation">
            <a
              href="/dashboard"
              aria-current={location.pathname === '/dashboard' ? 'page' : undefined}
            >
              Dashboard
            </a>
            <a
              href="/settings"
              aria-current={location.pathname === '/settings' ? 'page' : undefined}
            >
              Settings
            </a>
            <a
              href="/security"
              aria-current={location.pathname === '/security' ? 'page' : undefined}
            >
              Security
            </a>
            <a
              href="/sessions"
              aria-current={location.pathname === '/sessions' ? 'page' : undefined}
            >
              Devices
            </a>
            <a
              href="/activity"
              aria-current={location.pathname === '/activity' ? 'page' : undefined}
            >
              Activity
            </a>
            <a
              href="/comparison"
              aria-current={location.pathname === '/comparison' ? 'page' : undefined}
            >
              Compare hashes
            </a>
            <a href="/privacy" aria-current={location.pathname === '/privacy' ? 'page' : undefined}>
              Privacy
            </a>
            {account?.staffAccess && (
              <a href="/admin" aria-current={location.pathname === '/admin' ? 'page' : undefined}>
                Admin
              </a>
            )}
            <Guide />
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                perform(async () => {
                  await api('logout', {});
                  location.replace('/login');
                })
              }
            >
              Sign out
            </button>
          </nav>
        </div>
      </header>
      {error && (
        <div className="container">
          <Notice>{error}</Notice>
        </div>
      )}
    </>
  );
}
