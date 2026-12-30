import { hasStrong } from './factor-policy.js';
import { verifiedEmail } from './account-links.js';
import { HttpError } from '../http.js';

export const ROLES = Object.freeze(['user', 'auditor', 'admin']);
export const isSuspended = (user) => user?.disabledAt != null || user?.deletionRequestedAt != null;
export const roleOf = (user) => (ROLES.includes(user?.role) ? user.role : 'user');
export const canEnrollStaff = (user) =>
  Boolean(user && !isSuspended(user) && verifiedEmail(user) && hasStrong(user));
const privileges = Object.freeze({
  user: new Set(),
  auditor: new Set(['overview', 'audit']),
  admin: new Set(['overview', 'audit', 'directory', 'manage']),
});

// Roles come from the fresh database identity, never from a cookie, body or UI.
export function staffPermission(identity, permission) {
  if (!identity || !canEnrollStaff(identity.user)) return false;
  if (!['totp', 'passkey'].includes(identity.proof?.method)) return false;
  return privileges[roleOf(identity.user)].has(permission);
}
export function requirePermission(permission) {
  return (req, res, next) => {
    if (!staffPermission(req.auth, permission))
      throw new HttpError(
        403,
        'This operation requires an authorized staff account and an authenticator or passkey sign-in.'
      );
    next();
  };
}
export function requireFreshStaff(identity, now) {
  if (!staffPermission(identity, 'manage'))
    throw new HttpError(403, 'Administrator permission is required.');
  const age = now / 1000 - identity.proof.iat;
  if (!Number.isFinite(age) || age < -1 || age > 300)
    throw new HttpError(
      403,
      'Sign out and sign in using your authenticator or passkey again, then retry within five minutes.'
    );
}
export const isManageable = (actor, target) =>
  Boolean(
    target &&
    target._id !== actor._id &&
    target.deletionRequestedAt == null &&
    (target.role == null || ['user', 'auditor'].includes(target.role))
  );
