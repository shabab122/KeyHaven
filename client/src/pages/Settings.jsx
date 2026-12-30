import { useEffect, useState } from 'react';
import { UserRound, Mail, ShieldCheck, LockKeyhole, KeyRound } from 'lucide-react';
import { api } from '../api';
import { Header } from '../components/Header';
import { Field, Password, Submit, Notice, useAction } from '../components/Common';
import { NewPassword } from '../components/NewPassword';

function Profile({ account }) {
  const { busy, error, perform } = useAction();
  const [message, setMessage] = useState('');
  const [name, setName] = useState(account.name);
  return (
    <section className="card setting-card" id="profile">
      <div className="setting-heading">
        <span className="tile">
          <UserRound />
        </span>
        <div>
          <h2>Personal information</h2>
          <p>Update your display name.</p>
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          perform(async () => {
            setMessage('');
            const r = await api('account/profile', { name });
            setName(r.name);
            setMessage(r.message);
          });
        }}
      >
        <Field
          label="Full name"
          name="name"
          autoComplete="name"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Notice>{error}</Notice>
        <Notice kind="success">{message}</Notice>
        <Submit busy={busy} arrow={false}>
          Save profile
        </Submit>
      </form>
    </section>
  );
}

function EmailSettings({ account, link }) {
  const { busy, error, perform } = useAction();
  const [verified, setVerified] = useState(account.emailVerified);
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState('');
  return (
    <section className="card setting-card" id="email">
      <div className="setting-heading">
        <span className="tile">
          <Mail />
        </span>
        <div>
          <h2>Email address</h2>
          <p>Manage the address used for sign-in and recovery.</p>
        </div>
      </div>
      <div className="detail-row">
        <span>{account.email}</span>
        <span className={'tag' + (verified ? ' on' : '')}>
          {verified ? 'Verified' : 'Not verified'}
        </span>
      </div>
      {link && !confirmed && ['verify', 'change'].includes(link.purpose) && (
        <div className="action-panel">
          <p>Confirm the email address using the link you opened.</p>
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              perform(async () => {
                const r = await api('account/confirm-email', link);
                if (r.signIn) location.replace('/login');
                else {
                  setVerified(true);
                  setConfirmed(true);
                  setMessage(r.message);
                }
              })
            }
          >
            Confirm email link
          </button>
        </div>
      )}
      {!verified ? (
        <div className="action-panel">
          <p>Verify your existing email to unlock password recovery and email changes.</p>
          <button
            className="secondary"
            disabled={busy}
            onClick={() =>
              perform(async () => {
                const r = await api('account/verify-email', {});
                setMessage(r.message);
              })
            }
          >
            Send verification link
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget,
              data = new FormData(form);
            perform(async () => {
              setMessage('');
              const r = await api('account/change-email', {
                email: data.get('email'),
                password: data.get('password'),
              });
              form.reset();
              setMessage(r.message);
            });
          }}
        >
          <Field
            label="New email address"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
          />
          <Password label="Current password" maxLength={72} />
          <Submit busy={busy} arrow={false}>
            Send change confirmation
          </Submit>
        </form>
      )}
      <Notice>{error}</Notice>
      <Notice kind="success">{message}</Notice>
    </section>
  );
}
function PasswordSettings({ account }) {
  const { busy, error, perform } = useAction();
  const [valid, setValid] = useState(false);
  return (
    <section className="card setting-card" id="password">
      <div className="setting-heading">
        <span className="tile">
          <LockKeyhole />
        </span>
        <div>
          <h2>Change password</h2>
          <p>All active sessions will be signed out after the change.</p>
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          perform(async () => {
            if (data.get('newPassword') !== data.get('confirmPassword'))
              throw new Error('Passwords do not match.');
            await api('password/change', {
              password: data.get('password'),
              newPassword: data.get('newPassword'),
            });
            location.replace('/login');
          });
        }}
      >
        <Password label="Current password" maxLength={72} />
        <NewPassword name={account.name} email={account.email} onValidity={setValid} />
        <Notice>{error}</Notice>
        <Submit busy={busy} disabled={!valid} arrow={false}>
          Update password
        </Submit>
      </form>
    </section>
  );
}
function RecoverySettings({ account }) {
  const { busy, error, perform } = useAction();
  const [key, setKey] = useState('');
  const [copied, setCopied] = useState(false);
  return (
    <section className="card setting-card" id="recovery">
      <div className="setting-heading">
        <span className="tile">
          <KeyRound />
        </span>
        <div>
          <h2>Independent recovery key</h2>
          <p>Keep a backup outside your email account.</p>
        </div>
      </div>
      {key ? (
        <div className="key-panel" role="status">
          <strong>Save this key now — shown only once.</strong>
          <code>{key}</code>
          <p>
            Keep it offline in a secure location. Do not send it to anyone. All sessions have been
            signed out.
          </p>
          <button
            className="secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(key);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? 'Copied' : 'Copy key'}
          </button>
          <a className="primary" href="/login">
            I saved my key · sign in
          </a>
        </div>
      ) : !account.mfaEnabled ? (
        <div className="action-panel">
          <p>Enable a sign-in verification method to create an independent recovery key.</p>
          <a className="secondary" href="/security">
            Manage sign-in verification
          </a>
        </div>
      ) : (
        <>
          <span className={'tag ' + (account.recoveryKeyConfigured ? 'on' : '')}>
            {account.recoveryKeyConfigured ? 'Key configured' : 'No recovery key yet'}
          </span>
          <p className="small-note">
            An independent backup for password reset. Generating a new key replaces the previous
            one, signs out all sessions and requires a fresh sign-in with your enrolled method
            within five minutes.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget,
                data = new FormData(form);
              perform(async () => {
                const r = await api('account/recovery-key', { password: data.get('password') });
                form.reset();
                setKey(r.recoveryKey);
              });
            }}
          >
            <Password label="Current password" maxLength={72} />
            <Notice>{error}</Notice>
            <Submit busy={busy} arrow={false}>
              {account.recoveryKeyConfigured ? 'Replace recovery key' : 'Generate recovery key'}
            </Submit>
          </form>
        </>
      )}
    </section>
  );
}
export function Settings({ account, link }) {
  useEffect(() => {
    document.title = 'Account settings · Keyhaven';
  }, []);
  return (
    <div className="home">
      <Header />
      <main id="main-content" tabIndex={-1} className="container dashboard settings-page">
        <div className="page-title">
          <h1>Account settings</h1>
          <p>Manage your identity, sign-in credentials and account recovery.</p>
        </div>
        <div className="settings-layout">
          <aside className="settings-nav" aria-label="Settings sections">
            <a href="#profile">
              <UserRound size={18} /> Profile
            </a>
            <a href="#email">
              <Mail size={18} /> Email address
            </a>
            <a href="#password">
              <LockKeyhole size={18} /> Password
            </a>
            <a href="#recovery">
              <KeyRound size={18} /> Recovery key
            </a>
            <div className="settings-tip">
              <ShieldCheck size={20} />
              <p>
                Changes to sign-in credentials require your current password. If sign-in
                verification is on, sign in again first.
              </p>
            </div>
          </aside>
          <div className="setting-stack">
            <EmailSettings account={account} link={link} />
            <Profile account={account} />
            <PasswordSettings account={account} />
            <RecoverySettings account={account} />
          </div>
        </div>
      </main>
    </div>
  );
}
