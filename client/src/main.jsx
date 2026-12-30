import { createRoot } from 'react-dom/client';
import '@fontsource-variable/dm-sans';
import './style.css';
import { Privacy } from './pages/Privacy';
import { Admin } from './pages/Admin';
import { AccountContext } from './account-context';
import { Access } from './pages/Access';
import { Dashboard } from './pages/Dashboard';
import { Settings } from './pages/Settings';
import { Security } from './pages/Security';
import { Activity } from './pages/Activity';
import { Sessions } from './pages/Sessions';
import { Comparison } from './pages/Comparison';
import { Brand } from './components/Common';
import { api } from './api';

const root = createRoot(document.getElementById('root'));
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});

// Email-link secrets live in memory only; remove the fragment from browser history.
const fragment = new URLSearchParams(location.hash.slice(1));
const rawToken = fragment.get('token');
const linkPurpose = fragment.get('purpose');
const link = rawToken && linkPurpose ? { token: rawToken, purpose: linkPurpose } : null;
if (link) history.replaceState(null, '', location.pathname);
// Clicking an email link into an already open page can be same-document navigation.
window.addEventListener('hashchange', () => {
  const params = new URLSearchParams(location.hash.slice(1));
  if (params.has('token') && params.has('purpose')) location.reload();
});
async function start() {
  try {
    if (
      [
        '/dashboard',
        '/comparison',
        '/settings',
        '/security',
        '/sessions',
        '/activity',
        '/admin',
        '/privacy',
      ].includes(location.pathname)
    ) {
      const account = await api('me');
      root.render(
        <AccountContext.Provider value={account}>
          {location.pathname === '/comparison' ? (
            <Comparison />
          ) : location.pathname === '/settings' ? (
            <Settings account={account} link={link} />
          ) : location.pathname === '/security' ? (
            <Security account={account} />
          ) : location.pathname === '/sessions' ? (
            <Sessions />
          ) : location.pathname === '/activity' ? (
            <Activity />
          ) : location.pathname === '/privacy' ? (
            <Privacy account={account} />
          ) : location.pathname === '/admin' ? (
            <Admin account={account} />
          ) : (
            <Dashboard initial={account} />
          )}
        </AccountContext.Provider>
      );
    } else {
      const info = await api('config');
      if (info.signedIn && !['/reset', '/forgot', '/register'].includes(location.pathname))
        location.replace('/dashboard');
      else
        root.render(
          <Access pending={info.pending} link={link} passkeyAvailable={info.passkeyAvailable} />
        );
    }
  } catch (error) {
    if (error.status === 401) return location.replace('/login');
    root.render(
      <main className="offline">
        <Brand />
        <h1>Unable to connect</h1>
        <p>{error.message}</p>
        <button className="primary" onClick={() => location.reload()}>
          Try again
        </button>
      </main>
    );
  }
}
start();
