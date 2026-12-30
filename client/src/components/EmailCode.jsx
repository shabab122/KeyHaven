import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { api } from '../api';
import { CodeField, Notice, Submit, useAction } from './Common';

export function EmailCode({ purpose, resendAfter = 60, onVerified, onCancel }) {
  const [deadline, setDeadline] = useState(Date.now() + resendAfter * 1000);
  const [seconds, setSeconds] = useState(resendAfter);
  const [notice, setNotice] = useState('Code sent. Check your inbox and spam folder.');
  const { busy, error, perform } = useAction();
  useEffect(() => {
    const tick = () => setSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const code = new FormData(form).get('code');
    perform(async () => {
      await api(purpose === 'login' ? 'email/login/verify' : 'email/confirm', { code });
      form.reset();
      await onVerified();
    });
  }
  function resend() {
    perform(async () => {
      setNotice('');
      try {
        const result = await api(
          'email/' + (purpose === 'login' ? 'login' : 'enable') + '/resend',
          {}
        );
        setDeadline(Date.now() + result.resendAfter * 1000);
        setNotice('New code sent. The previous code is cancelled.');
      } catch (err) {
        setDeadline(Date.now() + (err.retryAfter || 60) * 1000);
        throw err;
      }
    });
  }
  return (
    <>
      <span className="large-icon">
        <Mail />
      </span>
      <h1>{purpose === 'login' ? 'Verify your sign-in' : 'Confirm your email'}</h1>
      <p className="subtitle">
        Enter the six-digit email code. It expires in 5 minutes and works once.
      </p>
      <Notice kind="success">{notice}</Notice>
      <form onSubmit={submit}>
        <CodeField />
        <Notice>{error}</Notice>
        <Submit busy={busy}>
          {purpose === 'login' ? 'Verify and sign in' : 'Turn on email sign-in verification'}
        </Submit>
      </form>
      <div className="alternate">
        <button className="link" disabled={busy || seconds > 0} onClick={resend}>
          {seconds > 0 ? 'Resend available in ' + seconds + 's' : 'Resend code'}
        </button>
        <button className="link muted" disabled={busy} onClick={() => perform(onCancel)}>
          Back
        </button>
      </div>
    </>
  );
}
