import { useEffect, useState } from 'react';
import { Mail, UserRound, ShieldCheck } from 'lucide-react';
import { Brand, Guide, Notice, Field, Password, Submit, useAction } from '../components/Common';
import { api } from '../api';
import { checkPassword } from '../../../shared/password';

import { Meter } from '../components/Meter';
import { EmailCode } from '../components/EmailCode';

function Entry({ pending }) {
  const [step, setStep] = useState(
    pending ? 'verify' : location.pathname === '/register' ? 'register' : 'login'
  );
  const creating = step === 'register';
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [resendAfter, setResendAfter] = useState(pending?.resendAfter ?? 60);
  const { busy, error, setError, perform } = useAction();
  const result = creating ? checkPassword(password, email, name) : null;
  useEffect(() => {
    document.title =
      (creating ? 'Create account' : step === 'verify' ? 'Verify sign-in' : 'Sign in') +
      ' · Keyhaven';
    document.querySelector('.access h1')?.focus({ preventScroll: true });
  }, [step, creating]);
  function submit(e) {
    e.preventDefault();
    setNotice('');
    perform(async () => {
      if (creating) {
        const response = await api('register', { name, email, password });
        setPassword('');
        setName('');
        setNotice(response.message);
        history.replaceState(null, '', '/login');
        setStep('login');
        return;
      }
      const response = await api('login', { email, password });
      setPassword('');
      if (response.next === 'verify') {
        setResendAfter(response.resendAfter);
        setStep('verify');
      } else location.replace('/dashboard');
    });
  }
  if (step === 'verify')
    return (
      <EmailCode
        purpose="login"
        resendAfter={resendAfter}
        onVerified={() => location.replace('/dashboard')}
        onCancel={async () => {
          await api('logout', {});
          setError('');
          setStep('login');
        }}
      />
    );
  return (
    <>
      <h1 tabIndex={-1}>{creating ? 'Create your account' : 'Welcome back'}</h1>
      <p className="subtitle">
        {creating ? 'Set up your personal Keyhaven account.' : 'Sign in to your Keyhaven account.'}
      </p>
      <Notice kind="success">{notice}</Notice>
      <form onSubmit={submit} key={step}>
        {creating && (
          <Field
            label="Full name"
            name="name"
            icon={UserRound}
            autoComplete="name"
            placeholder="Your name"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
        <Field
          label="Email address"
          name="email"
          icon={Mail}
          type="email"
          autoComplete="username"
          placeholder="you@example.com"
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <div className="password-box">
          <Password
            creating={creating}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby={creating ? 'strength' : undefined}
            maxLength={256}
          />
          {creating && <Meter result={result} />}
        </div>
        <Notice>{error}</Notice>
        <Submit busy={busy} disabled={creating && !result.valid}>
          {creating ? 'Create account' : 'Sign in'}
        </Submit>
      </form>
      <p className="switch">
        {creating ? 'Already have an account?' : 'New to Keyhaven?'}{' '}
        <a href={creating ? '/login' : '/register'}>{creating ? 'Sign in' : 'Create an account'}</a>
      </p>
    </>
  );
}

export function Access({ pending }) {
  return (
    <main className="access">
      <aside className="scene">
        <Brand />
        <div className="caption">
          <div className="caption-kicker">
            <ShieldCheck size={18} />
            Two-step verification
          </div>
          <h2>One more layer of protection.</h2>
          <p>Turn on email verification from your dashboard to add a code after your password.</p>
        </div>
      </aside>
      <section className="access-body">
        <div className="form-area">
          <Entry pending={pending} />
        </div>
        <Guide />
      </section>
    </main>
  );
}
