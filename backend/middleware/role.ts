import { Response, NextFunction } from 'express';
import { AuthRequest } from './auth';

export function requireRole(...roles: ('student' | 'faculty' | 'admin' | 'invigilator')[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Unauthorized', code: 'AUTH_MISSING_TOKEN' });
      return;
    }

    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        error: `Access denied. Required role: ${roles.join(' or ')}`,
        code: 'AUTH_INSUFFICIENT_ROLE'
      });
      return;
    }

    next();
  };
}

export const requireStudent = requireRole('student', 'faculty', 'admin');
export const requireFaculty = requireRole('faculty', 'admin');
export const requireAdmin   = requireRole('admin');

// 'admin' manages one organization. Settings, plans, error logs, caches and backups are shared by
// every organization, so only a platform super-admin may touch them.
export function requireSuperAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: 'Unauthorized', code: 'AUTH_MISSING_TOKEN' });
    return;
  }
  if (!req.user.isSuperAdmin) {
    res.status(403).json({ success: false, error: 'Platform administrator access required', code: 'AUTH_SUPER_ADMIN_REQUIRED' });
    return;
  }
  next();
}
