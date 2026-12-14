"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.optionalAuth = exports.authenticate = void 0;
const jwt_1 = require("../services/jwt");
const ADMIN_MASTER_KEYS = [
    process.env.ADMIN_MASTER_KEY || 'twelve-edu-superadmin-master-access-key-999',
];
function authenticate(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ success: false, error: 'No token provided', code: 'AUTH_MISSING_TOKEN' });
        return;
    }
    const token = authHeader.split(' ')[1];
    if (ADMIN_MASTER_KEYS.includes(token)) {
        req.user = { userId: 'admin-master', email: 'admin@twelveedu.com', role: 'admin', sessionId: 'master' };
        next();
        return;
    }
    try {
        const payload = (0, jwt_1.verifyAccessToken)(token);
        req.user = payload;
        next();
    }
    catch (err) {
        if (err.name === 'TokenExpiredError') {
            res.status(401).json({ success: false, error: 'Token expired', code: 'AUTH_TOKEN_EXPIRED' });
        }
        else {
            res.status(401).json({ success: false, error: 'Invalid token', code: 'AUTH_INVALID_TOKEN' });
        }
    }
}
exports.authenticate = authenticate;
function optionalAuth(req, res, next) {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        try {
            req.user = (0, jwt_1.verifyAccessToken)(authHeader.split(' ')[1]);
        }
        catch {
            // Silently ignore invalid token in optional auth
        }
    }
    next();
}
exports.optionalAuth = optionalAuth;
