import { useContext, useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  UserRound,
  ShieldCheck,
  Laptop,
  Activity,
  FlaskConical,
  LockKeyhole,
  Users,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { AccountContext } from '../account-context';
import { api } from '../api';
import { Brand, Guide, Notice, useAction } from './Common';

const accountLinks = [
  ['/dashboard', 'Overview', LayoutDashboard],
  ['/settings', 'Account settings', UserRound],
  ['/privacy', 'Privacy & data', LockKeyhole],
];
const securityLinks = [
  ['/security', 'Sign-in security', ShieldCheck],
  ['/sessions', 'Devices & sessions', Laptop],
  ['/activity', 'Security activity', Activity],
  ['/comparison', 'Hash comparison', FlaskConical],
];

export function Header() {
  const account = useContext(AccountContext);
  const { busy, error, perform } = useAction();
  const [open, setOpen] = useState(false);
  const toggle = useRef(null);

  // Do not poll the API to extend idle sessions. The server remains authoritative.
  useEffect(() => {
    const deadline = Date.parse(account?.expiresAt);
    if (!Number.isFinite(deadline)) return;
    const check = () => {
      if (Date.now() >= deadline) location.replace('/login');
    };
    const timer = setTimeout(check, Math.max(0, deadline - Date.now() + 100));
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [account?.expiresAt]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  function links(items) {
    return items.map(([href, label, Icon]) => (
      <a
        key={href}
        href={href}
        aria-current={location.pathname === href ? 'page' : undefined}
        onClick={() => setOpen(false)}
      >
        <Icon size={19} aria-hidden="true" />
        <span>{label}</span>
        {href === '/activity' && account?.unreadAlerts > 0 && (
          <span className="nav-count" aria-label={account.unreadAlerts + ' unread alerts'}>
            {account.unreadAlerts > 99 ? '99+' : account.unreadAlerts}
          </span>
        )}
      </a>
    ));
  }
  const initials = (account?.name || 'Account')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0] || '')
    .join('')
    .toUpperCase();

  return (
    <header className="topbar workspace-sidebar">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <div className="sidebar-inner">
        <div className="sidebar-top">
          <a className="brand-link" href="/dashboard" aria-label="Keyhaven overview">
            <Brand />
          </a>
          <button
            ref={toggle}
            className="mobile-menu"
            type="button"
            aria-expanded={open}
            aria-controls="workspace-navigation"
            aria-label={open ? 'Close navigation' : 'Open navigation'}
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={23} aria-hidden="true" /> : <Menu size={23} aria-hidden="true" />}
          </button>
        </div>
        <div id="workspace-navigation" className={'sidebar-body' + (open ? ' expanded' : '')}>
          <nav className="workspace-nav" aria-label="Account navigation">
            <div className="nav-group">
              <p className="nav-label">Account</p>
              {links(accountLinks)}
            </div>
            <div className="nav-group">
              <p className="nav-label">Security</p>
              {links(securityLinks)}
            </div>
            {account?.staffAccess && (
              <div className="nav-group">
                <p className="nav-label">Administration</p>
                {links([['/admin', 'Admin console', Users]])}
              </div>
            )}
          </nav>
          <div className="sidebar-bottom">
            <Guide />
            <div className="sidebar-profile">
              <span className="avatar" aria-hidden="true">
                {initials || 'K'}
              </span>
              <div>
                <strong>{account?.name || 'Your account'}</strong>
                <span>
                  {account?.role === 'admin'
                    ? 'Administrator'
                    : account?.role === 'auditor'
                      ? 'Auditor'
                      : 'Personal account'}
                </span>
              </div>
            </div>
            <button
              className="sidebar-logout"
              type="button"
              disabled={busy}
              onClick={() =>
                perform(async () => {
                  await api('logout', {});
                  location.replace('/login');
                })
              }
            >
              <LogOut size={18} aria-hidden="true" /> {busy ? 'Signing out…' : 'Sign out'}
            </button>
            <Notice>{error}</Notice>
          </div>
        </div>
      </div>
    </header>
  );
}
