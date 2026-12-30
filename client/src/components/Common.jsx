import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  CircleCheck,
  Eye,
  EyeOff,
  LockKeyhole,
  LoaderCircle,
  X,
  ArrowRight,
  ShieldCheck,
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
            aria-pressed={visible}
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
export function CodeField() {
  return (
    <Field
      label="Email code"
      name="code"
      autoComplete="one-time-code"
      spellCheck={false}
      inputMode="numeric"
      maxLength={6}
      pattern="[0-9]{6}"
      placeholder="6-digit code"
    />
  );
}
export function Submit({ busy, children, disabled = false, arrow = true }) {
  return (
    <button type="submit" className="primary" disabled={busy || disabled} aria-busy={busy}>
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

export function Modal({ title, onClose, locked = false, children }) {
  const ref = useRef(null);
  const heading = useId();
  const headingRef = useRef(null);
  useEffect(() => {
    const el = ref.current;
    const previous = document.activeElement;
    el.showModal();
    headingRef.current?.focus();
    return () => {
      if (el.open) el.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  return (
    <dialog
      aria-labelledby={heading}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!locked) onClose();
      }}
    >
      <div className="modal-title">
        <h2 id={heading} ref={headingRef} tabIndex={-1}>
          {title}
        </h2>
        {!locked && (
          <button className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={22} />
          </button>
        )}
      </div>
      {children}
    </dialog>
  );
}

export function Guide() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="guide-link" onClick={() => setOpen(true)}>
        <ShieldCheck size={17} /> How sign-in works
      </button>
      {open && (
        <Modal title="How sign-in works" onClose={() => setOpen(false)}>
          <div className="guide">
            <h3>1. Verify your password</h3>
            <p>
              The server checks the saved bcrypt, Argon2id or scrypt hash. Five failed password
              attempts within ten minutes trigger a five-minute lockout.
            </p>
            <h3>2. Confirm an email code</h3>
            <p>
              When email sign-in verification is on, a correct password sends a six-digit code.
              Enter it within five minutes. It works once, with at most five wrong tries and a
              60-second resend cooldown.
            </p>
            <h3>3. Start a session</h3>
            <p>
              Authenticator codes and passkeys supersede email login verification when enrolled.
              Only after every required check does the server create a session. Its random ID is in
              an HttpOnly cookie. It expires after 15 minutes of inactivity or 30 minutes in total,
              or ends when you sign out.
            </p>
          </div>
          <button className="primary" onClick={() => setOpen(false)}>
            Got it
          </button>
        </Modal>
      )}
    </>
  );
}
