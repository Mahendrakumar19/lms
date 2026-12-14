"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.skipHealthCheck = exports.getClientId = exports.admissionRateLimiters = exports.examRateLimiters = exports.rateLimiters = exports.createSlidingRateLimiter = exports.createRateLimiter = exports.rateLimitConfigs = void 0;
const redis_1 = require("../config/redis");
// Rate limit configurations
exports.rateLimitConfigs = {
    // General API - 100 req/sec per IP
    api: { limit: 100, windowMs: 1000, prefix: 'ratelimit:api:' },
    // Auth endpoints - stricter
    auth: { limit: 10, windowMs: 60000, prefix: 'ratelimit:auth:' }, // 10/min
    // Login - very strict
    login: { limit: 5, windowMs: 300000, prefix: 'ratelimit:login:' }, // 5/5min
    // Registration
    register: { limit: 3, windowMs: 3600000, prefix: 'ratelimit:register:' }, // 3/hour
    // Password reset
    passwordReset: { limit: 2, windowMs: 3600000, prefix: 'ratelimit:pwdreset:' }, // 2/hour
    // Exam submission - very strict per user
    examSubmit: { limit: 3, windowMs: 300000, prefix: 'ratelimit:exam:' }, // 3/5min per user
    // Proctoring frames - moderate per user
    proctor: { limit: 60, windowMs: 60000, prefix: 'ratelimit:proctor:' }, // 60/min per user
    // Quiz loading
    quizLoad: { limit: 30, windowMs: 60000, prefix: 'ratelimit:quizload:' }, // 30/min per user
    // Results viewing
    results: { limit: 20, windowMs: 60000, prefix: 'ratelimit:results:' }, // 20/min per user
    // Admin operations
    admin: { limit: 200, windowMs: 60000, prefix: 'ratelimit:admin:' }, // 200/min per admin
};
// Generic rate limiter factory
function createRateLimiter(config, keyGenerator) {
    return async (req, res, next) => {
        try {
            const key = keyGenerator ? keyGenerator(req) : req.ip || 'unknown';
            const { allowed, remaining, resetTime, total } = await (0, redis_1.checkRateLimit)(key, config.limit, config.windowMs, config.prefix);
            // Set rate limit headers
            res.setHeader('X-RateLimit-Limit', config.limit);
            res.setHeader('X-RateLimit-Remaining', remaining);
            res.setHeader('X-RateLimit-Reset', Math.ceil(resetTime / 1000));
            res.setHeader('X-RateLimit-Used', total);
            if (!allowed) {
                const retryAfter = Math.ceil((resetTime - Date.now()) / 1000);
                res.setHeader('Retry-After', retryAfter);
                return res.status(429).json({
                    success: false,
                    error: 'Rate limit exceeded',
                    message: `Too many requests. Please try again in ${retryAfter} seconds.`,
                    retryAfter
                });
            }
            next();
        }
        catch (err) {
            console.error('[RateLimit] Error:', err);
            // Fail open - don't block requests if rate limiter fails
            next();
        }
    };
}
exports.createRateLimiter = createRateLimiter;
// Sliding window rate limiter (more accurate)
function createSlidingRateLimiter(config, keyGenerator) {
    return async (req, res, next) => {
        try {
            const key = keyGenerator ? keyGenerator(req) : req.ip || 'unknown';
            const { allowed, remaining, resetTime, total } = await (0, redis_1.checkRateLimitSliding)(key, config.limit, config.windowMs, config.prefix);
            res.setHeader('X-RateLimit-Limit', config.limit);
            res.setHeader('X-RateLimit-Remaining', remaining);
            res.setHeader('X-RateLimit-Reset', Math.ceil(resetTime / 1000));
            res.setHeader('X-RateLimit-Used', total);
            if (!allowed) {
                const retryAfter = Math.ceil((resetTime - Date.now()) / 1000);
                res.setHeader('Retry-After', retryAfter);
                return res.status(429).json({
                    success: false,
                    error: 'Rate limit exceeded',
                    message: `Too many requests. Please try again in ${retryAfter} seconds.`,
                    retryAfter
                });
            }
            next();
        }
        catch (err) {
            console.error('[RateLimit] Error:', err);
            next();
        }
    };
}
exports.createSlidingRateLimiter = createSlidingRateLimiter;
// Pre-built rate limiters
exports.rateLimiters = {
    api: createRateLimiter(exports.rateLimitConfigs.api),
    auth: createRateLimiter(exports.rateLimitConfigs.auth),
    login: createRateLimiter(exports.rateLimitConfigs.login),
    register: createRateLimiter(exports.rateLimitConfigs.register),
    passwordReset: createRateLimiter(exports.rateLimitConfigs.passwordReset),
    // User-specific rate limiters
    examSubmit: createRateLimiter(exports.rateLimitConfigs.examSubmit, (req) => `user:${req.user?.userId || req.ip}`),
    proctor: createRateLimiter(exports.rateLimitConfigs.proctor, (req) => `user:${req.user?.userId || req.ip}`),
    quizLoad: createRateLimiter(exports.rateLimitConfigs.quizLoad, (req) => `user:${req.user?.userId || req.ip}`),
    results: createRateLimiter(exports.rateLimitConfigs.results, (req) => `user:${req.user?.userId || req.ip}`),
    // Admin rate limiter
    admin: createRateLimiter(exports.rateLimitConfigs.admin, (req) => `admin:${req.user?.userId || req.ip}`),
};
// Combined rate limiter for exam routes
exports.examRateLimiters = {
    // Apply to all exam routes
    general: exports.rateLimiters.api,
    // Apply to quiz loading
    loadQuiz: exports.rateLimiters.quizLoad,
    // Apply to exam submission
    submitExam: exports.rateLimiters.examSubmit,
    // Apply to proctoring
    proctorFrame: exports.rateLimiters.proctor,
    // Apply to results
    viewResults: exports.rateLimiters.results,
};
// Admission rate limiters
exports.admissionRateLimiters = {
    // General admission API
    general: exports.rateLimiters.api,
    // Create/update admission form
    createForm: createRateLimiter(exports.rateLimitConfigs.examSubmit, (req) => `admission:create:${req.user?.userId || req.ip}`),
    updateForm: createRateLimiter(exports.rateLimitConfigs.examSubmit, (req) => `admission:update:${req.user?.userId || req.ip}`),
    submitForm: createRateLimiter({ limit: 2, windowMs: 300000, prefix: 'ratelimit:admission:submit:' }, (req) => `admission:submit:${req.user?.userId || req.ip}`),
    // Admin operations
    admin: exports.rateLimiters.admin,
    // Bulk operations (very strict)
    bulkImport: createRateLimiter({ limit: 5, windowMs: 3600000, prefix: 'ratelimit:admission:bulk:' }, (req) => `admission:bulk:${req.user?.userId || req.ip}`),
};
// Utility to get client identifier
function getClientId(req) {
    // Priority: authenticated user > API key > IP
    if (req.user?.userId)
        return `user:${req.user.userId}`;
    if (req.headers['x-api-key'])
        return `apikey:${req.headers['x-api-key']}`;
    return `ip:${req.ip || 'unknown'}`;
}
exports.getClientId = getClientId;
// Skip rate limiting for health checks
function skipHealthCheck(req) {
    return req.path === '/health' || req.path === '/ready';
}
exports.skipHealthCheck = skipHealthCheck;
