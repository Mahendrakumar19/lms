"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.paginate = exports.execute = exports.queryOne = exports.query = exports.withTransaction = exports.closePool = exports.healthCheck = exports.pool = void 0;
const pg_1 = __importDefault(require("pg"));
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
const { Pool } = pg_1.default;
exports.pool = new Pool({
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
});
// Connection event handlers
exports.pool.on('connect', (client) => {
    client.query('SET TIME ZONE UTC');
});
exports.pool.on('error', (err, client) => {
    console.error('[DB] Unexpected error on idle client', err);
    process.exit(-1);
});
// Health check
async function healthCheck() {
    try {
        const client = await exports.pool.connect();
        try {
            await client.query('SELECT 1');
            return true;
        }
        finally {
            client.release();
        }
    }
    catch (err) {
        console.error('[DB] Health check failed:', err);
        return false;
    }
}
exports.healthCheck = healthCheck;
// Graceful shutdown
async function closePool() {
    await exports.pool.end();
    console.log('[DB] Connection pool closed');
}
exports.closePool = closePool;
// Transaction helper
async function withTransaction(callback) {
    const client = await exports.pool.connect();
    try {
        await client.query('BEGIN');
        const result = await callback(client);
        await client.query('COMMIT');
        return result;
    }
    catch (err) {
        await client.query('ROLLBACK');
        throw err;
    }
    finally {
        client.release();
    }
}
exports.withTransaction = withTransaction;
// Query helpers with retry logic
async function query(sql, params, retries = 3) {
    let lastError = null;
    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            const result = await exports.pool.query(sql, params);
            return result.rows;
        }
        catch (err) {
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
exports.query = query;
async function queryOne(sql, params) {
    const rows = await query(sql, params);
    return rows[0] || null;
}
exports.queryOne = queryOne;
async function execute(sql, params) {
    return exports.pool.query(sql, params);
}
exports.execute = execute;
async function paginate(baseSql, countSql, params, page = 1, pageSize = 20) {
    const offset = (page - 1) * pageSize;
    const [data, countResult] = await Promise.all([
        query(`${baseSql} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, pageSize, offset]),
        queryOne(countSql, params)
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
exports.paginate = paginate;
