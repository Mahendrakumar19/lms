"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getQueueStats = exports.requeueSubmissionJob = exports.completeSubmissionJob = exports.getNextSubmissionJob = exports.queueExamSubmission = exports.subscribeToProctorEvents = exports.publishProctorEvent = exports.deleteCachePattern = exports.deleteCache = exports.getCache = exports.setCache = exports.checkRateLimitSliding = exports.checkRateLimit = exports.extendSession = exports.deleteSession = exports.getSession = exports.setSession = exports.closeRedis = exports.initRedis = exports.redis = void 0;
const ioredis_1 = __importDefault(require("ioredis"));
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
// Use ioredis with lazy connection
exports.redis = new ioredis_1.default({
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379'),
    password: process.env.REDIS_PASSWORD || undefined,
    db: parseInt(process.env.REDIS_DB || '0'),
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => {
        if (times > 10)
            return null; // Stop retrying
        return Math.min(times * 100, 3000);
    },
    enableReadyCheck: true,
    lazyConnect: true,
    connectionName: 'twelve-edu-api',
    // Connection pool settings
    family: 4,
    keepAlive: 30000,
    noDelay: true,
});
// Connection event handlers
exports.redis.on('connect', () => {
    console.log('[Redis] Connected');
});
exports.redis.on('ready', () => {
    console.log('[Redis] Ready');
});
exports.redis.on('error', (err) => {
    console.error('[Redis] Error:', err.message);
});
exports.redis.on('close', () => {
    console.warn('[Redis] Connection closed');
});
exports.redis.on('reconnecting', () => {
    console.log('[Redis] Reconnecting...');
});
// Initialize connection
async function initRedis() {
    try {
        await exports.redis.connect();
        console.log('[Redis] Initialized successfully');
    }
    catch (err) {
        console.error('[Redis] Failed to initialize:', err);
        throw err;
    }
}
exports.initRedis = initRedis;
// Graceful shutdown
async function closeRedis() {
    await exports.redis.quit();
    console.log('[Redis] Connection closed');
}
exports.closeRedis = closeRedis;
// ============================================
// SESSION MANAGEMENT
// ============================================
const SESSION_TTL = 86400; // 24 hours
const SESSION_PREFIX = 'session:';
async function setSession(sessionId, data, ttl = SESSION_TTL) {
    await exports.redis.setex(`${SESSION_PREFIX}${sessionId}`, ttl, JSON.stringify(data));
}
exports.setSession = setSession;
async function getSession(sessionId) {
    const data = await exports.redis.get(`${SESSION_PREFIX}${sessionId}`);
    return data ? JSON.parse(data) : null;
}
exports.getSession = getSession;
async function deleteSession(sessionId) {
    await exports.redis.del(`${SESSION_PREFIX}${sessionId}`);
}
exports.deleteSession = deleteSession;
async function extendSession(sessionId, ttl = SESSION_TTL) {
    await exports.redis.expire(`${SESSION_PREFIX}${sessionId}`, ttl);
}
exports.extendSession = extendSession;
async function checkRateLimit(key, limit, windowMs, prefix = 'ratelimit:') {
    const fullKey = `${prefix}${key}`;
    const windowSec = Math.ceil(windowMs / 1000);
    const current = await exports.redis.incr(fullKey);
    if (current === 1) {
        await exports.redis.expire(fullKey, windowSec);
    }
    const ttl = await exports.redis.ttl(fullKey);
    const resetTime = Date.now() + (ttl > 0 ? ttl * 1000 : windowMs);
    return {
        allowed: current <= limit,
        remaining: Math.max(0, limit - current),
        resetTime,
        total: current
    };
}
exports.checkRateLimit = checkRateLimit;
// Sliding window rate limit (more accurate)
async function checkRateLimitSliding(key, limit, windowMs, prefix = 'ratelimit:sliding:') {
    const fullKey = `${prefix}${key}`;
    const now = Date.now();
    const windowStart = now - windowMs;
    // Add current request
    await exports.redis.zadd(fullKey, now, `${now}-${Math.random()}`);
    // Remove expired entries
    await exports.redis.zremrangebyscore(fullKey, 0, windowStart);
    // Count current requests
    const count = await exports.redis.zcard(fullKey);
    // Set expiry
    await exports.redis.expire(fullKey, Math.ceil(windowMs / 1000) + 1);
    return {
        allowed: count <= limit,
        remaining: Math.max(0, limit - count),
        resetTime: now + windowMs,
        total: count
    };
}
exports.checkRateLimitSliding = checkRateLimitSliding;
// ============================================
// CACHING
// ============================================
async function setCache(key, data, ttl = 300) {
    await exports.redis.setex(`cache:${key}`, ttl, JSON.stringify(data));
}
exports.setCache = setCache;
async function getCache(key) {
    const data = await exports.redis.get(`cache:${key}`);
    return data ? JSON.parse(data) : null;
}
exports.getCache = getCache;
async function deleteCache(key) {
    await exports.redis.del(`cache:${key}`);
}
exports.deleteCache = deleteCache;
async function deleteCachePattern(pattern) {
    let cursor = '0';
    let deleted = 0;
    do {
        const [newCursor, keys] = await exports.redis.scan(cursor, 'MATCH', `cache:${pattern}*`, 'COUNT', 100);
        cursor = newCursor;
        if (keys.length > 0) {
            deleted += await exports.redis.del(...keys);
        }
    } while (cursor !== '0');
    return deleted;
}
exports.deleteCachePattern = deleteCachePattern;
// ============================================
// PROCTORING EVENTS (Pub/Sub)
// ============================================
const PROCTOR_CHANNEL = 'proctor:events';
async function publishProctorEvent(event) {
    await exports.redis.publish(PROCTOR_CHANNEL, JSON.stringify({
        ...event,
        timestamp: Date.now()
    }));
}
exports.publishProctorEvent = publishProctorEvent;
function subscribeToProctorEvents(callback) {
    const subscriber = exports.redis.duplicate();
    subscriber.subscribe(PROCTOR_CHANNEL);
    subscriber.on('message', (channel, message) => {
        if (channel === PROCTOR_CHANNEL) {
            try {
                callback(JSON.parse(message));
            }
            catch (err) {
                console.error('[Redis] Failed to parse proctor event:', err);
            }
        }
    });
    return () => {
        subscriber.unsubscribe(PROCTOR_CHANNEL);
        subscriber.quit();
    };
}
exports.subscribeToProctorEvents = subscribeToProctorEvents;
// ============================================
// EXAM SUBMISSION QUEUE (using Redis lists)
// ============================================
const SUBMISSION_QUEUE = 'queue:exam-submissions';
const SUBMISSION_PROCESSING = 'queue:exam-submissions:processing';
async function queueExamSubmission(data) {
    const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const job = { id: jobId, data, createdAt: Date.now(), attempts: 0 };
    await exports.redis.lpush(SUBMISSION_QUEUE, JSON.stringify(job));
    return jobId;
}
exports.queueExamSubmission = queueExamSubmission;
async function getNextSubmissionJob() {
    // Atomic move from queue to processing
    const jobJson = await exports.redis.rpoplpush(SUBMISSION_QUEUE, SUBMISSION_PROCESSING);
    if (!jobJson)
        return null;
    const job = JSON.parse(jobJson);
    return { id: job.id, data: job.data };
}
exports.getNextSubmissionJob = getNextSubmissionJob;
async function completeSubmissionJob(jobId) {
    // Remove from processing queue
    const jobs = await exports.redis.lrange(SUBMISSION_PROCESSING, 0, -1);
    for (const jobJson of jobs) {
        const job = JSON.parse(jobJson);
        if (job.id === jobId) {
            await exports.redis.lrem(SUBMISSION_PROCESSING, 1, jobJson);
            break;
        }
    }
}
exports.completeSubmissionJob = completeSubmissionJob;
async function requeueSubmissionJob(jobId, maxAttempts = 3) {
    const jobs = await exports.redis.lrange(SUBMISSION_PROCESSING, 0, -1);
    for (const jobJson of jobs) {
        const job = JSON.parse(jobJson);
        if (job.id === jobId) {
            await exports.redis.lrem(SUBMISSION_PROCESSING, 1, jobJson);
            if (job.attempts < maxAttempts) {
                job.attempts++;
                await exports.redis.lpush(SUBMISSION_QUEUE, JSON.stringify(job));
            }
            break;
        }
    }
}
exports.requeueSubmissionJob = requeueSubmissionJob;
async function getQueueStats() {
    const [pending, processing] = await Promise.all([
        exports.redis.llen(SUBMISSION_QUEUE),
        exports.redis.llen(SUBMISSION_PROCESSING)
    ]);
    return { pending, processing };
}
exports.getQueueStats = getQueueStats;
