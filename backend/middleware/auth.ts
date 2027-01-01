import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, TokenPayload } from '../services/jwt';
import { queryOne } from '../config/database';

export interface AuthRequest extends Request {
  user?: TokenPayload;
}

const DEFAULT_ORG = 'default-org';

// No built-in fallback: a master key that ships in the repository is a public admin password.
const ADMIN_MASTER_KEY = process.env.ADMIN_MASTER_KEY || '';

// Default-org admins ran the whole platform before organizations existed, so they keep that right
// unless PLATFORM_ADMIN_STRICT=true limits it to 'super_admin' users and the master key.
const PLATFORM_ADMIN_STRICT = process.env.PLATFORM_ADMIN_STRICT === 'true';

export class AuthError extends Error {
  constructor(public status: number, message: string, public code: string) {
    super(message);
  }
}

type AccessIdentity = { kind: 'master' } | { kind: 'token'; payload: TokenPayload };
const requestIdentities = new WeakMap<Request, { token: string; second: number; identity: AccessIdentity }>();

function verifyAccessIdentity(token: string): AccessIdentity {
  if (ADMIN_MASTER_KEY && token === ADMIN_MASTER_KEY) {
    return { kind: 'master' };
  }

  try {
    return { kind: 'token', payload: verifyAccessToken(token) };
  } catch (err: any) {
    if (err?.name === 'TokenExpiredError') throw new AuthError(401, 'Token expired', 'AUTH_TOKEN_EXPIRED');
    throw new AuthError(401, 'Invalid token', 'AUTH_INVALID_TOKEN');
  }
}

export function requiredAccessIdentity(req: Request): AccessIdentity {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) throw new AuthError(401, 'No token provided', 'AUTH_MISSING_TOKEN');
  const token = header.slice(7).trim();
  const second = Math.floor(Date.now() / 1000);
  const cached = requestIdentities.get(req);
  if (cached?.token === token && cached.second === second) return cached.identity;
  // The rate limiter and route can share a signature check within the JWT clock tick.
  // Recheck after crossing a second so expiration is still enforced at admission.
  const identity = verifyAccessIdentity(token);
  requestIdentities.set(req, { token, second, identity });
  return identity;
}

export async function resolveTokenUser(token: string): Promise<TokenPayload> {
  return resolveAccessIdentity(verifyAccessIdentity(token));
}

/**
 * Read the caller's current role, organization and active state from the database.
 * Verified token claims establish identity without granting a role or tenant.
 */
export async function resolveAccessIdentity(identity: AccessIdentity): Promise<TokenPayload> {
  if (identity.kind === 'master') {
    return {
      userId: 'admin-master', email: 'admin@twelveedu.com', role: 'admin', sessionId: 'master',
      organizationId: DEFAULT_ORG, isSuperAdmin: true,
    };
  }
  const { payload } = identity;
  let row: any;
  try {
    row = await queryOne(
      `SELECT u.role, u.email, u.is_active AS "isActive", u.organization_id AS "organizationId",
              COALESCE(o.is_active, false) AS "organizationActive"
       FROM users u LEFT JOIN organizations o ON o.id = COALESCE(u.organization_id, 'default-org') WHERE u.id = $1`,
      [payload.userId]
    );
  } catch (err: any) {
    console.error('[Auth] Could not load the caller from the database:', err?.message || err);
    throw new AuthError(503, 'Authentication is temporarily unavailable', 'AUTH_UNAVAILABLE');
  }
  if (!row) throw new AuthError(401, 'Invalid token', 'AUTH_INVALID_TOKEN');
  if (row.isActive === false) throw new AuthError(403, 'Account is suspended. Contact support.', 'AUTH_SUSPENDED');
  if (!row.organizationActive) throw new AuthError(403, 'Organization is not active.', 'TENANT_INACTIVE');

  // Rows from before organizations existed have NULL, which every SQL filter also reads as default-org.
  const organizationId = row.organizationId || DEFAULT_ORG;
  const superAdmin = row.role === 'super_admin';
  const role = superAdmin ? 'admin' : ['STUDENT', 'PROFESSIONAL'].includes(row.role) ? 'student' : row.role;

  return {
    userId: payload.userId,
    email: row.email,
    role,
    sessionId: payload.sessionId,
    organizationId,
    isSuperAdmin: superAdmin || (!PLATFORM_ADMIN_STRICT && role === 'admin' && organizationId === DEFAULT_ORG),
  };
}

export function sendAuthError(res: Response, err: any): void {
  const known = err instanceof AuthError;
  if (!known) console.error('[Auth] Unexpected error:', err);
  res.status(known ? err.status : 500).json({
    success: false,
    error: known ? err.message : 'Authentication failed',
    code: known ? err.code : 'AUTH_ERROR',
  });
}

export async function authenticate(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    req.user = await resolveAccessIdentity(requiredAccessIdentity(req));
  } catch (err) {
    sendAuthError(res, err);
    return;
  }
  next();
}

// Anonymous only when no Authorization header is sent: a bad token is rejected, never downgraded.
export async function optionalAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    next();
    return;
  }
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ success: false, error: 'Malformed authorization header', code: 'AUTH_INVALID_TOKEN' });
    return;
  }
  await authenticate(req, res, next);
}
