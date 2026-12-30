import { useState, useEffect, useCallback } from 'react';
import {
  LogOut,
  Clock3,
  ShieldCheck,
  History,
  Check,
  Mail,
  Laptop,
  CalendarDays,
} from 'lucide-react';
import { api } from '../api';
import { Brand, Notice, useAction } from '../components/Common';

const time = (value) =>
  new Date(value).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const date = (value) =>
  new Date(value).toLocaleDateString('en-GB', { month: 'short', day: 'numeric' });
export function Dashboard({ initial }) {
  const [account, setAccount] = useState(initial);
  const { busy, error, perform } = useAction();
  const refresh = useCallback(async () => {
    try {
      setAccount(await api('me'));
    } catch (error) {
      if (error.status === 401) return window.location.replace('/login');
      throw error;
    }
  }, []);
  useEffect(() => {
    document.title = 'Account security · Keyhaven';
    const timeout = setTimeout(
      () => location.replace('/login'),
      Math.max(0, Date.parse(account.expiresAt) - Date.now() + 500)
    );
    function onVisible() {
      if (document.visibilityState === 'visible') refresh().catch(() => location.reload());
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [account.expiresAt, refresh]);
  function signOut() {
    perform(async () => {
      await api('logout', {});
      location.replace('/login');
    });
  }
  const { name, email, events, createdAt } = account;
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0])
    .join('')
    .toUpperCase();
  return (
    <div className="home">
      <header className="topbar">
        <div className="container">
          <Brand />
          <div className="header-actions">
            <button className="secondary" onClick={signOut} disabled={busy}>
              <LogOut size={16} />
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="container dashboard">
        <Notice>{error}</Notice>
        <section className="banner">
          <div className="avatar">{initials}</div>
          <div>
            <div className="eyebrow">Your account</div>
            <h1>{name}</h1>
            <div className="contact">
              <span>
                <Mail size={15} />
                {email}
              </span>
              <span>
                <CalendarDays size={15} />
                Joined {date(createdAt)} {new Date(createdAt).getFullYear()}
              </span>
            </div>
          </div>
        </section>
        <div className="dashboard-title">
          <h2>Account security</h2>
          <span className="status">
            <Check size={15} />
            Signed in
          </span>
        </div>
        <div className="panels">
          <section className="card">
            <div className="card-heading">
              <span className="tile">
                <Laptop size={22} />
              </span>
              <h3>Current sign-in</h3>
            </div>
            <dl>
              <div>
                <dt>Authentication</dt>
                <dd>Server session</dd>
              </div>
              <div>
                <dt>Verified with</dt>
                <dd>Password</dd>
              </div>
              <div>
                <dt>Expires at</dt>
                <dd>
                  <Clock3 size={15} />
                  {time(account.expiresAt)} · {date(account.expiresAt)}
                </dd>
              </div>
            </dl>
          </section>
        </div>
        <section className="card activity">
          <div className="card-heading">
            <History size={20} />
            <h3>Recent activity</h3>
          </div>
          <ul>
            {events.map((event, i) => (
              <li key={event.at + i}>
                <ShieldCheck size={17} />
                <span>{event.label}</span>
                <time dateTime={event.at}>
                  {date(event.at)} · {time(event.at)}
                </time>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
