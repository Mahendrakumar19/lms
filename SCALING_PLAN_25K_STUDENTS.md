# Scaling Plan: 25,000 Students Exam System

## Executive Summary

Current system: **JSON file-based storage** (single-threaded, in-memory) → **Target: 25,000 concurrent students** with camera proctoring

**Critical bottlenecks:**
1. JSON file I/O - synchronous, single-threaded, full file rewrite on every save
2. In-memory store - not shared across processes/containers
3. Face detection runs client-side only (no server validation)
4. No horizontal scaling capability
5. No connection pooling for concurrent requests

---

## Phase 1: Database Migration (Week 1-2) - **CRITICAL**

### 1.1 Migrate to PostgreSQL with Connection Pooling

```typescript
// New: backend/config/database.ts
import pg from 'pg';

export const pool = new pg.Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'twelve_edu',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
  max: 50,                    // Connection pool size
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  statement_timeout: 30000,
});

// Health check endpoint
export async function healthCheck() {
  const client = await pool.connect();
  try {
    await client.query('SELECT 1');
    return true;
  } finally {
    client.release();
  }
}
```

### 1.2 Schema Design for 25K Students

```sql
-- Core tables with proper indexing
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  mobile VARCHAR(20) UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(255),
  role VARCHAR(20) DEFAULT 'student',
  target_exam VARCHAR(100),
  is_active BOOLEAN DEFAULT true,
  is_email_verified BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  last_login_at TIMESTAMPTZ
);

CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_active ON users(is_active);

-- Courses/Exams
CREATE TABLE courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(255) NOT NULL,
  description TEXT,
  type VARCHAR(20) DEFAULT 'course',
  slug VARCHAR(100) UNIQUE,
  duration VARCHAR(50),
  fee VARCHAR(50),
  price DECIMAL(10,2),
  discounted_price DECIMAL(10,2),
  thumbnail_url TEXT,
  badge VARCHAR(50),
  is_published BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enrollments - critical for scale
CREATE TABLE enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
  payment_order_id VARCHAR(100),
  amount_paid DECIMAL(10,2) DEFAULT 0,
  status VARCHAR(20) DEFAULT 'ACTIVE',
  enrolled_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, course_id)
);

CREATE INDEX idx_enrollments_user ON enrollments(user_id);
CREATE INDEX idx_enrollments_course ON enrollments(course_id);
CREATE INDEX idx_enrollments_status ON enrollments(status);

-- Quizzes
CREATE TABLE quizzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  duration INTEGER DEFAULT 60,
  total_marks INTEGER DEFAULT 100,
  passing_marks INTEGER DEFAULT 40,
  sequence_number INTEGER DEFAULT 1,
  is_published BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_quizzes_course ON quizzes(course_id);

-- Questions
CREATE TABLE questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID REFERENCES quizzes(id) ON DELETE CASCADE,
  question_text TEXT NOT NULL,
  type VARCHAR(20) DEFAULT 'MCQ',
  options JSONB NOT NULL DEFAULT '[]',
  correct_answer INTEGER NOT NULL,
  explanation TEXT,
  marks INTEGER DEFAULT 1,
  order_index INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_questions_quiz ON questions(quiz_id);

-- Quiz Attempts - HIGH VOLUME TABLE
CREATE TABLE quiz_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  quiz_id UUID REFERENCES quizzes(id) ON DELETE CASCADE,
  course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
  score INTEGER DEFAULT 0,
  total_marks INTEGER DEFAULT 0,
  percentage INTEGER DEFAULT 0,
  passed BOOLEAN DEFAULT false,
  time_spent_seconds INTEGER DEFAULT 0,
  answers JSONB NOT NULL DEFAULT '[]',
  proctor_data JSONB,
  completed_at TIMESTAMPTZ DEFAULT NOW()
);

-- Critical indexes for 25K scale
CREATE INDEX idx_quiz_attempts_user ON quiz_attempts(user_id);
CREATE INDEX idx_quiz_attempts_quiz ON quiz_attempts(quiz_id);
CREATE INDEX idx_quiz_attempts_course ON quiz_attempts(course_id);
CREATE INDEX idx_quiz_attempts_completed ON quiz_attempts(completed_at DESC);
CREATE INDEX idx_quiz_attempts_user_quiz ON quiz_attempts(user_id, quiz_id);

-- Partition by month for quiz_attempts (PostgreSQL 12+)
-- ALTER TABLE quiz_attempts SET (autovacuum_enabled = true);
```

### 1.3 Redis for Session & Rate Limiting

```typescript
// backend/config/redis.ts
import Redis from 'ioredis';

export const redis = new Redis({
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379'),
  password: process.env.REDIS_PASSWORD,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 50, 2000),
  enableReadyCheck: true,
  lazyConnect: true,
  connectionName: 'twelve-edu-api',
});

// Session store
export async function setSession(sessionId: string, data: any, ttl = 86400) {
  await redis.setex(`session:${sessionId}`, ttl, JSON.stringify(data));
}

export async function getSession(sessionId: string) {
  const data = await redis.get(`session:${sessionId}`);
  return data ? JSON.parse(data) : null;
}

export async function deleteSession(sessionId: string) {
  await redis.del(`session:${sessionId}`);
}

// Rate limiting
export async function checkRateLimit(key: string, limit: number, windowMs: number) {
  const current = await redis.incr(`ratelimit:${key}`);
  if (current === 1) {
    await redis.pexpire(`ratelimit:${key}`, windowMs);
  }
  return { allowed: current <= limit, remaining: Math.max(0, limit - current), resetTime: Date.now() + windowMs };
}
```

---

## Phase 2: API Architecture (Week 2-3)

### 2.1 Horizontal Scaling with Load Balancer

```yaml
# docker-compose.scale.yml
version: '3.8'

services:
  nginx:
    image: nginx:alpine
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx.conf:/etc/nginx/nginx.conf:ro
    depends_on:
      - api-1
      - api-2
      - api-3

  api-1:
    build: ./backend
    environment:
      - NODE_ENV=production
      - WORKER_ID=1
      - DB_HOST=postgres
      - REDIS_HOST=redis
    deploy:
      resources:
        limits:
          cpus: '2'
          memory: 2G
    depends_on:
      - postgres
      - redis

  api-2:
    build: ./backend
    environment:
      - NODE_ENV=production
      - WORKER_ID=2
      - DB_HOST=postgres
      - REDIS_HOST=redis
    deploy:
      resources:
        limits:
          cpus: '2'
          memory: 2G

  api-3:
    build: ./backend
    environment:
      - NODE_ENV=production
      - WORKER_ID=3
      - DB_HOST=postgres
      - REDIS_HOST=redis
    deploy:
      resources:
        limits:
          cpus: '2'
          memory: 2G

  postgres:
    image: postgres:16
    environment:
      POSTGRES_DB: twelve_edu
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./init.sql:/docker-entrypoint-initdb.d/init.sql:ro
    deploy:
      resources:
        limits:
          cpus: '4'
          memory: 8G

  redis:
    image: redis:7-alpine
    command: redis-server --maxmemory 2gb --maxmemory-policy allkeys-lru
    volumes:
      - redis_data:/data
    deploy:
      resources:
        limits:
          cpus: '1'
          memory: 3G

volumes:
  postgres_data:
  redis_data:
```

### 2.2 Nginx Load Balancer Config

```nginx
# nginx.conf
upstream api_backend {
    least_conn;
    server api-1:5000 max_fails=3 fail_timeout=30s;
    server api-2:5000 max_fails=3 fail_timeout=30s;
    server api-3:5000 max_fails=3 fail_timeout=30s;
    keepalive 64;
}

server {
    listen 80;
    server_name api.twelveedu.com;

    # Rate limiting
    limit_req_zone $binary_remote_addr zone=api:10m rate=100r/s;
    limit_req_zone $binary_remote_addr zone=exam_submit:10m rate=10r/s;
    limit_req_zone $binary_remote_addr zone=proctor:10m rate=50r/s;

    # WebSocket for proctoring
    location /socket.io/ {
        proxy_pass http://api_backend;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 86400;
    }

    # Exam submit - stricter rate limit
    location /api/exams/modules/*/quiz/*/submit {
        limit_req zone=exam_submit burst=5 nodelay;
        proxy_pass http://api_backend;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # Proctoring data
    location /api/proctor/ {
        limit_req zone=proctor burst=20 nodelay;
        proxy_pass http://api_backend;
    }

    # General API
    location /api/ {
        limit_req zone=api burst=50 nodelay;
        proxy_pass http://api_backend;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header Host $host;
    }
}
```

### 2.3 API Optimizations

```typescript
// backend/middleware/rateLimiter.ts
import { redis, checkRateLimit } from '../config/redis';

export const rateLimiters = {
  // General API
  api: async (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || 'unknown';
    const { allowed, remaining, resetTime } = await checkRateLimit(`api:${ip}`, 100, 1000);
    
    res.setHeader('X-RateLimit-Limit', '100');
    res.setHeader('X-RateLimit-Remaining', remaining);
    res.setHeader('X-RateLimit-Reset', Math.ceil(resetTime / 1000));
    
    if (!allowed) {
      return res.status(429).json({ 
        success: false, 
        error: 'Too many requests',
        retryAfter: Math.ceil((resetTime - Date.now()) / 1000)
      });
    }
    next();
  },

  // Exam submission - very strict
  examSubmit: async (req: Request, res: Response, next: NextFunction) => {
    const userId = req.user?.userId || req.ip;
    const { allowed, remaining, resetTime } = await checkRateLimit(`exam:${userId}`, 3, 300000); // 3 per 5 min
    
    res.setHeader('X-RateLimit-Limit', '3');
    res.setHeader('X-RateLimit-Remaining', remaining);
    
    if (!allowed) {
      return res.status(429).json({ 
        success: false, 
        error: 'Too many exam submissions. Please wait before retrying.',
        retryAfter: Math.ceil((resetTime - Date.now()) / 1000)
      });
    }
    next();
  },

  // Proctoring updates - moderate
  proctor: async (req: Request, res: Response, next: NextFunction) => {
    const userId = req.user?.userId || req.ip;
    const { allowed, remaining } = await checkRateLimit(`proctor:${userId}`, 60, 60000); // 60/min
    
    if (!allowed) {
      return res.status(429).json({ success: false, error: 'Proctoring rate limit exceeded' });
    }
    next();
  }
};
```

---

## Phase 3: Proctoring System Overhaul (Week 3-4)

### 3.1 Server-Side Face Detection Validation

```typescript
// backend/services/proctoringService.ts
import { createCanvas, loadImage } from 'canvas';
import * as faceapi from 'face-api.js';

// Pre-load models at startup
let modelsLoaded = false;
async function loadModels() {
  if (modelsLoaded) return;
  await faceapi.nets.tinyFaceDetector.loadFromDisk('./models');
  await faceapi.nets.faceLandmark68Net.loadFromDisk('./models');
  modelsLoaded = true;
}

interface ProctorFrame {
  userId: string;
  attemptId: string;
  timestamp: number;
  imageData: string; // base64
  metadata: {
    width: number;
    height: number;
    facingMode: string;
  };
}

interface ProctorResult {
  faceDetected: boolean;
  faceCount: number;
  faceBox?: { x: number; y: number; width: number; height: number };
  landmarks?: any;
  violations: string[];
  confidence: number;
}

export async function analyzeProctorFrame(frame: ProctorFrame): Promise<ProctorResult> {
  await loadModels();
  
  const img = await loadImage(Buffer.from(frame.imageData, 'base64'));
  const canvas = createCanvas(img.width, img.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  
  const detection = await faceapi.detectSingleFace(canvas, new faceapi.TinyFaceDetectorOptions())
    .withFaceLandmarks();
  
  const violations: string[] = [];
  let faceDetected = false;
  let confidence = 0;
  let faceCount = 0;
  let faceBox = undefined;
  let landmarks = undefined;
  
  if (detection) {
    faceDetected = true;
    faceCount = 1;
    confidence = detection.detection.score;
    faceBox = {
      x: detection.detection.box.x,
      y: detection.detection.box.y,
      width: detection.detection.box.width,
      height: detection.detection.box.height
    };
    landmarks = detection.landmarks?.positions.map(p => ({ x: p.x, y: p.y }));
    
    // Check if face is too small (too far)
    const faceArea = faceBox.width * faceBox.height;
    const canvasArea = canvas.width * canvas.height;
    if (faceArea / canvasArea < 0.05) {
      violations.push('FACE_TOO_FAR');
    }
    
    // Check if face is centered
    const centerX = faceBox.x + faceBox.width / 2;
    const centerY = faceBox.y + faceBox.height / 2;
    if (Math.abs(centerX - canvas.width / 2) > canvas.width * 0.3) {
      violations.push('FACE_OFF_CENTER');
    }
  } else {
    violations.push('NO_FACE_DETECTED');
  }
  
  // Check for multiple faces (using full detector)
  const allDetections = await faceapi.detectAllFaces(canvas, new faceapi.TinyFaceDetectorOptions());
  if (allDetections.length > 1) {
    violations.push('MULTIPLE_FACES_DETECTED');
    faceCount = allDetections.length;
  }
  
  return { faceDetected, faceCount, faceBox, landmarks, violations, confidence };
}

// Store proctoring events
export async function logProctorEvent(data: {
  attemptId: string;
  userId: string;
  eventType: string;
  severity: 'info' | 'warning' | 'critical';
  details: any;
  timestamp: Date;
}) {
  // Write to database (async, non-blocking)
  // In production: use a message queue (BullMQ/RabbitMQ)
}
```

### 3.2 Real-time Proctoring WebSocket

```typescript
// backend/socket/proctorSocket.ts
import { Server, Socket } from 'socket.io';
import { verifyToken } from '../middleware/auth';
import { analyzeProctorFrame, logProctorEvent } from '../services/proctoringService';

const proctorNamespace = (io: Server) => {
  const proctorIo = io.of('/proctor');
  
  // Auth middleware for socket
  proctorIo.use(async (socket: Socket, next) => {
    const token = socket.handshake.auth.token || socket.handshake.query.token;
    if (!token) return next(new Error('Authentication required'));
    
    try {
      const decoded = verifyToken(token as string);
      socket.data.user = decoded;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });
  
  proctorIo.on('connection', (socket: Socket) => {
    const userId = socket.data.user.userId;
    const attemptId = socket.handshake.query.attemptId as string;
    
    // Join attempt room
    socket.join(`attempt:${attemptId}`);
    socket.join(`user:${userId}`);
    
    console.log(`Proctor connected: user=${userId}, attempt=${attemptId}`);
    
    // Handle frame analysis
    socket.on('frame', async (data: { imageData: string; metadata: any }, callback) => {
      try {
        const result = await analyzeProctorFrame({
          userId,
          attemptId,
          timestamp: Date.now(),
          imageData: data.imageData,
          metadata: data.metadata
        });
        
        // Log violations
        for (const violation of result.violations) {
          await logProctorEvent({
            attemptId,
            userId,
            eventType: violation,
            severity: violation === 'MULTIPLE_FACES_DETECTED' ? 'critical' : 'warning',
            details: result,
            timestamp: new Date()
          });
        }
        
        // Emit result back to client
        callback({ success: true, data: result });
        
        // Broadcast to admin monitoring (if any)
        proctorIo.to(`admin:exam:${attemptId}`).emit('violation', {
          userId,
          attemptId,
          violations: result.violations,
          timestamp: new Date()
        });
        
      } catch (err) {
        callback({ success: false, error: err.message });
      }
    });
    
    // Heartbeat
    socket.on('heartbeat', (_, callback) => {
      callback({ success: true, timestamp: Date.now() });
    });
    
    socket.on('disconnect', () => {
      console.log(`Proctor disconnected: user=${userId}, attempt=${attemptId}`);
    });
  });
};
```

### 3.3 Client-Side Proctoring (Optimized)

```typescript
// frontend/src/components/lms/QuizEngine.tsx - Key changes
// 1. Send frames via WebSocket instead of HTTP
// 2. Use requestAnimationFrame for efficient capture
// 3. Compress frames before sending

const useProctoring = (attemptId: string, userId: string) => {
  const [violationCount, setViolationCount] = useState(0);
  const [faceDetected, setFaceDetected] = useState(true);
  const socketRef = useRef<Socket | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameIntervalRef = useRef<NodeJS.Timeout | null>(null);
  
  useEffect(() => {
    // Initialize WebSocket
    socketRef.current = io('/proctor', {
      auth: { token: getAuthToken() },
      query: { attemptId }
    });
    
    socketRef.current.on('connect', () => {
      console.log('Proctor WebSocket connected');
    });
    
    socketRef.current.on('violation', (data) => {
      setViolationCount(prev => prev + 1);
      if (data.violations.includes('MULTIPLE_FACES_DETECTED')) {
        // Auto-submit immediately
        handleAutoSubmit('Multiple faces detected - exam terminated');
      }
    });
    
    // Start camera
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } })
      .then(stream => {
        if (videoRef.current) videoRef.current.srcObject = stream;
        startFrameCapture();
      });
    
    return () => {
      if (frameIntervalRef.current) clearInterval(frameIntervalRef.current);
      if (socketRef.current) socketRef.current.disconnect();
      if (videoRef.current?.srcObject) {
        (videoRef.current.srcObject as MediaStream).getTracks().forEach(t => t.stop());
      }
    };
  }, [attemptId]);
  
  const startFrameCapture = () => {
    frameIntervalRef.current = setInterval(async () => {
      if (!videoRef.current || !canvasRef.current) return;
      if (videoRef.current.readyState < 2) return;
      
      const canvas = canvasRef.current;
      const video = videoRef.current;
      canvas.width = 320; // Downscale for bandwidth
      canvas.height = 240;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(video, 0, 0, 320, 240);
      
      // Compress to JPEG base64
      const imageData = canvas.toDataURL('image/jpeg', 0.6).split(',')[1];
      
      // Send via WebSocket (non-blocking)
      socketRef.current?.emit('frame', {
        imageData,
        metadata: { width: 320, height: 240, facingMode: 'user' }
      });
    }, 2000); // Every 2 seconds
  };
  
  return { violationCount, faceDetected };
};
```

---

## Phase 4: Exam Submission Optimization (Week 4)

### 4.1 Async Processing with Message Queue

```typescript
// backend/services/examSubmissionQueue.ts
import Queue from 'bullmq';
import { redis } from '../config/redis';

const submissionQueue = new Queue('exam-submission', {
  connection: redis,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: 1000,
    removeOnFail: 500
  }
});

// Worker process (run separately)
submissionQueue.process('evaluate', async (job) => {
  const { attemptId, userId, answers, quizId, proctorData } = job.data;
  
  // Heavy evaluation logic here
  // 1. Fetch questions
  // 2. Calculate score
  // 3. Save to DB
  // 4. Update analytics
  // 5. Notify student (WebSocket/push)
  
  return { success: true, attemptId };
});

// API endpoint - fast response
router.post('/modules/:courseId/quiz/:quizId/submit', async (req, res) => {
  // Quick validation
  const attemptId = `att-${req.user.userId}-${quizId}-${Date.now()}`;
  
  // Queue for async processing
  await submissionQueue.add('evaluate', {
    attemptId,
    userId: req.user.userId,
    answers: req.body.answers,
    quizId,
    proctorData: req.body.proctorData,
    timeSpentSeconds: req.body.timeSpentSeconds
  });
  
  // Immediate response
  res.json({
    success: true,
    data: {
      attemptId,
      status: 'submitted',
      message: 'Your exam has been submitted. Results will be available shortly.'
    }
  });
});
```

### 4.2 Results Polling Endpoint

```typescript
// GET /api/exams/attempts/:attemptId/status
router.get('/attempts/:attemptId/status', authenticate, async (req, res) => {
  const attempt = await lmsDB.getQuizAttemptById(req.params.attemptId);
  
  if (!attempt) {
    return res.status(404).json({ success: false, error: 'Attempt not found' });
  }
  
  // Check ownership
  if (attempt.userId !== req.user.userId && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: 'Unauthorized' });
  }
  
  if (attempt.status === 'completed') {
    return res.json({
      success: true,
      data: {
        status: 'completed',
        result: attempt.result
      }
    });
  }
  
  return res.json({
    success: true,
    data: { status: attempt.status }
  });
});
```

---

## Phase 5: Frontend Optimizations (Week 4-5)

### 5.1 Code Splitting & Lazy Loading

```typescript
// frontend/src/app/student/exams/[id]/quiz/[quizId]/page.tsx
import { lazy, Suspense } from 'react';

// Lazy load heavy components
const QuizEngine = lazy(() => import('@/components/lms/QuizEngine').then(m => ({ default: m.default })));
const ProctorPanel = lazy(() => import('@/components/lms/ProctorPanel').then(m => ({ default: m.default })));

export default function QuizPage() {
  return (
    <Suspense fallback={<QuizLoadingSkeleton />}>
      <QuizEngine {...props} />
    </Suspense>
  );
}
```

### 5.2 Service Worker for Offline Support

```javascript
// public/sw.js - Cache exam assets for offline resilience
const CACHE_NAME = 'twelve-edu-exam-v1';
const EXAM_ASSETS = [
  '/student/exams',
  '/student/exams/',
  // Add all exam-related routes
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(EXAM_ASSETS))
  );
});

self.addEventListener('fetch', (event) => {
  // Network-first for API, cache-first for assets
  if (event.request.url.includes('/api/')) {
    event.respondWith(
      fetch(event.request).catch(() => caches.match(event.request))
    );
  } else {
    event.respondWith(
      caches.match(event.request).then(response => response || fetch(event.request))
    );
  }
});
```

### 5.3 Virtualized Question List

```typescript
// frontend/src/components/lms/QuestionPalette.tsx
import { FixedSizeGrid } from 'react-window';

function QuestionPalette({ questions, answers, currentIndex, onSelect }) {
  const Item = ({ index, style }) => (
    <div style={style}>
      <button
        onClick={() => onSelect(index)}
        className={`w-full h-12 rounded-lg font-semibold ${
          index === currentIndex ? 'bg-indigo-600 ring-2 ring-indigo-500' :
          answers[questions[index]?.id] !== undefined ? 'bg-emerald-600/20 border-emerald-500/30' :
          'bg-slate-800 border-slate-700'
        }`}
      >
        {index + 1}
      </button>
    </div>
  );
  
  return (
    <FixedSizeGrid
      columnCount={10}
      rowCount={Math.ceil(questions.length / 10)}
      columnWidth={40}
      rowHeight={40}
      width={420}
      height={Math.ceil(questions.length / 10) * 40}
    >
      {Item}
    </FixedSizeGrid>
  );
}
```

---

## Phase 6: Infrastructure & Monitoring (Week 5-6)

### 6.1 Kubernetes Deployment

```yaml
# k8s/api-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: twelve-edu-api
spec:
  replicas: 6
  selector:
    matchLabels:
      app: twelve-edu-api
  template:
    metadata:
      labels:
        app: twelve-edu-api
    spec:
      containers:
      - name: api
        image: twelve-edu/api:latest
        ports:
        - containerPort: 5000
        env:
        - name: NODE_ENV
          value: "production"
        - name: DB_HOST
          valueFrom:
            secretKeyRef:
              name: db-credentials
              key: host
        - name: REDIS_HOST
          value: "redis-master"
        resources:
          requests:
            memory: "1Gi"
            cpu: "500m"
          limits:
            memory: "2Gi"
            cpu: "2000m"
        livenessProbe:
          httpGet:
            path: /health
            port: 5000
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /ready
            port: 5000
          initialDelaySeconds: 5
          periodSeconds: 5
---
apiVersion: v1
kind: Service
metadata:
  name: twelve-edu-api
spec:
  selector:
    app: twelve-edu-api
  ports:
  - port: 80
    targetPort: 5000
  type: ClusterIP
```

### 6.2 HPA (Horizontal Pod Autoscaler)

```yaml
# k8s/hpa.yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: twelve-edu-api-hpa
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: twelve-edu-api
  minReplicas: 6
  maxReplicas: 30
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 70
  - type: Resource
    resource:
      name: memory
      target:
        type: Utilization
        averageUtilization: 80
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 300
      policies:
      - type: Percent
        value: 10
        periodSeconds: 60
    scaleUp:
      stabilizationWindowSeconds: 60
      policies:
      - type: Percent
        value: 50
        periodSeconds: 60
      - type: Pods
        value: 4
        periodSeconds: 60
      selectPolicy: Max
```

### 6.3 Monitoring & Alerting

```yaml
# prometheus/rules/exam-alerts.yml
groups:
- name: exam-alerts
  rules:
  - alert: HighExamSubmissionLatency
    expr: histogram_quantile(0.95, rate(exam_submission_duration_seconds_bucket[5m])) > 5
    for: 2m
    labels:
      severity: critical
    annotations:
      summary: "Exam submission latency > 5s (p95)"
      
  - alert: ProctoringFailureRate
    expr: rate(proctor_violations_total[5m]) / rate(proctor_frames_total[5m]) > 0.1
    for: 1m
    labels:
      severity: warning
    annotations:
      summary: "High proctoring failure rate detected"
      
  - alert: DatabaseConnectionPoolExhausted
    expr: pg_stat_activity_count / pg_settings_max_connections > 0.9
    for: 1m
    labels:
      severity: critical
    annotations:
      summary: "PostgreSQL connection pool near exhaustion"
      
  - alert: RedisMemoryHigh
    expr: redis_memory_used_bytes / redis_memory_max_bytes > 0.85
    for: 5m
    labels:
      severity: warning
    annotations:
      summary: "Redis memory usage > 85%"
```

---

## Phase 7: Load Testing & Validation (Week 6)

### 7.1 k6 Load Test Script

```javascript
// load-test/exam-flow.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const errorRate = new Rate('errors');
const submitDuration = new Trend('exam_submit_duration');
const proctorDuration = new Trend('proctor_frame_duration');

export const options = {
  stages: [
    { duration: '5m', target: 100 },   // Ramp up
    { duration: '10m', target: 500 },  // Steady state
    { duration: '5m', target: 1000 },  // Peak
    { duration: '10m', target: 2500 }, // Target: 2500 concurrent (simulates 25K with think time)
    { duration: '5m', target: 0 },     // Ramp down
  ],
  thresholds: {
    http_req_duration: ['p(95)<3000'],
    http_req_failed: ['rate<0.01'],
    errors: ['rate<0.05'],
    exam_submit_duration: ['p(95)<5000'],
  },
};

const BASE_URL = 'https://api.twelveedu.com';
const EXAM_ID = 'course-ai-agentic-mastery';
const QUIZ_ID = 'quiz-ai-m1';

export default function() {
  // 1. Login
  const loginRes = http.post(`${BASE_URL}/api/auth/login`, JSON.stringify({
    email: `student${__VU}@test.com`,
    password: 'Test@123456'
  }), { headers: { 'Content-Type': 'application/json' } });
  
  check(loginRes, { 'login successful': (r) => r.status === 200 });
  const token = loginRes.json('data.accessToken');
  
  const headers = { 
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };
  
  // 2. Get quiz
  const quizRes = http.get(`${BASE_URL}/api/exams/modules/${EXAM_ID}/quiz/${QUIZ_ID}`, { headers });
  check(quizRes, { 'quiz loaded': (r) => r.status === 200 });
  
  const questions = quizRes.json('data.quiz.questions');
  
  // 3. Simulate answering questions
  const answers = {};
  questions.forEach((q, i) => {
    answers[q.id] = Math.floor(Math.random() * q.options.length);
    if (i % 5 === 0) sleep(0.5); // Think time
  });
  
  // 4. Simulate proctor frames (every 2 seconds for exam duration)
  const examDuration = quizRes.json('data.quiz.duration') * 60; // seconds
  const frameInterval = 2000; // ms
  
  for (let elapsed = 0; elapsed < Math.min(examDuration * 1000, 300000); elapsed += frameInterval) {
    const frameStart = Date.now();
    const frameRes = http.post(`${BASE_URL}/api/proctor/frame`, JSON.stringify({
      attemptId: `att-${__VU}-${QUIZ_ID}-${Date.now()}`,
      imageData: generateMockFrame(),
      metadata: { width: 320, height: 240 }
    }), { headers });
    
    proctorDuration.add(Date.now() - frameStart);
    check(frameRes, { 'frame accepted': (r) => r.status === 200 });
    sleep(frameInterval / 1000);
  }
  
  // 5. Submit exam
  const submitStart = Date.now();
  const submitRes = http.post(`${BASE_URL}/api/exams/modules/${EXAM_ID}/quiz/${QUIZ_ID}/submit`, JSON.stringify({
    answers,
    timeSpentSeconds: examDuration,
    proctorData: { violationCount: 0, autoSubmitted: false }
  }), { headers });
  
  submitDuration.add(Date.now() - submitStart);
  check(submitRes, { 'submit successful': (r) => r.status === 200 });
  errorRate.add(submitRes.status !== 200);
  
  sleep(1);
}

function generateMockFrame() {
  // Generate a small base64 JPEG for testing
  return 'mock-frame-data';
}
```

---

## Resource Requirements for 25,000 Students

| Component | Specification | Qty | Est. Monthly Cost (AWS) |
|-----------|--------------|-----|------------------------|
| **API Servers** | c6i.2xlarge (8 vCPU, 16GB) | 6-30 (auto-scaled) | $1,200 - $6,000 |
| **PostgreSQL** | db.r6g.4xlarge (16 vCPU, 128GB) | 1 Primary + 2 Read Replicas | $3,500 |
| **Redis** | cache.r6g.2xlarge (8 vCPU, 64GB) | 1 Cluster (3 shards) | $1,800 |
| **Load Balancer** | ALB | 1 | $50 |
| **Storage** | EBS gp3 2TB | 1 | $200 |
| **CDN** | CloudFront | - | $100 |
| **Monitoring** | CloudWatch + DataDog | - | $300 |
| **Total** | | | **$7,150 - $12,000/month** |

---

## Implementation Priority Order

1. **Week 1-2**: PostgreSQL migration + Schema + Redis (Foundation)
2. **Week 2-3**: Horizontal API scaling + Nginx + Rate limiting
3. **Week 3-4**: Server-side proctoring + WebSocket + Message queue
4. **Week 4**: Async exam submission + Results polling
5. **Week 4-5**: Frontend optimizations (code splitting, virtualization, SW)
6. **Week 5-6**: Kubernetes + HPA + Monitoring
7. **Week 6**: Load testing + Tuning + Documentation

---

## Risk Mitigation

| Risk | Impact | Mitigation |
|------|--------|------------|
| DB connection exhaustion | Critical | PgBouncer, connection pooling, read replicas |
| Proctoring false positives | High | Tunable thresholds, human review queue |
| Network latency for 25K | High | CDN, edge locations, WebSocket compression |
| Exam submission spikes | Critical | Queue-based async processing, rate limiting |
| Data loss | Critical | Automated backups, point-in-time recovery, multi-AZ |

---

## Quick Wins (Can do THIS WEEK)

1. **Add Redis** for sessions + rate limiting (2 hours)
2. **Enable PostgreSQL** with connection pooling (4 hours)
3. **Add Nginx** load balancer config (1 hour)
4. **Implement async submission** with BullMQ (3 hours)
5. **Add health checks** + basic monitoring (2 hours)
6. **Frontend: lazy load QuizEngine** (1 hour)

These 6 items alone will handle ~5,000 concurrent students.