import { createRoot } from 'react-dom/client';
import '@fontsource-variable/dm-sans';
import './style.css';
import { Access } from './pages/Access';
import { Dashboard } from './pages/Dashboard';
import { Brand } from './components/Common';
import { api } from './api';

const root = createRoot(document.getElementById('root'));
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});

async function start() {
  try {
    if (location.pathname === '/dashboard') {
      const account = await api('me');
      root.render(<Dashboard initial={account} />);
    } else {
      const info = await api('config');
      if (info.signedIn) location.replace('/dashboard');
      else root.render(<Access />);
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
