import { HttpError } from '../http.js';

export const DELETE_CONFIRMATION = 'DELETE MY ACCOUNT';
export const EXPORT_LIMITS = Object.freeze({ activity: 5000, sessions: 500 });
export const privacyPreferences = (user) => ({ maskEmail: user.privacy?.maskEmail === true });
export const mayDelete = (user) =>
  Boolean(
    user &&
    (user.role == null || user.role === 'user') &&
    user.disabledAt == null &&
    !user.deletionRequestedAt
  );

export function requireFreshPrivacy(identity, now) {
  if (!identity) throw new HttpError(401, 'Sign in again to continue.');
  const { user, proof } = identity;
  const allowed =
    user.totp?.encrypted || user.passkeys?.length
      ? ['totp', 'passkey']
      : user.emailTwoFactor === true
        ? ['email-otp']
        : ['password'];
  const age = now / 1000 - proof.iat;
  if (!Number.isFinite(age) || age < -1 || age > 300 || !allowed.includes(proof.method))
    throw new HttpError(
      403,
      'Sign out and sign in again with your enrolled method, then retry within five minutes. Backup-code sign-ins cannot authorize this operation.'
    );
}

// Explicit allowlists: never serialize a database record or a credential object.
export function personalData(user, sessions, activity, now) {
  return {
    formatVersion: 1,
    exportedAt: new Date(now),
    profile: {
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
      emailVerified: Boolean(user.emailVerifiedAt || user.emailTwoFactor === true),
      emailVerifiedAt: user.emailVerifiedAt ?? null,
      role: ['user', 'auditor', 'admin'].includes(user.role) ? user.role : 'user',
    },
    privacy: privacyPreferences(user),
    security: {
      emailVerificationEnabled: user.emailTwoFactor === true,
      authenticatorEnabled: Boolean(user.totp?.encrypted),
      authenticatorConfiguredAt: user.totp?.createdAt ?? null,
      recoveryKeyConfigured: Boolean(user.recoveryKeyHash),
      backupCodesRemaining: user.recoveryCodeHashes?.length ?? 0,
      passkeys: (user.passkeys ?? []).map(
        ({ label, createdAt, lastUsedAt, deviceType, backedUp }) => ({
          label,
          createdAt,
          lastUsedAt: lastUsedAt ?? null,
          deviceType,
          backedUp: Boolean(backedUp),
        })
      ),
    },
    activeSessions: sessions
      .slice(0, EXPORT_LIMITS.sessions)
      .map(({ device, method, iat, lastSeenAt, expiresAt }) => ({
        device,
        method,
        signedInAt: new Date(iat * 1000),
        lastSeenAt: lastSeenAt ?? new Date(iat * 1000),
        expiresAt,
      })),
    securityActivity: activity
      .slice(0, EXPORT_LIMITS.activity)
      .map(({ type, label, category, severity, at, device, method, readAt }) => ({
        type,
        label,
        category,
        severity,
        at,
        device,
        method: method ?? null,
        readAt: readAt ?? null,
      })),
    recentAccountHistory: (user.events ?? []).map(({ label, at }) => ({ label, at })),
    scope: {
      auditRetentionDays: 90,
      activityTruncated: activity.length > EXPORT_LIMITS.activity,
      sessionsTruncated: sessions.length > EXPORT_LIMITS.sessions,
      limits: { ...EXPORT_LIMITS },
      excludes: [
        'credential material',
        'expired records',
        'other accounts',
        'organization-level administrative audit',
      ],
    },
  };
}
