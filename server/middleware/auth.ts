import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { config } from '../config.ts';
import { HttpError } from './security.ts';

export type UserRole = 'farmer' | 'buyer' | 'moderator' | 'admin';

export interface AuthUser {
  id: string;
  phone: string;
  name: string;
  nameMr: string;
  role: UserRole;
  location: string;
  village: string;
  district: string;
  language: 'bilingual' | 'en' | 'mr';
  deliveryAddress: string;
  avatarUrl: string;
  verified: boolean;
  notificationsEnabled: boolean;
}

export interface AuthedRequest extends Request {
  correlationId?: string;
  user?: AuthUser;
  sessionId?: string;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function hashOtp(otp: string, salt: string): string {
  return crypto.scryptSync(otp, salt, 32).toString('hex');
}

export function verifyOtpHash(otp: string, salt: string, storedHex: string): boolean {
  const derived = crypto.scryptSync(otp, salt, 32);
  const stored = Buffer.from(storedHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function extractToken(req: Request): string | null {
  const auth = req.header('authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookieHeader(req.header('cookie'));
  return cookies[config.cookieName] || null;
}

export function setSessionCookie(res: Response, token: string): void {
  const maxAgeSec = Math.floor(config.sessionTtlMs / 1000);
  const parts = [
    `${config.cookieName}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (config.isProduction) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response): void {
  const parts = [
    `${config.cookieName}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (config.isProduction) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function mapUserRow(row: Record<string, unknown>): AuthUser {
  return {
    id: String(row.id),
    phone: String(row.phone),
    name: String(row.name),
    nameMr: String(row.name_mr || ''),
    role: row.role as UserRole,
    location: String(row.location || ''),
    village: String(row.village || ''),
    district: String(row.district || ''),
    language: (row.language as 'bilingual' | 'en' | 'mr') || 'bilingual',
    deliveryAddress: String(row.delivery_address || ''),
    avatarUrl: String(row.avatar_url || ''),
    verified: Boolean(row.verified),
    notificationsEnabled: Boolean(row.notifications_enabled),
  };
}

export function formatPhoneDisplay(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  const local = digits.length >= 10 ? digits.slice(-10) : digits;
  if (local.length === 10) return `+91 ${local.slice(0, 5)} ${local.slice(5)}`;
  return phone;
}

export function createAuthMiddleware(db: DatabaseSync) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const token = extractToken(req);
    if (!token) {
      next();
      return;
    }

    const tokenHash = hashToken(token);
    const nowIso = new Date().toISOString();
    const row = db
      .prepare(
        `SELECT s.id as session_id, u.*
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?`
      )
      .get(tokenHash, nowIso) as Record<string, unknown> | undefined;

    if (row) {
      const authedReq = req as AuthedRequest;
      authedReq.sessionId = String(row.session_id);
      authedReq.user = mapUserRow(row);
    }
    next();
  };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const authed = req as AuthedRequest;
  if (!authed.user) {
    next(new HttpError(401, 'UNAUTHORIZED', 'Authentication required. Please log in with OTP.'));
    return;
  }
  next();
}

export function requireRole(...allowed: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const authed = req as AuthedRequest;
    if (!authed.user) {
      next(new HttpError(401, 'UNAUTHORIZED', 'Authentication required. Please log in with OTP.'));
      return;
    }
    if (!allowed.includes(authed.user.role)) {
      next(new HttpError(403, 'FORBIDDEN', 'You do not have permission to perform this action.'));
      return;
    }
    next();
  };
}
