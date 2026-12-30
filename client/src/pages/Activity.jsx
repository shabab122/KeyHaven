import { useEffect, useState } from 'react';
import {
  Activity as ActivityIcon,
  AlertTriangle,
  Bell,
  Check,
  Clock,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { api } from '../api';
import { Header } from '../components/Header';
import { Notice, useAction } from '../components/Common';

const filters = [
  ['all', 'All events'],
  ['alerts', 'Alerts'],
  ['signins', 'Sign-ins'],
  ['changes', 'Account changes'],
];
const method = {
  password: 'Password',
  'email-otp': 'Email code',
  totp: 'Authenticator',
  passkey: 'Passkey',
  'recovery-code': 'Backup code',
};

export function Activity() {
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('all');
  const { busy, error, perform } = useAction();
  async function load(selected = filter, cursor = null) {
    try {
      const query = new URLSearchParams({ filter: selected });
      if (cursor) query.set('before', cursor);
      const result = await api('activity?' + query);
      setData((previous) =>
        cursor ? { ...result, events: [...previous.events, ...result.events] } : result
      );
      setFilter(selected);
    } catch (err) {
      if (err.status === 401) return location.replace('/login');
      throw err;
    }
  }
  useEffect(() => {
    document.title = 'Security activity · Keyhaven';
    perform(() => load('all'));
  }, []);
  function acknowledge(id) {
    perform(async () => {
      await api(id ? 'activity/read' : 'activity/read-all', id ? { id } : {});
      await load();
    });
  }
  return (
    <div className="home">
      <Header />
      <main className="container dashboard activity-page">
        <div className="page-title">
          <h1>Security activity</h1>
          <p>Monitor sign-ins, review security alerts and see changes to your account.</p>
        </div>
        <section className="security-hero">
          <div className="security-shield">
            <ShieldCheck size={32} />
          </div>
          <div>
            <h2>Know what happens to your account</h2>
            <p>
              Review unfamiliar activity and sign out unwanted devices. An alert is a signal to
              investigate, not proof of compromise.
            </p>
          </div>
        </section>
        <div className="activity-metrics" aria-label="Activity overview">
          <section className="card">
            <Bell size={20} />
            <p>Unread alerts</p>
            <strong>{data?.unread ?? '—'}</strong>
          </section>
          <section className="card">
            <ShieldCheck size={20} />
            <p>Successful sign-ins · 24h</p>
            <strong>{data?.signins24h ?? '—'}</strong>
          </section>
          <section className="card">
            <AlertTriangle size={20} />
            <p>Failed attempts · 24h</p>
            <strong>{data?.failed24h ?? '—'}</strong>
          </section>
        </div>
        <section className="card factor-list">
          <div className="section-row activity-toolbar">
            <div>
              <h2>Activity history</h2>
              <p>
                Events recorded after the V2.3 upgrade · {data?.retentionDays ?? 90}-day retention
              </p>
            </div>
            <div className="factor-actions">
              <button className="secondary" disabled={busy} onClick={() => perform(() => load())}>
                <RefreshCw size={16} /> Refresh
              </button>
              <button
                className="secondary"
                disabled={busy || !data?.unread}
                onClick={() => acknowledge(null)}
              >
                <Check size={16} /> Mark all read
              </button>
            </div>
          </div>
          <div className="activity-filters" role="group" aria-label="Filter activity">
            {filters.map(([value, label]) => (
              <button
                key={value}
                className="secondary"
                aria-pressed={value === filter}
                disabled={busy}
                onClick={() => perform(() => load(value))}
              >
                {label}
              </button>
            ))}
          </div>
          <Notice>{error}</Notice>
          {!data && !error && <p role="status">Loading activity…</p>}
          {data?.events.length === 0 && (
            <p role="status" className="activity-empty">
              No events match this filter yet.
            </p>
          )}
          {data?.events.map((event) => (
            <article key={event.id} className={'audit-row ' + event.severity}>
              <span className="audit-icon">
                {event.severity === 'info' ? (
                  <ActivityIcon size={19} />
                ) : (
                  <AlertTriangle size={19} />
                )}
              </span>
              <div className="audit-detail">
                <div className="audit-label">
                  <strong>{event.label}</strong>
                  <span className={'audit-tag ' + event.severity}>
                    {event.severity === 'info'
                      ? 'Info'
                      : event.severity === 'high'
                        ? 'High'
                        : 'Review'}
                  </span>
                  {event.unread && <span className="audit-unread">Unread</span>}
                </div>
                <p>
                  {event.device}
                  {event.method ? ' · ' + (method[event.method] ?? event.method) : ''}
                </p>
                <p>
                  <Clock size={13} />{' '}
                  <time dateTime={event.at}>{new Date(event.at).toLocaleString()}</time>
                </p>
              </div>
              {event.unread && (
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => acknowledge(event.id)}
                  aria-label={'Mark alert as read: ' + event.label}
                >
                  Mark read
                </button>
              )}
            </article>
          ))}
          {data?.next && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() => perform(() => load(filter, data.next))}
            >
              Load older events
            </button>
          )}
        </section>
        <section className="card factor-list">
          <h2>Don't recognize an event?</h2>
          <p>
            Browser and OS names are approximate, not unique device identities. If an event seems
            suspicious, review devices, change your password and check your sign-in methods.
          </p>
          <div className="factor-actions">
            <a className="secondary" href="/sessions">
              Review devices
            </a>
            <a className="secondary" href="/settings">
              Account settings
            </a>
            <a className="secondary" href="/security">
              Sign-in protection
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}
