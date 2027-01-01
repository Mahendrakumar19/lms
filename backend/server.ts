import './bootstrap';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import path from 'path';
import { createServer } from 'http';
import compression from 'compression';
import { initializeDatabase, shutdownDatabase, testDBConnection } from './dbPostgres';
import { seedDatabase } from './scripts/seed';
import { verifyEmailConnection } from './services/email';
import { redis } from './config/redis';
import { pool } from './config/database';
import { initializeSocket } from './socket';
import { generalApiRateLimit, rateLimiters, skipHealthCheck } from './middleware/rateLimiter';
import { createExamBodyParser, createExamIntake } from './middleware/examIntake';

// Route modules
import authRouter from './routes/auth';
import lmsRouter from './routes/lms';
import lmsLiveClassesRouter from './routes/lms_live_classes';
import paymentsRouter from './routes/payments';
import quizzesRouter from './routes/quizzes';
import examsRouter from './routes/exams';
import examBuilderRouter from './routes/examBuilder';
import integrationsRouter, { workWebhookQueue } from './routes/integrations';
import publicApiV1Router from './routes/publicApiV1';
import dripRouter from './routes/drip';
import onboardingRouter from './routes/onboarding';
import codingRouter from './routes/coding';
import admissionsRouter from './routes/admissions';
import facultiesRouter from './routes/faculties';
import uploadsRouter from './routes/uploads';
import chatsRouter from './routes/chats';
import gradebookRouter from './routes/gradebook';
import forumsRouter from './routes/forums';
import adminRouter from './routes/admin';
import proctoringRouter from './routes/proctoring';
import invigilatorRouter from './routes/invigilator';
import adminInvigilatorsRouter from './routes/adminInvigilators';
import plansRouter from './routes/plans';

const app = express();
const httpServer = createServer(app);
const PORT = process.env.PORT || 5000;

// Performance optimization: Trust proxy for rate limiting
app.set('trust proxy', 1);

// ============================================
// PERFORMANCE MIDDLEWARE (ORDER MATTERS)
// ============================================

// Compression - reduces response size by up to 70%
app.use(compression({
  level: 6, // Default compression level
  threshold: 1024, // Only compress responses > 1KB
  filter: (req, res) => {
    // Don't compress streaming responses
    if (req.headers['x-no-compression']) return false;
    return compression.filter(req, res);
  }
}));

// Security headers
app.use(helmet({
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

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);

    const cleanOrigin = origin.replace(/\/$/, '');

    if (cleanOrigin === 'https://twelvelms.vercel.app') {
      return callback(null, true);
    }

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
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-API-Key'],
  exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset']
}));

// Body parsing with size limits
app.use(cookieParser());
const jsonBodyLimit = 1024 * 1024;
app.use(createExamBodyParser(express.json({
  limit: jsonBodyLimit,
  strict: true,
  inflate: true,
  // The webhook signature covers the exact bytes sent, so keep them for that route only
  verify: (req: any, _res, buf) => {
    if (req.originalUrl?.split('?')[0] === '/api/payments/webhook') req.rawBody = Buffer.from(buf);
  }
}), jsonBodyLimit));
app.use(express.urlencoded({
  extended: false, // Faster parsing, false is safe for our use case
  limit: '1mb'
}));

// Serve uploaded files statically with optimal caching
const uploadsDir = path.join(process.cwd(), 'uploads');

// Configure static file serving with caching
app.use('/uploads', express.static(uploadsDir, {
  maxAge: '1d', // Cache uploaded files for 1 day
  etag: true,
  lastModified: true,
  setHeaders: (res, filePath) => {
    // Inline previews share the LMS origin. Serve other formats as downloads.
    if (!/\.(?:avif|bmp|gif|ico|jpe?g|png|webp|m4a|mp3|ogg|wav|mov|mp4|webm|pdf)$/i.test(filePath)) {
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', 'attachment');
    }
    // Don't cache exam files - they're sensitive
    if (filePath.includes('exam') || filePath.includes('question')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=86400');
    }
  }
}));

// ============================================
// GLOBAL RATE LIMITING
// ============================================
app.use(createExamIntake(undefined, undefined, pool.options.max * 4));
// Apply general API rate limiting to all routes (skip health checks)
app.use((req, res, next) => {
  if (skipHealthCheck(req)) return next();
  generalApiRateLimit(req, res, next);
});

// ============================================
// INITIALIZE SOCKET.IO WITH ALL NAMESPACES
// ============================================
initializeSocket(httpServer);

// ============================================
// API ROUTES WITH SPECIFIC RATE LIMITING
// ============================================
// Auth routes - strict rate limiting to prevent brute force
app.use('/api/auth', rateLimiters.auth, authRouter);

// These routers already use the global general limit.
app.use('/api/lms/drip', dripRouter);
app.use('/api/onboarding', onboardingRouter);
app.use('/api/coding', codingRouter);
app.use('/api/lms', lmsRouter);

// Live Classes routes - with specific rate limiting
// The router's own paths start with /live-classes; the second mount keeps the older doubled address working.
app.use('/api/lms', lmsLiveClassesRouter);
app.use('/api/lms/live-classes', lmsLiveClassesRouter);

// Payments - optimized with caching
app.use('/api/payments', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
}, paymentsRouter);

// Quizzes - moderate rate limiting
app.use('/api/quizzes', quizzesRouter);

// Exam routes with specific rate limiting
app.use('/api/exams/builder', examBuilderRouter);
app.use('/api/integrations', integrationsRouter);
app.use('/api/v1', publicApiV1Router);
app.use('/api/exams', examsRouter);

// Admission routes with specific rate limiting
app.use('/api/admissions', admissionsRouter);

// Proctoring routes (high rate limit for real-time events)
app.use('/api/proctoring', rateLimiters.proctor, proctoringRouter);

// Invigilator routes (for center staff real-time monitoring)
app.use('/api/invigilator', rateLimiters.admin, invigilatorRouter);

// Admin invigilator management routes
app.use('/api/admin/invigilators', rateLimiters.admin, adminInvigilatorsRouter);

// Other routes
app.use('/api/faculties', facultiesRouter);
app.use('/api/uploads', uploadsRouter);
app.use('/api/chats', chatsRouter);
app.use('/api/gradebook', gradebookRouter);
app.use('/api/forums', forumsRouter);

// Plans & Role-Based Access Control
app.use('/api/plans', plansRouter);

// Admin system-control routes (settings, toggles, error logs, audit, health)
app.use('/api/admin', rateLimiters.admin, adminRouter);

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
    const dbHealthy = await testDBConnection();
    const redisHealthy = redis.status === 'ready';
    const ready = dbHealthy && (redisHealthy || process.env.NODE_ENV !== 'production');
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'not ready',
      database: dbHealthy ? 'connected' : 'disconnected',
      redis: redisHealthy ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString()
    });
  } catch {
    res.status(503).json({
      status: 'not ready',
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
// ============================================
// SWAGGER UI & OPENAPI DOCS
// ============================================
const openApiSpec = {
  openapi: '3.0.0',
  info: {
    title: 'NG-LMS API',
    version: '1.0.0',
    description: 'Interactive API documentation & health checks for NG-LMS.',
  },
  servers: [{ url: '/api', description: 'API Base' }],
  paths: {
    '/health': { get: { summary: 'Health Check', responses: { '200': { description: 'OK' } } } },
    '/ready': { get: { summary: 'Readiness Check', responses: { '200': { description: 'Ready' } } } },
    '/auth/login': {
      post: {
        summary: 'User Login',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  email: { type: 'string', example: 'admin@twelveedu.com' },
                  password: { type: 'string', example: 'Admin@123456' },
                },
              },
            },
          },
        },
        responses: { '200': { description: 'JWT & User' } },
      },
    },
    '/lms/courses': { get: { summary: 'List Public Courses', responses: { '200': { description: 'Courses list' } } } },
    '/plans': { get: { summary: 'List Active Plans & Feature Catalog', responses: { '200': { description: 'Plans list' } } } },
    '/exams/modules': { get: { summary: 'List Isolated Exam Modules', responses: { '200': { description: 'Exam modules' } } } },
  },
};

app.get('/api/docs.json', (_req, res) => {
  res.json(openApiSpec);
});

app.get('/api/docs', (_req, res) => {
  res.setHeader('Content-Security-Policy', "default-src * 'unsafe-inline' 'unsafe-eval' data: blob:;");
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>NG-LMS API Docs (Swagger UI)</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.onload = () => {
      SwaggerUIBundle({ url: '/api/docs.json', dom_id: '#swagger-ui' });
    };
  </script>
</body>
</html>`);
});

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
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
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
    await initializeDatabase();
    await seedDatabase().catch((e) => console.warn('[Seed] Skipped:', e?.message || e));

    // Test email connection
    await verifyEmailConnection();
    if (process.env.WEBHOOK_ALLOWED_ORIGINS?.trim()) {
      let running = false;
      setInterval(async () => {
        if (running) return;
        running = true;
        try { await workWebhookQueue(); }
        catch (error) { console.error('[Webhook] Queue poll failed:', error); }
        finally { running = false; }
      }, 5000).unref();
    }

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
  } catch (err) {
    console.error('[Server] Failed to start:', err);
    process.exit(1);
  }
}

// Graceful shutdown with resource cleanup
async function gracefulShutdown(signal: string) {
  console.log(`\n[Server] ${signal} received, shutting down gracefully...`);

  // Stop accepting new connections
  httpServer.close(() => {
    console.log('[Server] HTTP server closed');
  });

  // Close database connections
  try {
    await shutdownDatabase();
    console.log('[Server] Database connections closed');
  } catch (err) {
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

export { app, httpServer };
