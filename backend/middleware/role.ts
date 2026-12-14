import { Response, NextFunction } from 'express';
import { AuthRequest } from './auth';

export function requireRole(...roles: ('student' | 'faculty' | 'admin' | 'invigilator')[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    console.log('[requireRole] User role:', req.user?.role, 'Required roles:', roles);
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Unauthorized', code: 'AUTH_MISSING_TOKEN' });
      return;
    }

    if (!roles.includes(req.user.role)) {
      console.log('[requireRole] DENIED - Role mismatch');
      res.status(403).json({
        success: false,
        error: `Access denied. Required role: ${roles.join(' or ')}`,
        code: 'AUTH_INSUFFICIENT_ROLE'
      });
      return;
    }

    console.log('[requireRole] ALLOWED');
    next();
  };
}

export const requireStudent = requireRole('student', 'faculty', 'admin');
export const requireFaculty = requireRole('faculty', 'admin');
export const requireAdmin   = requireRole('admin');
