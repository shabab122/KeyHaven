import { useEffect, useState } from 'react';
import {
  Users,
  ShieldCheck,
  ShieldAlert,
  ClipboardList,
  Search,
  RefreshCw,
  LockKeyhole,
  ArrowRight,
} from 'lucide-react';
import { api } from '../api';
import { Header } from '../components/Header';
import { Modal, Notice, Password, Submit, useAction } from '../components/Common';

const initialFilters = { q: '', role: 'all', status: 'all' };
const displayRole = { user: 'User', auditor: 'Auditor', admin: 'Administrator' };
const date = (value) => (value ? new Date(value).toLocaleString() : '—');
const short = (id) =>
  id === 'local-operator'
    ? 'Local operator'
    : id === 'deleted-account'
      ? 'Deleted account'
      : id?.slice(0, 10) + '…';
const titles = {
  'role.change': 'Change account role',
  'account.suspend': 'Suspend account',
  'account.restore': 'Restore account',
  'sessions.revoke': 'Invalidate account sessions',
};

export function Admin({ account }) {
  const canManage = account.role === 'admin' && account.staffAccess;
  const [section, setSection] = useState(canManage ? 'users' : 'activity');
  const [overview, setOverview] = useState(null);
  const [directory, setDirectory] = useState(null);
  const [history, setHistory] = useState(null);
  const [draft, setDraft] = useState(initialFilters);
  const [filters, setFilters] = useState(initialFilters);
  const [action, setAction] = useState(null);
  const [note, setNote] = useState('');
  const [warning, setWarning] = useState('');
  const { busy, error, setError, perform } = useAction();

  async function staffRead(path) {
    try {
      return await api(path);
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        setOverview(null);
        setDirectory(null);
        setHistory(null);
        location.replace(err.status === 401 ? '/login' : '/dashboard');
      }
      throw err;
    }
  }
  async function refreshOverview() {
    setOverview(await staffRead('admin/overview'));
  }
  async function loadUsers(selected = filters, cursor = null) {
    const params = new URLSearchParams(selected);
    if (cursor) params.set('after', cursor);
    const result = await staffRead('admin/users?' + params);
    setDirectory((prev) =>
      cursor ? { ...result, users: [...prev.users, ...result.users] } : result
    );
    setFilters(selected);
  }
  async function loadHistory(cursor = null) {
    const params = cursor ? '?before=' + encodeURIComponent(cursor) : '';
    const result = await staffRead('admin/activity' + params);
    setHistory((prev) =>
      cursor ? { ...result, events: [...prev.events, ...result.events] } : result
    );
  }
  function refresh(selected = section) {
    return perform(async () => {
      await refreshOverview();
      if (selected === 'users') await loadUsers();
      else await loadHistory();
      setSection(selected);
    });
  }
  useEffect(() => {
    document.title = 'Administration · Keyhaven';
    if (!account.staffAccess) return location.replace('/dashboard');
    refresh(section);
    const expires = Date.parse(account.expiresAt);
    const timeout = Number.isFinite(expires)
      ? setTimeout(() => location.replace('/login'), Math.max(0, expires - Date.now() + 500))
      : null;
    const visible = () => {
      if (document.visibilityState === 'visible') {
        staffRead('admin/overview')
          .then(setOverview)
          .catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', visible);
    return () => {
      if (timeout !== null) clearTimeout(timeout);
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);

  function open(target, type, role) {
    setError('');
    setAction({ target, type, role });
  }
  function close() {
    setError('');
    setAction(null);
  }
  function confirm(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const password = new FormData(form).get('password');
    form.reset();
    perform(async () => {
      const result = await api('admin/account', {
        id: action.target.id,
        version: action.target.version,
        action: action.type,
        password,
        ...(action.type === 'role.change' ? { role: action.role } : {}),
      });
      setAction(null);
      setNote(result.message);
      setWarning(
        result.logStored
          ? ''
          : 'The account change was committed, but the central administration log could not be written. Contact the local operator.'
      );
      await Promise.all([refreshOverview(), loadUsers()]);
    });
  }
  function search(event) {
    event.preventDefault();
    perform(() => loadUsers(draft));
  }
  return (
    <div className="home">
      <Header />
      <main className="container dashboard admin-page">
        <div className="page-title admin-title">
          <div>
            <h1>Administration</h1>
            <p>Manage account access and review administrative actions.</p>
          </div>
          <span className="admin-role-pill">
            <ShieldCheck size={17} /> {displayRole[account.role]}
          </span>
        </div>
        <section className="security-hero">
          <div className="security-shield">
            <LockKeyhole size={32} />
          </div>
          <div>
            <h2>{canManage ? 'Account access control' : 'Read-only oversight'}</h2>
            <p>
              {canManage
                ? 'Change user or auditor access, suspend accounts and invalidate sessions. Administrator accounts are protected from web-based changes.'
                : 'Review overall account counts and administrative actions. Your role cannot view the private user directory or make changes.'}
            </p>
          </div>
        </section>
        <div className="admin-metrics" aria-label="Account overview">
          <Metric icon={Users} text="Total accounts" value={overview?.total} />
          <Metric icon={ShieldCheck} text="Active accounts" value={overview?.active} />
          <Metric icon={ShieldAlert} text="Suspended accounts" value={overview?.suspended} />
          <Metric
            icon={LockKeyhole}
            text="Staff accounts"
            value={overview ? overview.administrators + overview.auditors : undefined}
          />
        </div>
        <Notice kind="success">{note}</Notice>
        <Notice kind="info">{warning}</Notice>
        <section className="card admin-content">
          <div className="section-row admin-toolbar">
            <div className="activity-filters" role="group" aria-label="Administration sections">
              {canManage && (
                <button
                  className="secondary"
                  aria-pressed={section === 'users'}
                  disabled={busy}
                  onClick={() => refresh('users')}
                >
                  <Users size={16} /> User directory
                </button>
              )}
              <button
                className="secondary"
                aria-pressed={section === 'activity'}
                disabled={busy}
                onClick={() => refresh('activity')}
              >
                <ClipboardList size={16} /> Administration log
              </button>
            </div>
            <button className="secondary" disabled={busy} onClick={() => refresh()}>
              <RefreshCw size={16} /> Refresh
            </button>
          </div>
          {!action && <Notice>{error}</Notice>}
          {section === 'users' && canManage ? (
            <>
              <form className="admin-filters" onSubmit={search}>
                <label>
                  <span>Email starts with</span>
                  <input
                    type="search"
                    value={draft.q}
                    maxLength={254}
                    onChange={(e) => setDraft({ ...draft, q: e.target.value })}
                    placeholder="Search email"
                  ></input>
                </label>
                <label>
                  <span>Role</span>
                  <select
                    value={draft.role}
                    onChange={(e) => setDraft({ ...draft, role: e.target.value })}
                  >
                    <option value="all">All roles</option>
                    <option value="user">User</option>
                    <option value="auditor">Auditor</option>
                    <option value="admin">Administrator</option>
                  </select>
                </label>
                <label>
                  <span>Status</span>
                  <select
                    value={draft.status}
                    onChange={(e) => setDraft({ ...draft, status: e.target.value })}
                  >
                    <option value="all">All statuses</option>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </label>
                <button className="primary" type="submit" disabled={busy}>
                  <Search size={17} /> Apply
                </button>
              </form>
              <div className="admin-help">
                <LockKeyhole size={15} />
                <p>
                  Changes require your current password and a strong sign-in within the last 5
                  minutes. All existing sessions and pending account links for the target are
                  invalidated.
                </p>
              </div>
              {!directory && !error && <p role="status">Loading accounts…</p>}
              {directory?.users.length === 0 && (
                <p className="activity-empty" role="status">
                  No accounts match your search.
                </p>
              )}
              {directory?.users.map((user) => (
                <article className="admin-user-row" key={user.id}>
                  <div className="admin-user-main">
                    <div className="admin-name">
                      <strong>{user.name}</strong>{' '}
                      <span className={'admin-badge ' + user.role}>{displayRole[user.role]}</span>
                      <span className={'admin-badge ' + user.status}>
                        {user.deletionPending
                          ? 'Deletion pending'
                          : user.status === 'active'
                            ? 'Active'
                            : 'Suspended'}
                      </span>
                    </div>
                    <p>{user.email}</p>
                    <p>
                      {user.verified ? 'Email verified' : 'Email unverified'} ·{' '}
                      {user.strongMfa ? 'Strong MFA' : 'No strong MFA'}
                    </p>
                    <p className="admin-reference">
                      Account reference: <code title={user.id}>{short(user.id)}</code>
                    </p>
                  </div>
                  <div className="admin-row-actions">
                    {user.manageable ? (
                      <>
                        <button
                          className={
                            user.status === 'active' ? 'secondary danger-text' : 'secondary'
                          }
                          disabled={busy}
                          onClick={() =>
                            open(
                              user,
                              user.status === 'active' ? 'account.suspend' : 'account.restore'
                            )
                          }
                        >
                          {user.status === 'active' ? 'Suspend' : 'Restore'}
                        </button>
                        <button
                          className="secondary"
                          disabled={
                            busy ||
                            (user.role === 'user' &&
                              (!user.verified || !user.strongMfa || user.status !== 'active'))
                          }
                          onClick={() =>
                            open(user, 'role.change', user.role === 'user' ? 'auditor' : 'user')
                          }
                        >
                          {user.role === 'user' ? 'Make auditor' : 'Make user'}
                        </button>
                        {user.status === 'active' && (
                          <button
                            className="secondary"
                            disabled={busy}
                            onClick={() => open(user, 'sessions.revoke')}
                          >
                            Invalidate sessions
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="admin-protected">
                        <LockKeyhole size={15} />{' '}
                        {user.deletionPending ? 'Deletion pending · protected' : 'Operator only'}
                      </span>
                    )}
                  </div>
                </article>
              ))}
              {directory?.next && (
                <button
                  disabled={busy}
                  className="secondary"
                  onClick={() => perform(() => loadUsers(filters, directory.next))}
                >
                  Load more accounts
                </button>
              )}
            </>
          ) : (
            <>
              <div className="admin-log-header">
                <h2>Administrative actions</h2>
                <p>
                  Central action history · {history?.retentionDays ?? 90}-day retention. No private
                  sign-in history or credentials.
                </p>
              </div>
              {!history && !error && <p role="status">Loading administration log…</p>}
              {history?.events.length === 0 && (
                <p role="status" className="activity-empty">
                  No administrative actions recorded.
                </p>
              )}
              {history?.events.map((item) => (
                <article key={item.id} className="admin-log-row">
                  <span className="audit-icon">
                    <ClipboardList size={19} />
                  </span>
                  <div className="admin-log-detail">
                    <strong>{item.label}</strong>
                    <p>
                      {displayRole[item.before.role]} · {item.before.status}{' '}
                      <ArrowRight size={13} /> {displayRole[item.after.role]} · {item.after.status}
                    </p>
                    <p>
                      Actor: <code title={item.actorId}>{short(item.actorId)}</code> · Target:{' '}
                      <code title={item.targetId}>{short(item.targetId)}</code>
                    </p>
                  </div>
                  <time dateTime={item.at}>{date(item.at)}</time>
                </article>
              ))}
              {history?.next && (
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => perform(() => loadHistory(history.next))}
                >
                  Load older actions
                </button>
              )}
            </>
          )}
        </section>
      </main>
      {action && (
        <Modal title={titles[action.type]} onClose={close} locked={busy}>
          <p>
            <strong>{action.target.email}</strong>
          </p>
          <p>
            {action.type === 'role.change'
              ? 'Change this account to ' + displayRole[action.role] + '.'
              : action.type === 'account.suspend'
                ? 'This prevents the account from signing in until an administrator restores it.'
                : action.type === 'account.restore'
                  ? 'The account can sign in again using its existing authentication methods.'
                  : 'All current sessions and pending sign-in or recovery challenges will become invalid.'}
          </p>
          <p className="admin-modal-note">
            The account will need to sign in again. The action will be recorded.
          </p>
          <form className="advanced-form" onSubmit={confirm}>
            <Password label="Your current password" disabled={busy} />
            <Notice>{error}</Notice>
            <div className="modal-actions">
              <button type="button" className="secondary" disabled={busy} onClick={close}>
                Cancel
              </button>
              <Submit busy={busy} arrow={false}>
                Confirm change
              </Submit>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
function Metric({ icon: Icon, text, value }) {
  return (
    <section className="card">
      <Icon size={20} />
      <p>{text}</p>
      <strong>{value ?? '—'}</strong>
    </section>
  );
}
