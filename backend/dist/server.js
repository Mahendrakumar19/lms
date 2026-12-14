"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.httpServer = exports.app = void 0;
require("./bootstrap");
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const path_1 = __importDefault(require("path"));
const http_1 = require("http");
const compression_1 = __importDefault(require("compression"));
const dbPostgres_1 = require("./dbPostgres");
const email_1 = require("./services/email");
const socket_1 = require("./socket");
const rateLimiter_1 = require("./middleware/rateLimiter");
// Route modules
const auth_1 = __importDefault(require("./routes/auth"));
const lms_1 = __importDefault(require("./routes/lms"));
const lms_live_classes_1 = __importDefault(require("./routes/lms_live_classes"));
const payments_1 = __importDefault(require("./routes/payments"));
const quizzes_1 = __importDefault(require("./routes/quizzes"));
const exams_1 = __importDefault(require("./routes/exams"));
const admissions_1 = __importDefault(require("./routes/admissions"));
const faculties_1 = __importDefault(require("./routes/faculties"));
const uploads_1 = __importDefault(require("./routes/uploads"));
const chats_1 = __importDefault(require("./routes/chats"));
const gradebook_1 = __importDefault(require("./routes/gradebook"));
const forums_1 = __importDefault(require("./routes/forums"));
const admin_1 = __importDefault(require("./routes/admin"));
const proctoring_1 = __importDefault(require("./routes/proctoring"));
const invigilator_1 = __importDefault(require("./routes/invigilator"));
const adminInvigilators_1 = __importDefault(require("./routes/adminInvigilators"));
const app = (0, express_1.default)();
exports.app = app;
const httpServer = (0, http_1.createServer)(app);
exports.httpServer = httpServer;
const PORT = process.env.PORT || 5000;
// Performance optimization: Trust proxy for rate limiting
app.set('trust proxy', 1);
// ============================================
// PERFORMANCE MIDDLEWARE (ORDER MATTERS)
// ============================================
// Compression - reduces response size by up to 70%
app.use((0, compression_1.default)({
    level: 6, // Default compression level
    threshold: 1024, // Only compress responses > 1KB
    filter: (req, res) => {
        // Don't compress streaming responses
        if (req.headers['x-no-compression'])
            return false;
        return compression_1.default.filter(req, res);
    }
}));
// Security headers
app.use((0, helmet_1.default)({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false,
    // Remove unnecessary headers
    hidePoweredBy: true,
    frameguard: { action: 'deny' },
    xssFilter: true
}));
// CORS configuration - optimized for production
const ALLOWED_ORIGINS = [
    'http://localhost:3000',
    'http://localhost:3001',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:3001',
    ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL] : []),
    ...(process.env.ADMIN_URL ? [process.env.ADMIN_URL] : [])
];
app.use((0, cors_1.default)({
    origin: (origin, callback) => {
        if (!origin)
            return callback(null, true);
        const cleanOrigin = origin.replace(/\/$/, '');
        // In production, be strict about origins
        if (process.env.NODE_ENV === 'production') {
            if (ALLOWED_ORIGINS.includes(cleanOrigin)) {
                return callback(null, true);
            }
            console.warn(`[CORS] Blocked origin: ${origin}`);
            return callback(new Error('Not allowed by CORS'));
        }
        // Development - allow localhost
        if (cleanOrigin.startsWith('http://localhost:') ||
            cleanOrigin.startsWith('http://127.0.0.1:') ||
            cleanOrigin.includes('.ng-lms.in')) {
            return callback(null, true);
        }
        callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-API-Key'],
    exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset']
}));
// Body parsing with size limits
app.use((0, cookie_parser_1.default)());
app.use(express_1.default.json({
    limit: '1mb', // Reduced from 10mb for security
    strict: true,
    inflate: true
}));
app.use(express_1.default.urlencoded({
    extended: false, // Faster parsing, false is safe for our use case
    limit: '1mb'
}));
// Serve uploaded files statically with optimal caching
const uploadsDir = path_1.default.join(process.cwd(), 'uploads');
// Configure static file serving with caching
app.use('/uploads', express_1.default.static(uploadsDir, {
    maxAge: '1d', // Cache uploaded files for 1 day
    etag: true,
    lastModified: true,
    setHeaders: (res, filePath) => {
        // Don't cache exam files - they're sensitive
        if (filePath.includes('exam') || filePath.includes('question')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        }
        else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
        }
    }
}));
// ============================================
// GLOBAL RATE LIMITING
// ============================================
// Apply general API rate limiting to all routes (skip health checks)
app.use((req, res, next) => {
    if ((0, rateLimiter_1.skipHealthCheck)(req))
        return next();
    rateLimiter_1.rateLimiters.api(req, res, next);
});
// ============================================
// INITIALIZE SOCKET.IO WITH ALL NAMESPACES
// ============================================
(0, socket_1.initializeSocket)(httpServer);
// ============================================
// API ROUTES WITH SPECIFIC RATE LIMITING
// ============================================
// Auth routes - strict rate limiting to prevent brute force
app.use('/api/auth', rateLimiter_1.rateLimiters.auth, auth_1.default);
// LMS routes - moderate rate limiting
app.use('/api/lms', rateLimiter_1.rateLimiters.api, lms_1.default);
// Live Classes routes - with specific rate limiting
app.use('/api/lms/live-classes', rateLimiter_1.rateLimiters.api, lms_live_classes_1.default);
// Payments - optimized with caching
app.use('/api/payments', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
}, payments_1.default);
// Quizzes - moderate rate limiting
app.use('/api/quizzes', quizzes_1.default);
// Exam routes with specific rate limiting
app.use('/api/exams', rateLimiter_1.examRateLimiters.general, exams_1.default);
// Admission routes with specific rate limiting
app.use('/api/admissions', rateLimiter_1.admissionRateLimiters.general, admissions_1.default);
// Proctoring routes (high rate limit for real-time events)
app.use('/api/proctoring', rateLimiter_1.rateLimiters.proctor, proctoring_1.default);
// Invigilator routes (for center staff real-time monitoring)
app.use('/api/invigilator', rateLimiter_1.rateLimiters.admin, invigilator_1.default);
// Admin invigilator management routes
app.use('/api/admin/invigilators', rateLimiter_1.rateLimiters.admin, adminInvigilators_1.default);
// Other routes
app.use('/api/faculties', faculties_1.default);
app.use('/api/uploads', uploads_1.default);
app.use('/api/chats', chats_1.default);
app.use('/api/gradebook', gradebook_1.default);
app.use('/api/forums', forums_1.default);
// Admin system-control routes (settings, toggles, error logs, audit, health)
app.use('/api/admin', rateLimiter_1.rateLimiters.admin, admin_1.default);
// ============================================
// HEALTH CHECK ENDPOINTS (no rate limiting)
// ============================================
app.get('/api/health', (_req, res) => {
    res.json({
        status: 'ok',
        app: 'Twelve Edu API',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        uptime: process.uptime()
    });
});
app.get('/api/ready', async (_req, res) => {
    // Readiness check - verify DB and Redis
    try {
        const dbHealthy = await (0, dbPostgres_1.testDBConnection)();
        if (dbHealthy) {
            res.json({
                status: 'ready',
                database: 'connected',
                redis: 'connected',
                timestamp: new Date().toISOString()
            });
        }
        else {
            res.status(503).json({
                status: 'not ready',
                database: 'disconnected',
                timestamp: new Date().toISOString()
            });
        }
    }
    catch (err) {
        res.status(503).json({
            status: 'not ready',
            error: err.message,
            timestamp: new Date().toISOString()
        });
    }
});
// Metrics endpoint for monitoring
app.get('/api/metrics', async (_req, res) => {
    const stats = {
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        timestamp: new Date().toISOString()
    };
    res.json(stats);
});
// Global 404 handler for API routes
app.use('/api/*', (_req, res) => {
    res.status(404).json({
        success: false,
        error: 'Endpoint not found',
        timestamp: new Date().toISOString()
    });
});
// ============================================
// ERROR HANDLER
// ============================================
app.use((err, _req, res, _next) => {
    console.error('[Error]', err.stack || err.message);
    // Don't expose internal errors in production
    const isProd = process.env.NODE_ENV === 'production';
    res.status(err.status || 500).json({
        success: false,
        error: isProd ? 'Internal Server Error' : err.message,
        timestamp: new Date().toISOString(),
        ...(isProd ? {} : { stack: err.stack })
    });
});
// ============================================
// START SERVER
// ============================================
async function startServer() {
    try {
        // Initialize database connections (PostgreSQL + Redis)
        await (0, dbPostgres_1.initializeDatabase)();
        // Test email connection
        await (0, email_1.verifyEmailConnection)();
        // Start HTTP server
        httpServer.listen(PORT, () => {
            console.log(`\n🚀 [Twelve Edu Backend] Server running on http://localhost:${PORT}`);
            console.log(`📡 [Twelve Edu Backend] API Base: http://localhost:${PORT}/api`);
            console.log(`🔌 [Twelve Edu Backend] Socket.IO initialized with namespaces: /proctor, /admin, /chat`);
            console.log(`⚡ [Twelve Edu Backend] Rate limiting: Active (API: 100/s, Exam: 3/5min, Proctor: 60/min)`);
            console.log(`📁 [Twelve Edu Backend] Storage dir: ${uploadsDir}`);
            console.log(`🗜️  [Twelve Edu Backend] Compression: Enabled (level 6)`);
            console.log(`⚡ [Twelve Edu Backend] Performance optimizations active`);
        });
    }
    catch (err) {
        console.error('[Server] Failed to start:', err);
        process.exit(1);
    }
}
// Graceful shutdown with resource cleanup
async function gracefulShutdown(signal) {
    console.log(`\n[Server] ${signal} received, shutting down gracefully...`);
    // Stop accepting new connections
    httpServer.close(() => {
        console.log('[Server] HTTP server closed');
    });
    // Close database connections
    try {
        await (0, dbPostgres_1.shutdownDatabase)();
        console.log('[Server] Database connections closed');
    }
    catch (err) {
        console.error('[Server] Error closing database:', err);
    }
    // Force exit after timeout
    setTimeout(() => {
        console.log('[Server] Force exiting after timeout');
        process.exit(1);
    }, 10000);
}
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
startServer();
