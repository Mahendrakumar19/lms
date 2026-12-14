"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireAdmin = exports.requireFaculty = exports.requireStudent = exports.requireRole = void 0;
function requireRole(...roles) {
    return (req, res, next) => {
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
exports.requireRole = requireRole;
exports.requireStudent = requireRole('student', 'faculty', 'admin');
exports.requireFaculty = requireRole('faculty', 'admin');
exports.requireAdmin = requireRole('admin');
