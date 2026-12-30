import { useEffect, useState } from 'react';
import { Mail, UserRound, ShieldCheck, KeyRound, ArrowLeft, LockKeyhole } from 'lucide-react';
import { Brand, Guide, Notice, Field, Password, Submit, useAction } from '../components/Common';
import { api } from '../api';
import { NewPassword } from '../components/NewPassword';
import { AdvancedSignIn, PasskeySignInButton } from '../components/AdvancedSignIn';
import { EmailCode } from '../components/EmailCode';

function SignIn({ pending, passkeyAvailable }) {
  const [step, setStep] = useState(
    pending?.kind === 'advanced' ? 'advanced' : pending ? 'verify' : 'login'
  );
  const [methods, setMethods] = useState(pending?.methods ?? []);
  const [resendAfter, setResendAfter] = useState(pending?.resendAfter ?? 60);
  const { busy, error, perform } = useAction();
  function submit(e) {
    e.preventDefault();
    const form = e.currentTarget,
      data = new FormData(form);
    perform(async () => {
      const response = await api('login', {
        email: data.get('email'),
        password: data.get('password'),
      });
      form.reset();
      if (response.next === 'verify') {
        setResendAfter(response.resendAfter);
        setStep('verify');
      } else if (response.next === 'advanced') {
        setMethods(response.methods);
        setStep('advanced');
      } else location.replace('/dashboard');
    });
  }
  if (step === 'advanced')
    return (
      <AdvancedSignIn
        methods={methods}
        available={passkeyAvailable}
        onCancel={async () => {
          await api('logout', {});
          setStep('login');
        }}
      />
    );
  if (step === 'verify')
    return (
      <EmailCode
        purpose="login"
        resendAfter={resendAfter}
        onVerified={() => location.replace('/dashboard')}
        onCancel={async () => {
          await api('logout', {});
          setStep('login');
        }}
      />
    );
  return (
    <>
      <h1>Welcome back</h1>
      <p className="subtitle">Sign in to manage your Keyhaven account.</p>
      <form onSubmit={submit}>
        <Field
          label="Email address"
          name="email"
          icon={Mail}
          type="email"
          autoComplete="username"
          placeholder="you@example.com"
          maxLength={254}
        />
        <Password maxLength={72} />
        <div className="form-link">
          <a href="/forgot">Forgot password?</a>
        </div>
        <Notice>{error}</Notice>
        <Submit busy={busy}>Sign in</Submit>
      </form>
      {passkeyAvailable && (
        <div className="passkey-separator">
          <span>or</span>
          <PasskeySignInButton available={passkeyAvailable} busy={busy} perform={perform} />
        </div>
      )}
      <p className="switch">
        New to Keyhaven? <a href="/register">Create an account</a>
      </p>
    </>
  );
}

function RequestLink({ purpose }) {
  const register = purpose === 'register';
  const [sent, setSent] = useState(false);
  const [email, setEmail] = useState('');
  const { busy, error, perform } = useAction();
  function submit(e) {
    e.preventDefault();
    perform(async () => {
      await api(register ? 'register' : 'password/forgot', { email });
      setSent(true);
    });
  }
  return (
    <>
      <span className="large-icon">{register ? <Mail /> : <KeyRound />}</span>
      <h1>
        {sent ? 'Check your inbox' : register ? 'Create your account' : 'Reset your password'}
      </h1>
      <p className="subtitle">
        {sent
          ? 'If this address is eligible, a secure link will arrive shortly. Open the link within 15 minutes. Check your spam folder too.'
          : register
            ? 'First, verify that you own your email address. Then choose your name and password.'
            : 'Enter your verified email address to request a secure reset link.'}
      </p>
      {sent ? (
        <div className="link-confirmation">
          <strong>{email}</strong>
          <p>
            Didn’t receive it? Wait at least one minute before requesting another link. If you
            already have an account, sign in instead.
          </p>
          <button className="secondary" onClick={() => setSent(false)}>
            Back to email
          </button>
        </div>
      ) : (
        <form onSubmit={submit}>
          <Field
            label="Email address"
            name="email"
            icon={Mail}
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Notice>{error}</Notice>
          <Submit busy={busy}>{register ? 'Send verification link' : 'Send reset link'}</Submit>
        </form>
      )}
      <a className="back-link" href="/login">
        <ArrowLeft size={16} /> Back to sign in
      </a>
    </>
  );
}

function CompleteLink({ purpose, token }) {
  const register = purpose === 'register';
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [valid, setValid] = useState(false);
  const [name, setName] = useState('');
  const [done, setDone] = useState('');
  const { busy, error, perform } = useAction();
  useEffect(() => {
    let active = true;
    api(register ? 'register/inspect' : 'password/reset/inspect', { token })
      .then((result) => {
        if (active) setInfo(result);
      })
      .catch((err) => {
        if (active) setLoadError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [register, token]);
  function submit(e) {
    e.preventDefault();
    const form = e.currentTarget,
      data = new FormData(form);
    perform(async () => {
      if (data.get('newPassword') !== data.get('confirmPassword'))
        throw new Error('Passwords do not match.');
      const result = await api(register ? 'register/complete' : 'password/reset', {
        token,
        password: data.get('newPassword'),
        ...(register
          ? { name }
          : info.recoveryKeyRequired
            ? { recoveryKey: data.get('recoveryKey').trim() }
            : {}),
      });
      form.reset();
      setDone(result.message);
    });
  }
  if (loading)
    return (
      <>
        <h1>Checking your link</h1>
        <p role="status" className="subtitle">
          One moment…
        </p>
      </>
    );
  if (loadError)
    return (
      <>
        <h1>Link unavailable</h1>
        <Notice>{loadError}</Notice>
        <a className="back-link" href={register ? '/register' : '/forgot'}>
          Request a new link
        </a>
      </>
    );
  if (done)
    return (
      <>
        <span className="large-icon">
          <ShieldCheck />
        </span>
        <h1>{register ? 'Account ready' : 'Password updated'}</h1>
        <p className="subtitle">{done}</p>
        <a className="primary" href="/login">
          Go to sign in
        </a>
      </>
    );
  return (
    <>
      <span className="large-icon">
        <LockKeyhole />
      </span>
      <h1>{register ? 'Finish your registration' : 'Choose a new password'}</h1>
      <p className="subtitle">
        {register
          ? 'Email ownership confirmed. Set up your account.'
          : 'Create a strong new password. Existing sessions will be revoked.'}
      </p>
      <div className="verified-address">
        <Mail size={17} />
        <span>{info.email}</span>
      </div>
      <form onSubmit={submit}>
        {register && (
          <Field
            label="Full name"
            name="name"
            icon={UserRound}
            autoComplete="name"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
        <NewPassword email={info.email} name={name} onValidity={setValid} />
        {info.recoveryKeyRequired && (
          <>
            <Field
              label="Recovery key or backup code"
              name="recoveryKey"
              icon={KeyRound}
              autoComplete="off"
              spellCheck={false}
              maxLength={43}
              minLength={22}
            />
            <p className="small-note">
              Required because sign-in verification is enabled. Use your saved independent recovery
              key or an unused backup code. Keep another backup method for sign-in after resetting.
            </p>
          </>
        )}
        <Notice>{error}</Notice>
        <Submit busy={busy} disabled={!valid}>
          {register ? 'Create account' : 'Reset password'}
        </Submit>
      </form>
      <a className="back-link" href={register ? '/register' : '/forgot'}>
        Request a new link
      </a>
    </>
  );
}

export function Access({ pending, link, passkeyAvailable }) {
  const path = location.pathname;
  const register = path === '/register',
    reset = path === '/reset',
    forgot = path === '/forgot';
  const matching =
    link && ((register && link.purpose === 'register') || (reset && link.purpose === 'reset'));
  useEffect(() => {
    document.title =
      (register ? 'Create account' : reset || forgot ? 'Reset password' : 'Sign in') +
      ' · Keyhaven';
  }, [register, reset, forgot]);
  return (
    <main className="access">
      <aside className="scene">
        <Brand />
        <div className="caption">
          <div className="caption-kicker">
            <ShieldCheck size={18} /> Account security
          </div>
          <h2>
            Your identity.
            <br />
            Your security.
            <br />
            Your control.
          </h2>
          <p>Manage sign-in, verified email and account recovery in one secure place.</p>
        </div>
      </aside>
      <section className="access-body">
        <div className="form-area">
          {matching ? (
            <CompleteLink purpose={link.purpose} token={link.token} />
          ) : register || reset || forgot ? (
            <RequestLink purpose={register ? 'register' : 'reset'} />
          ) : (
            <SignIn pending={pending} passkeyAvailable={passkeyAvailable} />
          )}
        </div>
        <Guide />
      </section>
    </main>
  );
}
