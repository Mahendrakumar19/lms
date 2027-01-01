import Redis, { RedisOptions } from 'ioredis';
import dotenv from 'dotenv';

dotenv.config();

// Use ioredis with lazy connection
const connectionOptions: RedisOptions = {
  maxRetriesPerRequest: null,
  enableOfflineQueue: false,
  retryStrategy: (times) => {
    if (!process.env.REDIS_URL && !process.env.REDIS_HOST && process.env.NODE_ENV === 'production') {
      return null;
    }
    if (times > 10) return null; // Stop retrying
    return Math.min(times * 100, 3000);
  },
  enableReadyCheck: true,
  lazyConnect: true,
  connectionName: 'twelve-edu-api',
  // Connection pool settings
  family: 4,
  keepAlive: 30000,
  noDelay: true,
};

const rawRedisUrl = process.env.REDIS_URL?.trim();
const normalizedRedisUrl = rawRedisUrl?.includes('upstash.io')
  ? rawRedisUrl.replace(/^redis:\/\//, 'rediss://')
  : rawRedisUrl;

export const redis = normalizedRedisUrl
  ? new Redis(normalizedRedisUrl, {
      ...connectionOptions,
      tls: normalizedRedisUrl.startsWith('rediss://') ? {} : undefined,
    })
  : new Redis({
    ...connectionOptions,
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379'),
    password: process.env.REDIS_PASSWORD || undefined,
    db: parseInt(process.env.REDIS_DB || '0'),
  });

// Connection event handlers
redis.on('connect', () => {
  console.log('[Redis] Connected');
});

redis.on('ready', () => {
  console.log('[Redis] Ready');
});

redis.on('error', (err) => {
  console.error('[Redis] Error:', err.message);
});

redis.on('close', () => {
  console.warn('[Redis] Connection closed');
});

redis.on('reconnecting', () => {
  console.log('[Redis] Reconnecting...');
});

const isRedisConfigured = Boolean(
  process.env.REDIS_URL ||
  (process.env.REDIS_HOST && !['localhost', '127.0.0.1'].includes(process.env.REDIS_HOST)) ||
  process.env.NODE_ENV !== 'production'
);

// Initialize connection
export async function initRedis(): Promise<void> {
  if (!isRedisConfigured) {
    console.warn('[Redis] Disabled (no REDIS_URL or external REDIS_HOST configured)');
    return;
  }
  try {
    await redis.connect();
    console.log('[Redis] Initialized successfully');
  } catch (err) {
    console.error('[Redis] Failed to initialize:', err);
    throw err;
  }
}

// Graceful shutdown
export async function closeRedis(): Promise<void> {
  await redis.quit();
  console.log('[Redis] Connection closed');
}

// ============================================
// SESSION MANAGEMENT
// ============================================

const SESSION_TTL = 86400; // 24 hours
const SESSION_PREFIX = 'session:';

const memorySessions = new Map<string, { data: any; expiresAt: number }>();

export async function setSession(sessionId: string, data: any, ttl = SESSION_TTL): Promise<void> {
  if (redis.status === 'ready') {
    try {
      await redis.setex(`${SESSION_PREFIX}${sessionId}`, ttl, JSON.stringify(data));
      return;
    } catch {}
  }
  memorySessions.set(sessionId, { data, expiresAt: Date.now() + ttl * 1000 });
}

export async function getSession(sessionId: string): Promise<any | null> {
  if (redis.status === 'ready') {
    try {
      const data = await redis.get(`${SESSION_PREFIX}${sessionId}`);
      return data ? JSON.parse(data) : null;
    } catch {}
  }
  const entry = memorySessions.get(sessionId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memorySessions.delete(sessionId);
    return null;
  }
  return entry.data;
}

export async function deleteSession(sessionId: string): Promise<void> {
  memorySessions.delete(sessionId);
  if (redis.status === 'ready') {
    try {
      await redis.del(`${SESSION_PREFIX}${sessionId}`);
    } catch {}
  }
}

export async function extendSession(sessionId: string, ttl = SESSION_TTL): Promise<void> {
  const entry = memorySessions.get(sessionId);
  if (entry) entry.expiresAt = Date.now() + ttl * 1000;
  if (redis.status === 'ready') {
    try {
      await redis.expire(`${SESSION_PREFIX}${sessionId}`, ttl);
    } catch {}
  }
}

// ============================================
// RATE LIMITING
// ============================================

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetTime: number;
  total: number;
}

export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  prefix = 'ratelimit:'
): Promise<RateLimitResult> {
  if (redis.status !== 'ready') {
    return {
      allowed: true,
      remaining: limit,
      resetTime: Date.now() + windowMs,
      total: 0,
    };
  }
  const fullKey = `${prefix}${key}`;
  const windowSec = Math.ceil(windowMs / 1000);

  const [current, ttl] = await redis.eval(`
    local count = redis.call('INCR', KEYS[1])
    local ttl = redis.call('PTTL', KEYS[1])
    if ttl < 0 then
      redis.call('PEXPIRE', KEYS[1], ARGV[1])
      ttl = tonumber(ARGV[1])
    end
    return {count, ttl}
  `, 1, fullKey, windowSec * 1000) as [number, number];
  const resetTime = Date.now() + ttl;

  return {
    allowed: current <= limit,
    remaining: Math.max(0, limit - current),
    resetTime,
    total: current
  };
}

// Sliding window rate limit (more accurate)
export async function checkRateLimitSliding(
  key: string,
  limit: number,
  windowMs: number,
  prefix = 'ratelimit:sliding:'
): Promise<RateLimitResult> {
  const fullKey = `${prefix}${key}`;
  const now = Date.now();
  const windowStart = now - windowMs;

  // Add current request
  await redis.zadd(fullKey, now, `${now}-${Math.random()}`);

  // Remove expired entries
  await redis.zremrangebyscore(fullKey, 0, windowStart);

  // Count current requests
  const count = await redis.zcard(fullKey);

  // Set expiry
  await redis.expire(fullKey, Math.ceil(windowMs / 1000) + 1);

  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    resetTime: now + windowMs,
    total: count
  };
}

// ============================================
// CACHING
// ============================================

export async function setCache(key: string, data: any, ttl = 300): Promise<void> {
  await redis.setex(`cache:${key}`, ttl, JSON.stringify(data));
}

export async function getCache<T = any>(key: string): Promise<T | null> {
  const data = await redis.get(`cache:${key}`);
  return data ? JSON.parse(data) : null;
}

export async function deleteCache(key: string): Promise<void> {
  await redis.del(`cache:${key}`);
}

export async function deleteCachePattern(pattern: string): Promise<number> {
  let cursor = '0';
  let deleted = 0;

  do {
    const [newCursor, keys] = await redis.scan(cursor, 'MATCH', `cache:${pattern}*`, 'COUNT', 100);
    cursor = newCursor;
    if (keys.length > 0) {
      deleted += await redis.del(...keys);
    }
  } while (cursor !== '0');

  return deleted;
}

// ============================================
// PROCTORING EVENTS (Pub/Sub)
// ============================================

const PROCTOR_CHANNEL = 'proctor:events';

export async function publishProctorEvent(event: any): Promise<void> {
  await redis.publish(PROCTOR_CHANNEL, JSON.stringify({
    ...event,
    timestamp: Date.now()
  }));
}

export function subscribeToProctorEvents(
  callback: (event: any) => void
): () => void {
  if (!process.env.REDIS_URL && !process.env.REDIS_HOST && process.env.NODE_ENV === 'production') {
    return () => {};
  }
  const subscriber = redis.duplicate();
  subscriber.subscribe(PROCTOR_CHANNEL).catch(() => {});

  subscriber.on('message', (channel, message) => {
    if (channel === PROCTOR_CHANNEL) {
      try {
        callback(JSON.parse(message));
      } catch (err) {
        console.error('[Redis] Failed to parse proctor event:', err);
      }
    }
  });

  return () => {
    subscriber.unsubscribe(PROCTOR_CHANNEL);
    subscriber.quit();
  };
}

// ============================================
// EXAM SUBMISSION QUEUE (using Redis lists)
// ============================================

const SUBMISSION_QUEUE = 'queue:exam-submissions';
const SUBMISSION_PROCESSING = 'queue:exam-submissions:processing';

export async function queueExamSubmission(data: any): Promise<string> {
  const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const job = { id: jobId, data, createdAt: Date.now(), attempts: 0 };

  await redis.lpush(SUBMISSION_QUEUE, JSON.stringify(job));
  return jobId;
}

export async function getNextSubmissionJob(): Promise<{ id: string; data: any } | null> {
  // Atomic move from queue to processing
  const jobJson = await redis.rpoplpush(SUBMISSION_QUEUE, SUBMISSION_PROCESSING);
  if (!jobJson) return null;

  const job = JSON.parse(jobJson);
  return { id: job.id, data: job.data };
}

export async function completeSubmissionJob(jobId: string): Promise<void> {
  // Remove from processing queue
  const jobs = await redis.lrange(SUBMISSION_PROCESSING, 0, -1);
  for (const jobJson of jobs) {
    const job = JSON.parse(jobJson);
    if (job.id === jobId) {
      await redis.lrem(SUBMISSION_PROCESSING, 1, jobJson);
      break;
    }
  }
}

export async function requeueSubmissionJob(jobId: string, maxAttempts = 3): Promise<void> {
  const jobs = await redis.lrange(SUBMISSION_PROCESSING, 0, -1);
  for (const jobJson of jobs) {
    const job = JSON.parse(jobJson);
    if (job.id === jobId) {
      await redis.lrem(SUBMISSION_PROCESSING, 1, jobJson);
      if (job.attempts < maxAttempts) {
        job.attempts++;
        await redis.lpush(SUBMISSION_QUEUE, JSON.stringify(job));
      }
      break;
    }
  }
}

export async function getQueueStats(): Promise<{ pending: number; processing: number }> {
  const [pending, processing] = await Promise.all([
    redis.llen(SUBMISSION_QUEUE),
    redis.llen(SUBMISSION_PROCESSING)
  ]);
  return { pending, processing };
}
