import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { createSecretKey } from 'node:crypto';

// The fallbacks below are public (they are in the repository), so anyone could forge tokens with them.
if (process.env.NODE_ENV === 'production' && !(process.env.JWT_ACCESS_SECRET && process.env.JWT_REFRESH_SECRET)) {
  throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be set in production');
}

// Reuse the parsed HMAC keys for the lifetime of the process. jsonwebtoken
// otherwise imports the string as a key again for every sign and verify call.
const ACCESS_SECRET = createSecretKey(Buffer.from(process.env.JWT_ACCESS_SECRET || 'twelve_edu_access_secret_change_in_production_64chars'));
const REFRESH_SECRET = createSecretKey(Buffer.from(process.env.JWT_REFRESH_SECRET || 'twelve_edu_refresh_secret_change_in_production_64chars'));
const ACCESS_EXPIRY  = (process.env.JWT_ACCESS_EXPIRY  || '30d') as string;
const REFRESH_EXPIRY = (process.env.JWT_REFRESH_EXPIRY || '30d') as string;

export interface TokenPayload {
  userId: string;
  email: string;
  role: 'student' | 'faculty' | 'admin' | 'invigilator';
  sessionId: string;
  organizationId?: string;
  // Set by the auth middleware from the database; never trusted from a token.
  isSuperAdmin?: boolean;
}

export function signAccessToken(payload: TokenPayload): string {
  return jwt.sign(payload, ACCESS_SECRET, { expiresIn: ACCESS_EXPIRY } as jwt.SignOptions);
}

export function signRefreshToken(payload: TokenPayload): string {
  return jwt.sign(payload, REFRESH_SECRET, { expiresIn: REFRESH_EXPIRY } as jwt.SignOptions);
}

export function verifyAccessToken(token: string): TokenPayload {
  return jwt.verify(token, ACCESS_SECRET) as TokenPayload;
}

export function verifyRefreshToken(token: string): TokenPayload {
  return jwt.verify(token, REFRESH_SECRET) as TokenPayload;
}

export function generateSessionId(): string {
  return uuidv4();
}

export function refreshTokenExpiry(): Date {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d;
}

export function refreshCookieOptions() {
  const production = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: production,
    sameSite: production ? 'none' as const : 'lax' as const,
    maxAge: 30 * 24 * 60 * 60 * 1000,
  };
}
