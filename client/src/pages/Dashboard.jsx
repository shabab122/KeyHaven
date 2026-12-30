import { useState, useEffect, useCallback } from 'react';
import { Mail, Laptop, ShieldCheck, CalendarDays, KeyRound, UserRound, Bell } from 'lucide-react';
import { api } from '../api';
import { Header } from '../components/Header';
import { AccountContext } from '../account-context';
import { EnableEmail } from './EnableEmail';

const date = (value) => new Date(value).toLocaleString();
export function Dashboard({ initial }) {
  const [account, setAccount] = useState(initial);
  const [manage, setManage] = useState(false);
  const refresh = useCallback(async () => {
    try {
      setAccount(await api('me'));
    } catch (error) {
      if (error.status === 401) return location.replace('/login');
      throw error;
    }
  }, []);
  useEffect(() => {
    document.title = 'Account security · Keyhaven';
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh().catch(() => location.reload());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [account.expiresAt, refresh]);
  return (
    <div className="home">
      <AccountContext.Provider value={account}>
        <Header />
      </AccountContext.Provider>
      <main id="main-content" tabIndex={-1} className="container dashboard">
        <section className="banner">
          <div>
            <div className="eyebrow">Your account</div>
            <h1>{account.name}</h1>
            <p className="banner-description">
              Manage your identity, protection and active devices.
            </p>
            <div className="contact">
              <span>
                <Mail size={15} />
                {account.privacy?.maskEmail ? 'Email hidden' : account.email}
              </span>
              <span>
                <CalendarDays size={15} />
                Joined {date(account.createdAt)}
              </span>
            </div>
          </div>
        </section>
        <section className="account-summary" aria-label="Account overview">
          <div className="summary-item">
            <span className="tile">
              <Mail size={19} />
            </span>
            <div>
              <p>Email ownership</p>
              <strong>{account.emailVerified ? 'Verified' : 'Verification needed'}</strong>
            </div>
          </div>
          <div className="summary-item">
            <span className="tile">
              <ShieldCheck size={19} />
            </span>
            <div>
              <p>Sign-in protection</p>
              <strong>
                {account.strongMfa
                  ? 'Strong methods enabled'
                  : account.twoFactor
                    ? 'Email code'
                    : 'Password only'}
              </strong>
            </div>
          </div>
          <div className="summary-item">
            <span className="tile">
              <KeyRound size={19} />
            </span>
            <div>
              <p>Recovery backup</p>
              <strong>
                {account.recoveryCodesRemaining
                  ? account.recoveryCodesRemaining + ' backup codes'
                  : account.recoveryKeyConfigured
                    ? 'Key configured'
                    : 'Not configured'}
              </strong>
            </div>
          </div>
          <a className="secondary summary-action" href="/settings">
            <UserRound size={17} /> Account settings
          </a>
        </section>
        {account.mfaEnabled &&
          !account.recoveryKeyConfigured &&
          !account.recoveryCodesRemaining && <NoticeRecovery />}
        {account.unreadAlerts > 0 && (
          <section className="recovery-banner activity-alert-banner">
            <Bell size={20} />
            <div>
              <strong>
                {account.unreadAlerts} unread security{' '}
                {account.unreadAlerts === 1 ? 'alert' : 'alerts'}
              </strong>
              <p>Review unfamiliar sign-ins and security changes.</p>
            </div>
            <a className="secondary" href="/activity">
              Review alerts
            </a>
          </section>
        )}
        {['admin', 'auditor'].includes(account.role) && (
          <section className="recovery-banner">
            <ShieldCheck size={20} />
            <div>
              <strong>{account.role === 'admin' ? 'Administrator' : 'Auditor'} account</strong>
              <p>
                {account.staffAccess
                  ? 'Open the administration console.'
                  : 'Sign in with an authenticator or passkey to enter the administration console. Backup-code sessions cannot access staff features.'}
              </p>
            </div>
            {account.staffAccess && (
              <a className="secondary" href="/admin">
                Open administration
              </a>
            )}
          </section>
        )}
        <div className="dashboard-title">
          <h2>Account security</h2>
          <span className="status">Signed in</span>
        </div>
        <div className="panels">
          <section className="card security-card">
            <div className="card-heading">
              <Mail size={22} />
              <h3>Sign-in methods</h3>
              <span className={'tag' + (account.mfaEnabled ? ' on' : '')}>
                {account.strongMfa ? 'Advanced' : account.twoFactor ? 'Email' : 'Basic'}
              </span>
            </div>
            <p>
              {account.strongMfa
                ? 'Your account uses an authenticator or passkey. Email code fallback is disabled.'
                : account.twoFactor
                  ? 'Legacy email verification is on. Upgrade to an authenticator or passkey.'
                  : 'Protect your account with authenticator codes and passkeys.'}
            </p>
            <a className="secondary" href="/security">
              Manage sign-in methods
            </a>
            {!account.mfaEnabled && (
              <button className="primary" onClick={() => setManage(true)}>
                Set up legacy email verification
              </button>
            )}
          </section>
          <section className="card">
            <div className="card-heading">
              <Laptop size={22} />
              <h3>Current sign-in</h3>
            </div>
            <dl>
              <div>
                <dt>Authentication</dt>
                <dd>Server session</dd>
              </div>
              <div>
                <dt>Verified with</dt>
                <dd>
                  {{
                    'email-otp': 'Password + email code',
                    totp: 'Password + authenticator',
                    passkey: 'Verified passkey',
                    'recovery-code': 'Password + backup code',
                  }[account.method] ?? 'Password'}
                </dd>
              </div>
              <div>
                <dt>Password algorithm</dt>
                <dd>{account.algorithm}</dd>
              </div>
              <div>
                <dt>Expires</dt>
                <dd>{date(account.expiresAt)}</dd>
              </div>
            </dl>
            <a className="secondary dashboard-device-link" href="/sessions">
              Manage devices
            </a>
          </section>
        </div>
        <section className="card comparison-intro">
          <h3>Compare password hashing</h3>
          <p>Measure bcrypt, Argon2id and scrypt with a public sample password on this server.</p>
          <a className="secondary" href="/comparison">
            Open comparison
          </a>
        </section>
        <section className="card activity">
          <div className="card-heading">
            <ShieldCheck size={20} />
            <h3>Recent activity</h3>
          </div>
          {(!account.events || account.events.length === 0) && (
            <p className="empty-copy">No recent activity yet.</p>
          )}
          <ul>
            {(account.events ?? []).map((item, i) => (
              <li key={item.at + i}>
                <span>{item.label}</span>
                <time dateTime={item.at}>{date(item.at)}</time>
              </li>
            ))}
          </ul>
          <a className="secondary dashboard-device-link" href="/activity">
            View activity &amp; alerts
          </a>
        </section>
      </main>
      {manage && (
        <EnableEmail email={account.email} refresh={refresh} close={() => setManage(false)} />
      )}
    </div>
  );
}

function NoticeRecovery() {
  return (
    <div className="recovery-banner">
      <KeyRound size={20} />
      <div>
        <strong>Set up your recovery key</strong>
        <p>
          Save an independent recovery key or backup codes so you can recover your account without
          bypassing verification.
        </p>
      </div>
      <a className="secondary" href="/settings#recovery">
        Set up key
      </a>
    </div>
  );
}
