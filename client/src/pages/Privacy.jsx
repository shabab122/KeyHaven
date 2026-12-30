import { useEffect, useState } from 'react';
import { EyeOff, Download, Trash2, ShieldCheck } from 'lucide-react';
import { Header } from '../components/Header';
import { Brand, Field, Password, Notice, useAction, Submit } from '../components/Common';
import { api } from '../api';

const confirmation = 'DELETE MY ACCOUNT';

function Preferences({ account }) {
  const [maskEmail, setMaskEmail] = useState(account.privacy?.maskEmail === true);
  const [message, setMessage] = useState('');
  const { busy, error, perform } = useAction();
  return (
    <section className="card setting-card" id="preferences">
      <div className="setting-heading">
        <span className="tile">
          <EyeOff />
        </span>
        <div>
          <h2>Display privacy</h2>
          <p>Choose what appears on your dashboard.</p>
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          perform(async () => {
            setMessage('');
            const result = await api('privacy/preferences', { maskEmail });
            setMaskEmail(result.preferences.maskEmail);
            setMessage(result.message);
          });
        }}
      >
        <label className="privacy-checkbox">
          <input
            type="checkbox"
            checked={maskEmail}
            disabled={busy}
            onChange={(e) => {
              setMaskEmail(e.target.checked);
              setMessage('');
            }}
          />
          <span>Hide my email address on the dashboard</span>
        </label>
        <p className="small-note">
          Applies to the dashboard display only. Your address remains available in Settings, your
          data export and authorized account administration. This does not change security
          monitoring.
        </p>
        <Notice>{error}</Notice>
        <Notice kind="success">{message}</Notice>
        <Submit busy={busy} arrow={false}>
          Save preference
        </Submit>
      </form>
    </section>
  );
}

function ExportData() {
  const { busy, error, perform } = useAction();
  const [message, setMessage] = useState('');
  return (
    <section className="card setting-card" id="export">
      <div className="setting-heading">
        <span className="tile">
          <Download />
        </span>
        <div>
          <h2>Download your data</h2>
          <p>Export a readable JSON file of your account information.</p>
        </div>
      </div>
      <ul className="privacy-list">
        <li>Personal profile and privacy preference</li>
        <li>Sign-in and recovery configuration, without credential secrets</li>
        <li>Up to 500 active sessions and 5,000 recent security events</li>
      </ul>
      <p className="small-note">
        Expired records, passwords, hashes, tokens, passkey credential identifiers, and other
        accounts are excluded. Keep the downloaded file private.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const password = new FormData(form).get('password');
          form.reset();
          perform(async () => {
            setMessage('');
            const data = await api('privacy/export', { password });
            if (data.formatVersion !== 1) throw new Error('Unexpected export response.');
            const url = URL.createObjectURL(
              new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
            );
            const a = document.createElement('a');
            a.href = url;
            a.download = 'keyhaven-personal-data.json';
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setMessage('Data prepared for download. Store it securely.');
          });
        }}
      >
        <Password label="Current password" maxLength={72} />
        <Notice>{error}</Notice>
        <Notice kind="success">{message}</Notice>
        <Submit busy={busy} arrow={false}>
          Download JSON
        </Submit>
      </form>
    </section>
  );
}

function DeleteAccount({ account, onAccepted }) {
  const { busy, error, perform } = useAction();
  const [phrase, setPhrase] = useState('');
  const [opened, setOpened] = useState(false);
  return (
    <section className="card setting-card privacy-danger" id="delete">
      <div className="setting-heading">
        <span className="tile">
          <Trash2 />
        </span>
        <div>
          <h2>Delete account</h2>
          <p>Permanently remove your account and associated personal records.</p>
        </div>
      </div>
      <p>
        Deletion disables sign-in immediately, invalidates all sessions and queues removal of your
        profile, credentials, personal activity and account-bound links. Cleanup runs while the
        server is online. It cannot be undone through Keyhaven.
      </p>
      <p className="small-note">
        Redacted administrative history, temporary security-rate-limit records, prior downloads,
        delivered email and external backups may remain.
      </p>
      {account.role !== 'user' ? (
        <Notice kind="info">
          Staff accounts must have their role removed by an authorized administrator or local
          operator before self-deletion is available.
        </Notice>
      ) : !opened ? (
        <button className="secondary danger-text" onClick={() => setOpened(true)}>
          Request account deletion
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const password = new FormData(form).get('password');
            perform(async () => {
              await api('privacy/delete', { password, confirmation: phrase });
              form.reset();
              onAccepted();
            });
          }}
        >
          <Notice kind="info">
            Download your data first if you want to keep a copy. This is an irreversible request.
          </Notice>
          <Field
            label={'Type ' + confirmation}
            name="confirmation"
            autoComplete="off"
            spellCheck={false}
            maxLength={confirmation.length}
            value={phrase}
            onChange={(e) => setPhrase(e.target.value)}
          />
          <Password label="Current password" maxLength={72} />
          <Notice>{error}</Notice>
          <button
            type="submit"
            className="privacy-delete-button"
            disabled={busy || phrase !== confirmation}
            aria-busy={busy}
          >
            {busy ? 'Requesting deletion…' : 'Permanently delete my account'}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => {
              setOpened(false);
              setPhrase('');
            }}
          >
            Cancel
          </button>
        </form>
      )}
    </section>
  );
}

export function Privacy({ account }) {
  const [accepted, setAccepted] = useState(false);
  useEffect(() => {
    document.title = 'Privacy & data · Keyhaven';
  }, []);
  if (accepted)
    return (
      <main className="offline">
        <Brand />
        <h1>Account deletion requested</h1>
        <p>
          Sign-in is disabled. Permanent cleanup is scheduled to begin after about a minute while
          the server is running, with retries if cleanup fails.
        </p>
        <a className="primary" href="/login">
          Return to sign in
        </a>
      </main>
    );
  return (
    <div className="home">
      <Header />
      <main id="main-content" tabIndex={-1} className="container dashboard settings-page">
        <div className="page-title">
          <h1>Privacy &amp; data</h1>
          <p>
            Control your account display, access your personal information and manage your account
            lifecycle.
          </p>
        </div>
        <div className="settings-layout">
          <aside className="settings-nav" aria-label="Privacy sections">
            <a href="#preferences">
              <EyeOff size={18} /> Display privacy
            </a>
            <a href="#export">
              <Download size={18} /> Download data
            </a>
            <a href="#delete">
              <Trash2 size={18} /> Delete account
            </a>
            <div className="settings-tip">
              <ShieldCheck size={20} />
              <p>
                Export and deletion require your current password and a new sign-in within five
                minutes. Use your enrolled authenticator, passkey or email code if enabled;
                backup-code sessions are not accepted.
              </p>
            </div>
          </aside>
          <div className="setting-stack">
            <Preferences account={account} />
            <section className="card setting-card">
              <h2>Data retention</h2>
              <p>
                Security activity and administrative logs are retained for 90 days. Sessions and
                verification links expire according to their respective security policies. Security
                audits cannot be turned off through privacy preferences.
              </p>
              <a className="secondary" href="/activity">
                Review security activity
              </a>
            </section>
            <ExportData />
            <DeleteAccount account={account} onAccepted={() => setAccepted(true)} />
          </div>
        </div>
      </main>
    </div>
  );
}
