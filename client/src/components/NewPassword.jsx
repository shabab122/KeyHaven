import { useEffect, useState } from 'react';
import { checkPassword } from '../../../shared/password';
import { Meter } from './Meter';
import { Password } from './Common';

export function NewPassword({ email = '', name = '', onValidity }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const result = checkPassword(password, email, name);
  useEffect(() => {
    onValidity(result.valid && password === confirm);
  }, [result.valid, password, confirm, onValidity]);
  function change(value, confirmation) {
    setPassword(value);
    setConfirm(confirmation);
  }
  return (
    <>
      <div className="password-box">
        <Password
          label="New password"
          name="newPassword"
          creating
          value={password}
          maxLength={72}
          onChange={(e) => change(e.target.value, confirm)}
          aria-describedby="strength"
        />
        <Meter result={result} />
      </div>
      <Password
        label="Confirm new password"
        name="confirmPassword"
        aria-invalid={Boolean(confirm && confirm !== password)}
        aria-describedby={confirm && confirm !== password ? 'password-match-error' : undefined}
        creating
        value={confirm}
        maxLength={72}
        onChange={(e) => change(password, e.target.value)}
      />
      {confirm && confirm !== password && (
        <p id="password-match-error" className="field-error" role="status">
          Passwords do not match.
        </p>
      )}
    </>
  );
}
