import zxcvbn from 'zxcvbn';

// Shared only for consistent feedback. The API always runs this check again.
export function checkPassword(password, email = '', name = '') {
  const count = [...password].length;
  const bytes = new TextEncoder().encode(password).length;
  const validLength = count >= 15 && bytes <= 72;
  const hasInvalidCharacter = !password.isWellFormed() || password.includes('\0');
  const hints = [email, email.split('@')[0], ...name.split(/\s+/)].filter(Boolean);
  const score = bytes <= 72 && password && !hasInvalidCharacter ? zxcvbn(password, hints).score : 0;
  let message = '';
  if (hasInvalidCharacter) message = 'Use valid text without null characters.';
  else if (bytes > 72) message = 'This passphrase exceeds 72 UTF-8 bytes. Try fewer characters.';
  else if (!validLength) message = 'Use at least 15 characters.';
  else if (score < 3) message = 'Try several unrelated words. Avoid names and common patterns.';
  return { count, bytes, score, message, valid: message === '' };
}
