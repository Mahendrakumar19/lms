import pg from 'pg';
import dotenv from 'dotenv';
import { AsyncLocalStorage } from 'node:async_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { requestTiming, timed } from './requestTiming';

dotenv.config();

const { Pool } = pg;

export const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'twelve_edu',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
  max: parseInt(process.env.DB_POOL_MAX || '50'),
  min: parseInt(process.env.DB_POOL_MIN || '5'),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  statement_timeout: 30000,
  query_timeout: 30000,
  application_name: 'twelve-edu-api',
  onConnect: async client => { await client.query('SET TIME ZONE UTC'); },
});

pool.on('error', (err) => {
  // pg removes the failed idle connection. Other clients can reconnect after a database failover.
  console.error('[DB] Unexpected error on idle client', err);
});

const reservedClient = new AsyncLocalStorage<pg.PoolClient>();

export class DatabaseCheckoutError extends Error {
  constructor(readonly cause: unknown) {
    super('Database connection unavailable');
  }
}

/** Reuse one checkout for a short sequence of awaited database operations. */
export async function withDatabaseConnection<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  let client: pg.PoolClient;
  signal?.throwIfAborted();
  try {
    client = await timed('dbPoolWait', () => pool.connect());
  } catch {
    // No authentication query or transaction has run, so a single checkout retry is safe.
    await timed('dbCheckoutRetryDelay', () => sleep(100 + Math.floor(Math.random() * 150), undefined, { signal }));
    try {
      client = await timed('dbPoolWait', () => pool.connect());
    } catch (error) {
      throw new DatabaseCheckoutError(error);
    }
  }
  try {
    signal?.throwIfAborted();
    return await reservedClient.run(client, work);
  } finally {
    client.release();
  }
}

// Health check
export async function healthCheck(): Promise<boolean> {
  try {
    const client = await pool.connect();
    try {
      await client.query('SELECT 1');
      return true;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error('[DB] Health check failed:', err);
    return false;
  }
}

// Graceful shutdown
export async function closePool(): Promise<void> {
  await pool.end();
  console.log('[DB] Connection pool closed');
}

// Transaction helper
export async function withTransaction<T>(
  callback: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  const reserved = reservedClient.getStore();
  const client = reserved ?? await timed('dbPoolWait', () => pool.connect());
  try {
    await timed('dbBegin', () => client.query('BEGIN'));
    const result = await callback(client);
    await timed('dbCommit', () => client.query('COMMIT'));
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    if (!reserved) client.release();
  }
}

// Query helpers with retry logic
export async function query<T = any>(
  sql: string,
  params?: any[],
  retries = 3
): Promise<T[]> {
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const result = await measuredQuery(sql, params);
      return result.rows as T[];
    } catch (err: any) {
      lastError = err;

      // Don't retry on syntax errors or constraint violations
      if (err.code === '42601' || err.code === '23505' || err.code === '23503') {
        throw err;
      }

      if (attempt < retries) {
        await new Promise(resolve => setTimeout(resolve, 100 * attempt));
      }
    }
  }

  throw lastError;
}

export async function queryOne<T = any>(
  sql: string,
  params?: any[]
): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows[0] || null;
}

export async function execute(
  sql: string,
  params?: any[]
): Promise<pg.QueryResult> {
  return measuredQuery(sql, params);
}

async function measuredQuery(sql: string, params?: any[]) {
  const reserved = reservedClient.getStore();
  if (reserved) return timed('dbStandalone', () => reserved.query(sql, params));
  if (!requestTiming.getStore()) return pool.query(sql, params);
  const client = await timed('dbPoolWait', () => pool.connect());
  try {
    return await timed('dbStandalone', () => client.query(sql, params));
  } finally {
    client.release();
  }
}

// Pagination helper
export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function paginate<T = any>(
  baseSql: string,
  countSql: string,
  params: any[],
  page = 1,
  pageSize = 20
): Promise<PaginatedResult<T>> {
  const offset = (page - 1) * pageSize;

  const [data, countResult] = await Promise.all([
    query<T>(`${baseSql} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, pageSize, offset]),
    queryOne<{ total: string }>(countSql, params)
  ]);

  const total = parseInt(countResult?.total || '0', 10);

  return {
    data,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize)
  };
}
