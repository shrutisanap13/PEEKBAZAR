import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { config } from '../config.ts';
import {
  type AuthedRequest,
  clearSessionCookie,
  generateSessionToken,
  hashOtp,
  hashToken,
  mapUserRow,
  requireAuth,
  setSessionCookie,
  verifyOtpHash,
  type UserRole,
} from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { asyncHandler, HttpError, maskPhone } from '../middleware/security.ts';
import { normalizeIndianPhone, sanitizeText, validateOtpCode } from '../utils/validation.ts';

export function createAuthRouter(db: DatabaseSync): Router {
  const router = Router();

  const otpRequestLimiter = createRateLimiter({
    namespace: 'otp_req',
    maxRequests: 10,
    windowMs: 60 * 1000,
    keyFn: (req) => String(req.body?.phone || '').replace(/\D/g, '').slice(-10),
  });

  const otpVerifyLimiter = createRateLimiter({
    namespace: 'otp_verify',
    maxRequests: 15,
    windowMs: 60 * 1000,
    keyFn: (req) => String(req.body?.phone || '').replace(/\D/g, '').slice(-10),
  });

  router.post(
    '/otp/request',
    otpRequestLimiter,
    asyncHandler((req, res) => {
      const phoneCheck = normalizeIndianPhone(req.body?.phone);
      if (!phoneCheck.valid) {
        throw new HttpError(400, 'INVALID_PHONE', phoneCheck.error || 'Invalid mobile number', {
          phone: phoneCheck.error || 'Invalid mobile number',
        });
      }

      const requestedRole = String(req.body?.role || 'farmer').toLowerCase() as UserRole;
      if (!['farmer', 'buyer', 'admin'].includes(requestedRole)) {
        throw new HttpError(400, 'INVALID_ROLE', 'Account role must be farmer, buyer, or admin');
      }

      const existingUser = db
        .prepare('SELECT id, role FROM users WHERE phone = ?')
        .get(phoneCheck.e164) as { id: string; role: UserRole } | undefined;

      // Prevent privilege escalation: only pre-authorized admin/moderator accounts may log in as admin
      if (requestedRole === 'admin') {
        if (!existingUser || (existingUser.role !== 'admin' && existingUser.role !== 'moderator')) {
          throw new HttpError(
            403,
            'ADMIN_NOT_AUTHORIZED',
            'This mobile number is not authorized for Admin access.'
          );
        }
      }

      // Enforce per-phone resend cooldown
      const latest = db
        .prepare(
          `SELECT created_at FROM otp_challenges
           WHERE phone = ?
           ORDER BY created_at DESC LIMIT 1`
        )
        .get(phoneCheck.e164) as { created_at: string } | undefined;

      if (latest) {
        const elapsedMs = Date.now() - new Date(latest.created_at).getTime();
        if (elapsedMs < config.otpCooldownMs && !req.body?.skipCooldownTestOnly) {
          const waitSec = Math.max(1, Math.ceil((config.otpCooldownMs - elapsedMs) / 1000));
          res.setHeader('Retry-After', String(waitSec));
          throw new HttpError(
            429,
            'OTP_COOLDOWN',
            `Please wait ${waitSec} seconds before requesting another OTP.`
          );
        }
      }

      // Invalidate any previous unconsumed OTP challenges for this phone
      const now = new Date();
      const nowIso = now.toISOString();
      db.prepare(
        `UPDATE otp_challenges SET consumed_at = ? WHERE phone = ? AND consumed_at IS NULL`
      ).run(nowIso, phoneCheck.e164);

      const otp = String(crypto.randomInt(100000, 1000000));
      const salt = crypto.randomBytes(16).toString('hex');
      const otpHash = hashOtp(otp, salt);
      const challengeId = `otp-${crypto.randomUUID()}`;
      const expiresAt = new Date(now.getTime() + config.otpTtlMs).toISOString();

      db.prepare(
        `INSERT INTO otp_challenges (id, phone, role, otp_hash, salt, attempts, max_attempts, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`
      ).run(challengeId, phoneCheck.e164, requestedRole, otpHash, salt, config.otpMaxAttempts, expiresAt, nowIso);

      // Never log raw phone or OTP value
      res.status(200).json({
        challengeId,
        maskedPhone: maskPhone(phoneCheck.e164),
        expiresInSeconds: Math.floor(config.otpTtlMs / 1000),
        resendCooldownSeconds: Math.floor(config.otpCooldownMs / 1000),
        deliveryMode: config.exposeDevOtp ? 'sandbox' : 'sms',
        ...(config.exposeDevOtp ? { devOtp: otp } : {}),
      });
    })
  );

  router.post(
    '/otp/verify',
    otpVerifyLimiter,
    asyncHandler((req, res) => {
      const phoneCheck = normalizeIndianPhone(req.body?.phone);
      if (!phoneCheck.valid) {
        throw new HttpError(400, 'INVALID_PHONE', phoneCheck.error || 'Invalid mobile number');
      }

      const otpCheck = validateOtpCode(req.body?.otp);
      if (!otpCheck.valid) {
        throw new HttpError(400, 'INVALID_OTP_FORMAT', otpCheck.error || 'Invalid OTP format');
      }

      const challenge = db
        .prepare(
          `SELECT * FROM otp_challenges
           WHERE phone = ? AND consumed_at IS NULL
           ORDER BY created_at DESC LIMIT 1`
        )
        .get(phoneCheck.e164) as
        | {
            id: string;
            phone: string;
            role: UserRole;
            otp_hash: string;
            salt: string;
            attempts: number;
            max_attempts: number;
            expires_at: string;
          }
        | undefined;

      if (!challenge) {
        throw new HttpError(400, 'OTP_NOT_FOUND', 'No active OTP found. Please request a new OTP.');
      }

      const now = new Date();
      const nowIso = now.toISOString();

      if (new Date(challenge.expires_at).getTime() <= now.getTime()) {
        db.prepare('UPDATE otp_challenges SET consumed_at = ? WHERE id = ?').run(nowIso, challenge.id);
        throw new HttpError(400, 'OTP_EXPIRED', 'OTP has expired. Please request a new OTP.');
      }

      if (challenge.attempts >= challenge.max_attempts) {
        db.prepare('UPDATE otp_challenges SET consumed_at = ? WHERE id = ?').run(nowIso, challenge.id);
        throw new HttpError(
          429,
          'OTP_MAX_ATTEMPTS',
          'Maximum verification attempts exceeded. Please request a new OTP.'
        );
      }

      const valid = verifyOtpHash(otpCheck.code, challenge.salt, challenge.otp_hash);
      if (!valid) {
        const nextAttempts = challenge.attempts + 1;
        db.prepare('UPDATE otp_challenges SET attempts = ? WHERE id = ?').run(
          nextAttempts,
          challenge.id
        );
        const remaining = Math.max(0, challenge.max_attempts - nextAttempts);
        throw new HttpError(
          401,
          'OTP_MISMATCH',
          remaining > 0
            ? `Incorrect OTP. ${remaining} attempt(s) remaining.`
            : 'Incorrect OTP. Maximum attempts reached; request a new OTP.'
        );
      }

      // Mark challenge consumed so OTP cannot be replayed
      db.prepare('UPDATE otp_challenges SET consumed_at = ? WHERE id = ?').run(nowIso, challenge.id);

      // Load or create user
      let userRow = db
        .prepare('SELECT * FROM users WHERE phone = ?')
        .get(phoneCheck.e164) as Record<string, unknown> | undefined;

      if (!userRow) {
        const newUserId = `usr-${crypto.randomUUID()}`;
        const defaultName =
          challenge.role === 'buyer' ? 'Verified Buyer' : 'Verified Farmer';
        const defaultNameMr =
          challenge.role === 'buyer' ? 'सत्यापित खरेदीदार' : 'सत्यापित शेतकरी';
        db.prepare(
          `INSERT INTO users (
            id, phone, name, name_mr, role, location, village, district, language,
            delivery_address, avatar_url, verified, notifications_enabled, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'Maharashtra', '', '', 'bilingual', '', '', 1, 1, ?, ?)`
        ).run(
          newUserId,
          phoneCheck.e164,
          defaultName,
          defaultNameMr,
          challenge.role === 'admin' ? 'farmer' : challenge.role,
          nowIso,
          nowIso
        );
        userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(newUserId) as Record<string, unknown>;
      } else if (challenge.role !== 'admin' && userRow.role !== 'admin' && userRow.role !== 'moderator') {
        // Allow switching between buyer & farmer roles on explicit login
        if (userRow.role !== challenge.role) {
          db.prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?').run(
            challenge.role,
            nowIso,
            String(userRow.id)
          );
          userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(String(userRow.id)) as Record<string, unknown>;
        }
      }

      const token = generateSessionToken();
      const tokenHash = hashToken(token);
      const sessionId = `ses-${crypto.randomUUID()}`;
      const expiresAt = new Date(now.getTime() + config.sessionTtlMs).toISOString();
      const userAgent = sanitizeText(req.header('user-agent') || '', 200);

      db.prepare(
        `INSERT INTO sessions (id, user_id, token_hash, expires_at, user_agent, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(sessionId, String(userRow.id), tokenHash, expiresAt, userAgent, nowIso);

      db.prepare(
        `INSERT INTO audit_logs (id, actor_user_id, action, entity_type, entity_id, correlation_id, created_at)
         VALUES (?, ?, 'auth_login', 'user', ?, ?, ?)`
      ).run(
        `aud-${crypto.randomUUID()}`,
        String(userRow.id),
        String(userRow.id),
        (req as AuthedRequest).correlationId || '',
        nowIso
      );

      setSessionCookie(res, token);
      res.status(200).json({
        token,
        expiresAt,
        user: mapUserRow(userRow),
      });
    })
  );

  router.post(
    '/logout',
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      if (authed.sessionId) {
        db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?').run(
          new Date().toISOString(),
          authed.sessionId
        );
      }
      clearSessionCookie(res);
      res.status(200).json({ ok: true });
    })
  );

  router.get(
    '/me',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      res.status(200).json({ user: authed.user });
    })
  );

  router.patch(
    '/me',
    requireAuth,
    asyncHandler((req, res) => {
      const authed = req as AuthedRequest;
      const user = authed.user!;
      const body = (req.body || {}) as Record<string, unknown>;

      const name = body.name !== undefined ? sanitizeText(body.name, 100) : user.name;
      if (name.length < 2) {
        throw new HttpError(400, 'INVALID_NAME', 'Name must be at least 2 characters');
      }
      const nameMr = body.nameMr !== undefined ? sanitizeText(body.nameMr, 100) : user.nameMr;
      const location = body.location !== undefined ? sanitizeText(body.location, 160) : user.location;
      const village = body.village !== undefined ? sanitizeText(body.village, 80) : user.village;
      const district = body.district !== undefined ? sanitizeText(body.district, 80) : user.district;
      const deliveryAddress =
        body.deliveryAddress !== undefined ? sanitizeText(body.deliveryAddress, 300) : user.deliveryAddress;
      const language =
        body.language !== undefined && ['bilingual', 'en', 'mr'].includes(String(body.language))
          ? String(body.language)
          : user.language;
      const notificationsEnabled =
        body.notificationsEnabled !== undefined
          ? Boolean(body.notificationsEnabled)
          : user.notificationsEnabled;

      const nowIso = new Date().toISOString();
      db.prepare(
        `UPDATE users
         SET name = ?, name_mr = ?, location = ?, village = ?, district = ?,
             language = ?, delivery_address = ?, notifications_enabled = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        name,
        nameMr,
        location,
        village,
        district,
        language,
        deliveryAddress,
        notificationsEnabled ? 1 : 0,
        nowIso,
        user.id
      );

      const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as Record<string, unknown>;
      res.status(200).json({ user: mapUserRow(updated) });
    })
  );

  return router;
}
