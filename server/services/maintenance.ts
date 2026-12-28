import type { DatabaseSync } from 'node:sqlite';

export interface MaintenanceSummary {
  expiredListings: number;
  prunedOtpChallenges: number;
  prunedSessions: number;
}

/**
 * Runs idempotent database hygiene tasks:
 * 1. Transitions stale active listings past expires_at to 'expired'
 * 2. Purges consumed/expired OTP challenges older than 24 hours
 * 3. Purges revoked/expired sessions older than 7 days
 */
export function runDatabaseMaintenance(db: DatabaseSync): MaintenanceSummary {
  const now = new Date();
  const nowIso = now.toISOString();
  const otpCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const sessionCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const expListings = db
    .prepare("UPDATE listings SET status = 'expired', updated_at = ? WHERE status = 'active' AND expires_at <= ?")
    .run(nowIso, nowIso);

  const prunedOtps = db
    .prepare(
      'DELETE FROM otp_challenges WHERE (consumed_at IS NOT NULL AND consumed_at < ?) OR expires_at < ?'
    )
    .run(otpCutoff, otpCutoff);

  const prunedSessions = db
    .prepare(
      'DELETE FROM sessions WHERE (revoked_at IS NOT NULL AND revoked_at < ?) OR expires_at < ?'
    )
    .run(sessionCutoff, sessionCutoff);

  return {
    expiredListings: Number(expListings.changes || 0),
    prunedOtpChallenges: Number(prunedOtps.changes || 0),
    prunedSessions: Number(prunedSessions.changes || 0),
  };
}
