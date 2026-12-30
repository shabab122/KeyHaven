import { useEffect, useState } from 'react';
import { Laptop, Clock, LogOut } from 'lucide-react';
import { api } from '../api';
import { Header } from '../components/Header';
import { Notice, Modal, useAction } from '../components/Common';
const date = (value) => new Date(value).toLocaleString();
const names = {
  password: 'Password',
  'email-otp': 'Email code',
  totp: 'Authenticator',
  passkey: 'Passkey',
  'recovery-code': 'Backup code',
};

export function Sessions() {
  const [data, setData] = useState(null),
    [target, setTarget] = useState(null),
    [note, setNote] = useState('');
  const { busy, error, perform } = useAction();
  async function refresh() {
    setData(await api('sessions'));
  }
  useEffect(() => {
    document.title = 'Devices & sessions · Keyhaven';
    perform(refresh);
  }, []);
  function confirm() {
    perform(async () => {
      const result = await api(
        target === 'others' ? 'sessions/revoke-others' : 'sessions/revoke',
        target === 'others' ? {} : { id: target.id }
      );
      if (result.current) return location.replace('/login');
      setTarget(null);
      setNote(result.message);
      await refresh();
    });
  }
  return (
    <div className="home">
      <Header />
      <main id="main-content" tabIndex={-1} className="container dashboard sessions-page">
        <div className="page-title">
          <h1>Devices & sessions</h1>
          <p>Review active sign-ins and end sessions you no longer recognize.</p>
        </div>
        <div className="security-hero">
          <div className="security-shield">
            <Laptop size={32} />
          </div>
          <div>
            <h2>
              {data ? data.sessions.length : '—'} active{' '}
              {data?.sessions.length === 1 ? 'session' : 'sessions'}
            </h2>
            <p>
              Browser-reported devices. A session expires after 15 minutes of inactivity or 30
              minutes in total.
            </p>
          </div>
        </div>
        <Notice kind="success">{note}</Notice>
        <Notice>{!target && error}</Notice>
        {data && (
          <section className="card factor-list">
            <div className="section-row">
              <h2>Signed-in devices</h2>
              <button className="secondary" disabled={busy} onClick={() => perform(refresh)}>
                Refresh
              </button>
            </div>
            {data.sessions.map((s) => (
              <div key={s.id} className="session-row">
                <span className="tile">
                  <Laptop size={22} />
                </span>
                <div className="session-info">
                  <strong>{s.device}</strong>
                  {s.current && <span className="tag on">This session</span>}
                  <p>
                    {names[s.method] ?? s.method} · Signed in {date(s.createdAt)}
                  </p>
                  <p>
                    <Clock size={13} /> Last active {date(s.lastSeenAt)}
                  </p>
                </div>
                <button className="secondary" disabled={busy} onClick={() => setTarget(s)}>
                  <LogOut size={16} /> Sign out
                </button>
              </div>
            ))}
            <button
              className="secondary"
              disabled={busy || !data.sessions.some((s) => !s.current)}
              onClick={() => setTarget('others')}
            >
              Sign out all other sessions
            </button>
          </section>
        )}
        {!data && !error && <p role="status">Loading sessions…</p>}
        {target && (
          <Modal
            title={target === 'others' ? 'Sign out other sessions?' : 'Sign out this session?'}
            onClose={() => setTarget(null)}
            locked={busy}
          >
            <p>
              This immediately revokes the selected session{target === 'others' ? 's' : ''}.{' '}
              {target === 'others'
                ? 'Your current session will stay active.'
                : 'The browser must sign in again.'}
            </p>
            <Notice>{error}</Notice>
            <div className="modal-actions">
              <button className="secondary" disabled={busy} onClick={() => setTarget(null)}>
                Cancel
              </button>
              <button className="primary" disabled={busy} onClick={confirm}>
                Confirm sign out
              </button>
            </div>
          </Modal>
        )}
      </main>
    </div>
  );
}
