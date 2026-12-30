import { useState, useEffect, useCallback } from 'react';
import { Mail, Laptop, ShieldCheck, CalendarDays, KeyRound, UserRound } from 'lucide-react';
import { api } from '../api';
import { Guide } from '../components/Common';
import { Header } from '../components/Header';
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
    const timeout = setTimeout(
      () => location.replace('/login'),
      Math.max(0, Date.parse(account.expiresAt) - Date.now() + 500)
    );
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh().catch(() => location.reload());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [account.expiresAt, refresh]);
  return (
    <div className="home">
      <Header />
      <main className="container dashboard">
        <section className="banner">
          <div>
            <div className="eyebrow">Your account</div>
            <h1>{account.name}</h1>
            <div className="contact">
              <span>
                <Mail size={15} />
                {account.email}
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
              <p>Email sign-in code</p>
              <strong>{account.twoFactor ? 'Enabled' : 'Not enabled'}</strong>
            </div>
          </div>
          <div className="summary-item">
            <span className="tile">
              <KeyRound size={19} />
            </span>
            <div>
              <p>Recovery key</p>
              <strong>{account.recoveryKeyConfigured ? 'Configured' : 'Not configured'}</strong>
            </div>
          </div>
          <a className="secondary summary-action" href="/settings">
            <UserRound size={17} /> Account settings
          </a>
        </section>
        {account.twoFactor && !account.recoveryKeyConfigured && <NoticeRecovery />}
        <div className="dashboard-title">
          <h2>Account security</h2>
          <span className="status">Signed in</span>
        </div>
        <div className="panels">
          <section className="card security-card">
            <div className="card-heading">
              <Mail size={22} />
              <h3>Email sign-in verification</h3>
              <span className={'tag' + (account.twoFactor ? ' on' : '')}>
                {account.twoFactor ? 'On' : 'Off'}
              </span>
            </div>
            <p>
              {account.twoFactor
                ? 'Your password and a fresh email code are required at sign-in.'
                : 'Add an email code after your password. Confirm your inbox to turn it on.'}
            </p>
            {!account.twoFactor && (
              <button className="primary" onClick={() => setManage(true)}>
                Set up email sign-in verification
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
                <dd>{account.method === 'email-otp' ? 'Password + email code' : 'Password'}</dd>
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
          <ul>
            {account.events.map((item, i) => (
              <li key={item.at + i}>
                <span>{item.label}</span>
                <time dateTime={item.at}>{date(item.at)}</time>
              </li>
            ))}
          </ul>
        </section>
        <div className="small-guide">
          <Guide />
        </div>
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
          Save an independent key offline so you can reset your password without bypassing email
          sign-in verification.
        </p>
      </div>
      <a className="secondary" href="/settings#recovery">
        Set up key
      </a>
    </div>
  );
}
