import { useEffect, useState } from 'react';
import {
  Fingerprint,
  Smartphone,
  KeyRound,
  ShieldCheck,
  Copy,
  Trash2,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { startRegistration, browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { api } from '../api';
import { Header } from '../components/Header';
import { Field, Password, Submit, Notice, useAction, Modal } from '../components/Common';

function Codes({ codes }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="card codes-screen">
      <span className="large-icon">
        <KeyRound />
      </span>
      <h1>Save your backup codes</h1>
      <p>
        Each code works once. Keep them in a secure offline location. You cannot view them again,
        and all sessions have been signed out.
      </p>
      <div className="codes-grid">
        {codes.map((code, i) => (
          <div key={code}>
            <span>{i + 1}.</span>
            <code>{code}</code>
          </div>
        ))}
      </div>
      <button
        className="secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(codes.join('\n'));
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        <Copy size={16} />
        {copied ? 'Copied' : 'Copy all codes'}
      </button>
      <a href="/login" className="primary">
        I saved my codes · sign in
      </a>
    </div>
  );
}
function FactorDialog({ mode, close, finish }) {
  const { busy, error, perform } = useAction();
  const [setup, setSetup] = useState(null);
  const [copied, setCopied] = useState(false);
  const title =
    mode.type === 'totp'
      ? 'Set up authenticator'
      : mode.type === 'passkey'
        ? 'Add a passkey'
        : mode.type === 'codes'
          ? 'Replace backup codes'
          : mode.type === 'remove-totp'
            ? 'Remove authenticator'
            : 'Remove passkey';
  const remove = mode.type.startsWith('remove');
  function submit(e) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    perform(async () => {
      const password = data.get('password');
      if (mode.type === 'totp') setSetup(await api('security/totp/start', { password }));
      else if (mode.type === 'passkey') {
        const start = await api('security/passkeys/start', { password, label: data.get('label') });
        const response = await startRegistration({ optionsJSON: start.options });
        finish(await api('security/passkeys/confirm', { setupToken: start.setupToken, response }));
      } else if (mode.type === 'codes')
        finish(await api('security/recovery-codes/rotate', { password }));
      else
        finish(
          await api(
            mode.type === 'remove-totp' ? 'security/totp/remove' : 'security/passkeys/remove',
            { password, ...(mode.id ? { id: mode.id } : {}) }
          )
        );
    });
  }
  return (
    <Modal title={title} onClose={close} locked={busy}>
      {setup ? (
        <div className="totp-setup">
          <p>
            Scan this QR code with your authenticator app. Or enter the setup key manually. Then
            enter the code shown in the app.
          </p>
          <img className="totp-qr" src={setup.qr} alt="Authenticator setup QR code" />
          <div className="manual-key">
            <span>Manual setup key</span>
            <code>{setup.secret}</code>
            <button
              type="button"
              className="secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(setup.secret);
                  setCopied(true);
                } catch {
                  setCopied(false);
                }
              }}
            >
              {copied ? 'Copied' : 'Copy key'}
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              perform(async () =>
                finish(
                  await api('security/totp/confirm', {
                    setupToken: setup.setupToken,
                    code: data.get('code'),
                  })
                )
              );
            }}
          >
            <Field
              label="Authenticator code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              pattern="[0-9]{6}"
            />
            <Notice>{error}</Notice>
            <Submit busy={busy}>Confirm authenticator</Submit>
          </form>
          <p className="small-note">
            Setup expires in five minutes. Never share the QR code or setup key.
          </p>
        </div>
      ) : (
        <form onSubmit={submit}>
          <p>
            {remove
              ? 'Removing this method will sign out all sessions. You must have another strong sign-in method available.'
              : mode.type === 'codes'
                ? 'New codes replace every unused backup code. Save the new codes offline.'
                : mode.type === 'passkey'
                  ? 'Use your device PIN, biometrics or security key to register a passkey.'
                  : 'A new authenticator replaces any previous authenticator after confirmation.'}
          </p>
          {mode.type === 'passkey' && (
            <Field
              label="Passkey name"
              name="label"
              placeholder="e.g. Personal laptop"
              maxLength={40}
            />
          )}
          <Password label="Current password" maxLength={72} />
          <Notice>{error}</Notice>
          <Submit busy={busy}>
            {remove ? 'Confirm removal' : mode.type === 'codes' ? 'Generate new codes' : 'Continue'}
          </Submit>
          <p className="small-note">
            Sensitive changes require a fresh verified sign-in (within five minutes) when a
            verification method is already enabled.
          </p>
        </form>
      )}
    </Modal>
  );
}
export function Security({ account }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [mode, setMode] = useState(null),
    [codes, setCodes] = useState(null);
  useEffect(() => {
    document.title = 'Sign-in security · Keyhaven';
    api('security')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);
  const finish = (r) => {
    setMode(null);
    if (r.codes) setCodes(r.codes);
    else location.replace('/login');
  };
  if (codes)
    return (
      <main id="main-content" tabIndex={-1} className="container dashboard">
        <Codes codes={codes} />
      </main>
    );
  const available = data?.passkeyAvailable && browserSupportsWebAuthn();
  return (
    <div className="home">
      <Header />
      <main id="main-content" tabIndex={-1} className="container dashboard security-page">
        <div className="page-title">
          <h1>Sign-in security</h1>
          <p>Manage stronger sign-in methods and account recovery.</p>
        </div>
        <Notice>{error}</Notice>
        {!data && !error && <p role="status">Loading security settings…</p>}
        {data && (
          <>
            <div className="security-hero">
              <div className="security-shield">
                <ShieldCheck size={34} />
              </div>
              <div>
                <h2>
                  {data.hasStrong
                    ? 'Advanced protection enabled'
                    : data.emailTwoFactor
                      ? 'Upgrade email verification'
                      : 'Set up a stronger sign-in'}
                </h2>
                <p>
                  {data.hasStrong
                    ? 'Your password alone and email OTP cannot bypass your authenticator or passkey.'
                    : 'Add a method that does not rely on your inbox for every sign-in.'}
                </p>
              </div>
            </div>
            {!data.emailVerified && (
              <Notice kind="info">
                Verify your email in <a href="/settings#email">Account settings</a> before enrolling
                a method.
              </Notice>
            )}
            <div className="security-grid">
              <section className="card factor-card">
                <div className="factor-head">
                  <span className="tile">
                    <Smartphone />
                  </span>
                  <span className={'tag' + (data.totpEnabled ? ' on' : '')}>
                    {data.totpEnabled ? 'Enabled' : 'Not set up'}
                  </span>
                </div>
                <h2>Authenticator app</h2>
                <p>
                  Use a rotating six-digit code from an authenticator app, even without internet on
                  your phone.
                </p>
                <div className="factor-actions">
                  <button
                    className="primary"
                    disabled={!data.emailVerified}
                    onClick={() => setMode({ type: 'totp' })}
                  >
                    {data.totpEnabled ? 'Replace authenticator' : 'Set up authenticator'}
                  </button>
                  {data.totpEnabled && (
                    <button
                      className="secondary"
                      disabled={!data.passkeys.length}
                      onClick={() => setMode({ type: 'remove-totp' })}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </section>
              <section className="card factor-card">
                <div className="factor-head">
                  <span className="tile">
                    <Fingerprint />
                  </span>
                  <span className={'tag' + (data.passkeys.length ? ' on' : '')}>
                    {data.passkeys.length} registered
                  </span>
                </div>
                <h2>Passkeys</h2>
                <p>
                  Sign in without a password using a verified device or security key. Passkeys are
                  bound to this site.
                </p>
                <button
                  className="primary"
                  disabled={!data.emailVerified || !available || data.passkeys.length >= 8}
                  onClick={() => setMode({ type: 'passkey' })}
                >
                  Add a passkey
                </button>
                {!available && (
                  <p className="small-note">
                    Use a WebAuthn-compatible browser on localhost or HTTPS. See README for local
                    setup.
                  </p>
                )}
              </section>
            </div>
            {data.passkeys.length > 0 && (
              <section className="card factor-list">
                <h2>Your passkeys</h2>
                {data.passkeys.map((p) => (
                  <div className="factor-row" key={p.id}>
                    <Fingerprint size={23} />
                    <div>
                      <strong>{p.label}</strong>
                      <p>
                        Added {new Date(p.createdAt).toLocaleDateString()} ·{' '}
                        {p.backedUp ? 'Synced / backed up' : 'No backup reported'}
                      </p>
                      {p.lastUsedAt && <p>Last used {new Date(p.lastUsedAt).toLocaleString()}</p>}
                    </div>
                    <button
                      className="secondary"
                      disabled={data.passkeys.length === 1 && !data.totpEnabled}
                      onClick={() => setMode({ type: 'remove-passkey', id: p.id })}
                    >
                      <Trash2 size={16} /> Remove
                    </button>
                  </div>
                ))}
              </section>
            )}
            <section className="card factor-list">
              <div className="factor-head">
                <span className="tile">
                  <KeyRound />
                </span>
                <span className={'tag' + (data.recoveryCodesRemaining ? ' on' : '')}>
                  {data.recoveryCodesRemaining} remaining
                </span>
              </div>
              <h2>One-time backup codes</h2>
              <p>
                Use a saved code after your password if your authenticator or passkey is
                unavailable. You can also use a code with an email reset link.
              </p>
              <button
                className="secondary"
                disabled={!data.hasStrong}
                onClick={() => setMode({ type: 'codes' })}
              >
                Generate new backup codes
              </button>
              {data.hasStrong && !data.recoveryCodesRemaining && (
                <Notice kind="info">
                  No backup codes remain. Generate new ones while you can access the account.
                </Notice>
              )}
            </section>
            <section className="card factor-list">
              <h2>Legacy email verification</h2>
              <p>
                {data.hasStrong
                  ? 'Email OTP is not accepted as a fallback while strong methods are enrolled. Email remains available for ownership and recovery links.'
                  : data.emailTwoFactor
                    ? 'Email sign-in verification remains enabled. Consider adding one of the stronger methods above.'
                    : 'Email sign-in verification is not enabled. Choose a stronger method above.'}
              </p>
              <a href="/dashboard" className="secondary">
                Back to account overview
              </a>
            </section>
            {data.hasStrong && (
              <div className="small-note">
                <AlertTriangle size={15} /> Keep at least one strong method. Add another before
                removing the last one.
              </div>
            )}
          </>
        )}
        {mode && <FactorDialog mode={mode} close={() => setMode(null)} finish={finish} />}
      </main>
    </div>
  );
}
