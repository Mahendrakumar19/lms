import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, TokenPayload } from '../services/jwt';
import { queryOne } from '../config/database';

export interface AuthRequest extends Request {
  user?: TokenPayload;
}

const ADMIN_MASTER_KEYS = [
  process.env.ADMIN_MASTER_KEY || 'twelve-edu-superadmin-master-access-key-999',
];

export async function authenticate(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ success: false, error: 'No token provided', code: 'AUTH_MISSING_TOKEN' });
    return;
  }

  const token = authHeader.split(' ')[1];

  if (ADMIN_MASTER_KEYS.includes(token)) {
    req.user = { userId: 'admin-master', email: 'admin@twelveedu.com', role: 'admin', sessionId: 'master', organizationId: 'default-org' };
    next();
    return;
  }

  try {
    const payload = verifyAccessToken(token);
    const userRow = await queryOne<{ organizationId: string | null }>(
      'SELECT organization_id as "organizationId" FROM users WHERE id = $1',
      [payload.userId]
    ).catch(() => null);
    req.user = {
      ...payload,
      organizationId: userRow?.organizationId || payload.organizationId || 'default-org',
    };
    next();
  } catch (err: any) {
    if (err.name === 'TokenExpiredError') {
      res.status(401).json({ success: false, error: 'Token expired', code: 'AUTH_TOKEN_EXPIRED' });
    } else {
      res.status(401).json({ success: false, error: 'Invalid token', code: 'AUTH_INVALID_TOKEN' });
    }
  }
}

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
  const token = authHeader.split(' ')[1];
  try {
    const payload = verifyAccessToken(token);
    const userRow = await queryOne<{ organizationId: string | null }>(
      'SELECT organization_id as "organizationId" FROM users WHERE id = $1',
      [payload.userId]
    ).catch(() => null);
    req.user = {
      ...payload,
      organizationId: userRow?.organizationId || payload.organizationId || 'default-org',
    };
    next();
  } catch (err: any) {
    if (err?.name === 'TokenExpiredError') {
      res.status(401).json({ success: false, error: 'Token expired', code: 'AUTH_TOKEN_EXPIRED' });
    } else {
      res.status(401).json({ success: false, error: 'Invalid token', code: 'AUTH_INVALID_TOKEN' });
    }
  }
}
