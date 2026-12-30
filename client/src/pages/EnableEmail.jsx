import { useState } from 'react';
import { api } from '../api';
import { Modal, Notice, useAction } from '../components/Common';
import { EmailCode } from '../components/EmailCode';

export function EnableEmail({ email, refresh, close }) {
  const [step, setStep] = useState(null);
  const { busy, error, perform } = useAction();
  return (
    <Modal title="Enable email verification" onClose={close} locked={busy}>
      {step ? (
        <EmailCode
          purpose="enable"
          resendAfter={step.resendAfter}
          onVerified={async () => {
            await refresh();
            close();
          }}
          onCancel={close}
        />
      ) : (
        <>
          <p>
            A code will be sent to <b>{email}</b>. Email verification turns on only after you
            confirm it.
          </p>
          <p className="setup-note">You will need access to this inbox whenever you sign in.</p>
          <Notice>{error}</Notice>
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              perform(async () => {
                setStep(await api('email/enable', {}));
              })
            }
          >
            {busy ? 'Sending…' : 'Send confirmation code'}
          </button>
        </>
      )}
    </Modal>
  );
}
