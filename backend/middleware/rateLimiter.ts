import { Request, Response, NextFunction } from 'express';
import { AuthRequest } from './auth';
import { checkRateLimit, checkRateLimitSliding } from '../config/redis';
import { verifyAccessToken } from '../services/jwt';

// Rate limit configurations
export const rateLimitConfigs = {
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
export function createRateLimiter(
  config: { limit: number; windowMs: number; prefix: string },
  keyGenerator?: (req: Request) => string
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const key = keyGenerator ? keyGenerator(req) : req.ip || 'unknown';
      const { allowed, remaining, resetTime, total } = await checkRateLimit(
        key,
        config.limit,
        config.windowMs,
        config.prefix
      );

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
    } catch (err) {
      console.error('[RateLimit] Error:', err);
      // Fail open - don't block requests if rate limiter fails
      next();
    }
  };
}

// Sliding window rate limiter (more accurate)
export function createSlidingRateLimiter(
  config: { limit: number; windowMs: number; prefix: string },
  keyGenerator?: (req: Request) => string
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const key = keyGenerator ? keyGenerator(req) : req.ip || 'unknown';
      const { allowed, remaining, resetTime, total } = await checkRateLimitSliding(
        key,
        config.limit,
        config.windowMs,
        config.prefix
      );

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
    } catch (err) {
      console.error('[RateLimit] Error:', err);
      next();
    }
  };
}

// Pre-built rate limiters
export const rateLimiters = {
  api: createRateLimiter(rateLimitConfigs.api),
  auth: createRateLimiter(rateLimitConfigs.auth),
  login: createRateLimiter(rateLimitConfigs.login),
  register: createRateLimiter(rateLimitConfigs.register),
  passwordReset: createRateLimiter(rateLimitConfigs.passwordReset),

  // User-specific rate limiters
  examSubmit: createRateLimiter(rateLimitConfigs.examSubmit, (req: AuthRequest) =>
    `user:${req.user?.userId || req.ip}`
  ),
  proctor: createRateLimiter(rateLimitConfigs.proctor, (req: AuthRequest) =>
    `user:${req.user?.userId || req.ip}`
  ),
  quizLoad: createRateLimiter(rateLimitConfigs.quizLoad, (req: AuthRequest) =>
    `user:${req.user?.userId || req.ip}`
  ),
  results: createRateLimiter(rateLimitConfigs.results, (req: AuthRequest) =>
    `user:${req.user?.userId || req.ip}`
  ),

  // Admin rate limiter
  admin: createRateLimiter(rateLimitConfigs.admin, (req: AuthRequest) =>
    `admin:${req.user?.userId || req.ip}`
  ),
};

const examTraffic = /^\/api\/exams\/(?:live\/[^/]+(?:\/(?:answers|submit|presence))?|modules\/[^/]+\/sessions\/[^/]+\/conduct)\/?$/;
export const generalApiRateLimit = createRateLimiter(rateLimitConfigs.api, req => {
  const token = examTraffic.test(req.path) && req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim() : null;
  if (token) {
    try {
      const payload = verifyAccessToken(token);
      if (typeof payload.userId === 'string' && payload.userId) return `exam-user:${payload.userId}`;
    } catch { /* invalid credentials still share the source IP budget */ }
  }
  return req.ip || 'unknown';
});

// Combined rate limiter for exam routes
export const examRateLimiters = {
  // Apply to all exam routes
  general: rateLimiters.api,

  // Apply to quiz loading
  loadQuiz: rateLimiters.quizLoad,

  // Apply to exam submission
  submitExam: rateLimiters.examSubmit,

  // Apply to proctoring
  proctorFrame: rateLimiters.proctor,

  // Apply to results
  viewResults: rateLimiters.results,
};

// Admission rate limiters
export const admissionRateLimiters = {
  // General admission API
  general: rateLimiters.api,

  // Create/update admission form
  createForm: createRateLimiter(rateLimitConfigs.examSubmit, (req: AuthRequest) =>
    `admission:create:${req.user?.userId || req.ip}`
  ),
  updateForm: createRateLimiter(rateLimitConfigs.examSubmit, (req: AuthRequest) =>
    `admission:update:${req.user?.userId || req.ip}`
  ),
  submitForm: createRateLimiter({ limit: 2, windowMs: 300000, prefix: 'ratelimit:admission:submit:' }, (req: AuthRequest) =>
    `admission:submit:${req.user?.userId || req.ip}`
  ),

  // Admin operations
  admin: rateLimiters.admin,

  // Bulk operations (very strict)
  bulkImport: createRateLimiter({ limit: 5, windowMs: 3600000, prefix: 'ratelimit:admission:bulk:' }, (req: AuthRequest) =>
    `admission:bulk:${req.user?.userId || req.ip}`
  ),
};

// Utility to get client identifier
export function getClientId(req: AuthRequest): string {
  // Priority: authenticated user > API key > IP
  if (req.user?.userId) return `user:${req.user.userId}`;
  if (req.headers['x-api-key']) return `apikey:${req.headers['x-api-key']}`;
  return `ip:${req.ip || 'unknown'}`;
}

// Skip rate limiting for health checks
export function skipHealthCheck(req: Request): boolean {
  return ['/health', '/ready', '/api/health', '/api/ready'].includes(req.path);
}
