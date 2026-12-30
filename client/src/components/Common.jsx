import { useId, useRef, useState } from 'react';
import {
  AlertCircle,
  CircleCheck,
  Eye,
  EyeOff,
  LockKeyhole,
  LoaderCircle,
  ArrowRight,
  Info,
} from 'lucide-react';

export function Brand() {
  return (
    <span className="brand">
      <svg aria-hidden="true" viewBox="0 0 40 44">
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M20 1 38 8v11C38 31 30 39 20 43 10 39 2 31 2 19V8Zm0 10a7 7 0 0 0-3 13.3L15 32h10l-2-7.7A7 7 0 0 0 20 11Z"
        />
      </svg>
      Keyhaven
    </span>
  );
}

export function Notice({ children, kind = 'error' }) {
  if (!children) return null;
  const Icon = kind === 'error' ? AlertCircle : kind === 'success' ? CircleCheck : Info;
  return (
    <div className={'notice ' + kind} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon size={18} />
      <span>{children}</span>
    </div>
  );
}

export function Field({ label, icon: Icon, type = 'text', ...props }) {
  const id = useId();
  const [visible, show] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-box">
        {Icon && <Icon size={19} />}
        <input {...props} id={id} type={visible ? 'text' : type} required />
        {type === 'password' && (
          <button
            type="button"
            className="icon-btn"
            aria-label={visible ? 'Hide password' : 'Show password'}
            onClick={() => show(!visible)}
          >
            {visible ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
        )}
      </div>
    </div>
  );
}
export function Password({ label = 'Password', creating = false, ...props }) {
  return (
    <Field
      name="password"
      type="password"
      label={label}
      icon={LockKeyhole}
      placeholder={creating ? 'Choose a passphrase' : 'Enter your password'}
      autoComplete={creating ? 'new-password' : 'current-password'}
      {...props}
    />
  );
}
export function Submit({ busy, children, disabled = false, arrow = true }) {
  return (
    <button
      type="submit"
      className="primary"
      disabled={busy || disabled}
      aria-busy={busy}
    >
      {busy ? (
        <>
          <LoaderCircle className="spin" size={19} />
          Working…
        </>
      ) : (
        <>
          {children}
          {arrow && <ArrowRight size={19} />}
        </>
      )}
    </button>
  );
}

export function useAction() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  async function perform(action) {
    if (pending.current) return;
    pending.current = true;
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(err.message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { perform, busy, error, setError };
}

