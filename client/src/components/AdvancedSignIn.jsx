import { useState } from 'react';
import { Fingerprint, Smartphone, KeyRound, ArrowLeft } from 'lucide-react';
import { startAuthentication, browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { api } from '../api';
import { Field, Notice, Submit, useAction } from './Common';

export async function passkeySignIn() {
  const { options } = await api('passkey/login/start', {});
  const response = await startAuthentication({ optionsJSON: options });
  await api('passkey/login/verify', { response });
  location.replace('/dashboard');
}
export function PasskeySignInButton({ available, busy, perform }) {
  if (!available || !browserSupportsWebAuthn()) return null;
  return (
    <button
      type="button"
      className="passkey-button"
      disabled={busy}
      onClick={() => perform(passkeySignIn)}
    >
      <Fingerprint size={21} /> Sign in with a passkey
    </button>
  );
}
const modes = {
  totp: { name: 'Authenticator code', icon: Smartphone },
  passkey: { name: 'Passkey', icon: Fingerprint },
  recovery: { name: 'Backup code', icon: KeyRound },
};
export function AdvancedSignIn({ methods, available, onCancel }) {
  const selectable = methods.filter(
    (m) => m !== 'passkey' || (available && browserSupportsWebAuthn())
  );
  const [mode, setMode] = useState(selectable[0] ?? null);
  const { busy, error, perform, setError } = useAction();
  function submit(e) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    perform(async () => {
      await api('mfa/' + mode, { code: data.get('code').trim() });
      location.replace('/dashboard');
    });
  }
  return (
    <>
      <span className="large-icon">
        <Fingerprint />
      </span>
      <h1>Verify your sign-in</h1>
      <p className="subtitle">
        Your password has been verified. Complete one of your enrolled sign-in methods to continue.
      </p>
      <div className="factor-tabs" role="group" aria-label="Verification method">
        {selectable.map((m) => {
          const Icon = modes[m].icon;
          return (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              disabled={busy}
              className={mode === m ? 'selected' : ''}
              onClick={() => {
                setMode(m);
                setError('');
              }}
            >
              <Icon size={19} />
              {modes[m].name}
            </button>
          );
        })}
      </div>
      {!mode ? (
        <Notice kind="info">
          No supported method on this browser. Use a compatible browser or your saved backup codes.
        </Notice>
      ) : mode === 'passkey' ? (
        <div className="advanced-form">
          <p>Confirm your identity with your device or security key.</p>
          <Notice>{error}</Notice>
          <PasskeySignInButton available={available} busy={busy} perform={perform} />
        </div>
      ) : (
        <form className="advanced-form" onSubmit={submit} key={mode}>
          {mode === 'totp' ? (
            <Field
              label="Authenticator code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              placeholder="6-digit code"
            />
          ) : (
            <>
              <Field
                label="One-time backup code"
                name="code"
                autoComplete="off"
                spellCheck={false}
                maxLength={22}
                minLength={22}
              />
              <p className="small-note">Each backup code can be used only once.</p>
            </>
          )}
          <Notice>{error}</Notice>
          <Submit busy={busy}>Verify and sign in</Submit>
        </form>
      )}
      <button className="back-link link" disabled={busy} onClick={() => perform(onCancel)}>
        <ArrowLeft size={16} /> Start over
      </button>
    </>
  );
}
