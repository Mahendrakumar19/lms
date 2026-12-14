import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { verifyAccessToken } from '../services/jwt';
import { analyzeProctorFrame, createProctorSession, getProctorSession, updateProctorSession, incrementViolations, endProctorSession } from '../services/proctoringService';
import { publishProctorEvent, subscribeToProctorEvents } from '../config/redis';

let io: Server | null = null;

export function initializeSocket(server: HttpServer): Server {
  io = new Server(server, {
    cors: {
      origin: process.env.FRONTEND_URL || 'http://localhost:3000',
      methods: ['GET', 'POST'],
      credentials: true
    },
    pingTimeout: 60000,
    pingInterval: 25000,
    maxHttpBufferSize: 10 * 1024 * 1024, // 10MB for image frames
    transports: ['websocket', 'polling']
  });

  // Global middleware for authentication
  io.use(async (socket: Socket, next) => {
    try {
      const token = socket.handshake.auth.token || socket.handshake.query.token;

      if (!token) {
        return next(new Error('Authentication required'));
      }

      const decoded = verifyAccessToken(token as string);
      socket.data.user = decoded;
      next();
    } catch (err) {
      next(new Error('Invalid token'));
    }
  });

  // Main namespace
  io.on('connection', (socket: Socket) => {
    const userId = socket.data.user.userId;
    const userRole = socket.data.user.role;

    console.log(`[Socket] User connected: ${userId} (${userRole})`);

    // Join user room for personal notifications
    socket.join(`user:${userId}`);

    // Join role room
    socket.join(`role:${userRole}`);

    // Handle disconnection
    socket.on('disconnect', (reason) => {
      console.log(`[Socket] User disconnected: ${userId} - ${reason}`);
    });

    // Heartbeat
    socket.on('ping', (callback) => {
      callback({ pong: true, timestamp: Date.now() });
    });
  });

  // Proctoring namespace
  const proctorIo = io.of('/proctor');

  proctorIo.use(async (socket: Socket, next) => {
    try {
      const token = socket.handshake.auth.token || socket.handshake.query.token;
      const attemptId = socket.handshake.query.attemptId as string;

      if (!token) {
        return next(new Error('Authentication required'));
      }

      if (!attemptId) {
        return next(new Error('Attempt ID required'));
      }

      const decoded = verifyAccessToken(token as string);
      socket.data.user = decoded;
      socket.data.attemptId = attemptId;
      next();
    } catch (err) {
      next(new Error('Invalid token'));
    }
  });

  proctorIo.on('connection', (socket: Socket) => {
    const userId = socket.data.user.userId;
    const attemptId = socket.data.attemptId;
    const userRole = socket.data.user.role;

    console.log(`[Proctor] Connected: user=${userId}, attempt=${attemptId}, role=${userRole}`);

    // Join attempt room
    socket.join(`attempt:${attemptId}`);
    socket.join(`user:${userId}`);

    // Admin can join exam monitoring room
    if (userRole === 'admin' || userRole === 'faculty') {
      socket.join(`admin:exam:${attemptId}`);
    }

    // Create proctor session
    createProctorSession(attemptId, userId, socket.handshake.query.quizId as string || '');

    // Handle frame analysis
    socket.on('frame', async (data: { imageData: string; metadata: any }, callback) => {
      try {
        const session = getProctorSession(attemptId);
        if (!session) {
          return callback({ success: false, error: 'Session not found' });
        }

        if (session.autoSubmitted) {
          return callback({
            success: false,
            error: 'Exam auto-submitted',
            autoSubmitted: true,
            reason: session.autoSubmitReason
          });
        }

        const result = await analyzeProctorFrame({
          attemptId,
          userId,
          timestamp: Date.now(),
          imageData: data.imageData,
          metadata: data.metadata
        });

        if (!result.success) {
          return callback({ success: false, error: result.error });
        }

        // Update session with violations
        if (result.result?.violations.length > 0) {
          for (const violation of result.result.violations) {
            incrementViolations(attemptId, violation);
          }
        }

        // Get updated session
        const updatedSession = getProctorSession(attemptId);

        callback({
          success: true,
          data: {
            faceDetected: result.result?.faceDetected,
            faceCount: result.result?.faceCount,
            confidence: result.result?.confidence,
            violations: result.result?.violations,
            quality: result.result?.quality,
            shouldAutoSubmit: result.shouldAutoSubmit,
            violationCount: updatedSession?.violationCount || 0,
            warningCount: updatedSession?.warningCount || 0,
            criticalCount: updatedSession?.criticalCount || 0
          }
        });

        // Notify admin monitoring
        if (result.result?.violations.length > 0) {
          proctorIo.to(`admin:exam:${attemptId}`).emit('violation', {
            userId,
            attemptId,
            violations: result.result.violations,
            timestamp: Date.now()
          });
        }

      } catch (err: any) {
        console.error('[Proctor] Frame error:', err);
        callback({ success: false, error: err.message });
      }
    });

    // Heartbeat to keep session alive
    socket.on('heartbeat', (_, callback) => {
      const session = getProctorSession(attemptId);
      if (session) {
        updateProctorSession(attemptId, { lastFrameAt: Date.now() });
      }
      callback({ success: true, timestamp: Date.now() });
    });

    // Manual submit notification
    socket.on('submit', (_, callback) => {
      endProctorSession(attemptId);
      callback({ success: true });
    });

    // Handle disconnection
    socket.on('disconnect', (reason) => {
      console.log(`[Proctor] Disconnected: user=${userId}, attempt=${attemptId} - ${reason}`);
      // Don't end session immediately - allow reconnection
      // Session will be cleaned up after 3 hours of inactivity
    });
  });

  // Admin monitoring namespace
  const adminIo = io.of('/admin');

  adminIo.use(async (socket: Socket, next) => {
    try {
      const token = socket.handshake.auth.token || socket.handshake.query.token;

      if (!token) {
        return next(new Error('Authentication required'));
      }

      const decoded = verifyAccessToken(token as string);

      if (decoded.role !== 'admin' && decoded.role !== 'faculty') {
        return next(new Error('Admin access required'));
      }

      socket.data.user = decoded;
      next();
    } catch (err) {
      next(new Error('Invalid token'));
    }
  });

  adminIo.on('connection', (socket: Socket) => {
    const userId = socket.data.user.userId;
    console.log(`[Admin Socket] Connected: ${userId}`);

    socket.join(`admin:all`);
    socket.join(`admin:user:${userId}`);

    socket.on('disconnect', () => {
      console.log(`[Admin Socket] Disconnected: ${userId}`);
    });

    // Subscribe to exam monitoring
    socket.on('monitor:exam', (examId: string) => {
      socket.join(`admin:exam:${examId}`);
    });

    socket.on('unmonitor:exam', (examId: string) => {
      socket.leave(`admin:exam:${examId}`);
    });
  });

  // Chat namespace
  const chatIo = io.of('/chat');

  chatIo.use(async (socket: Socket, next) => {
    try {
      const token = socket.handshake.auth.token || socket.handshake.query.token;

      if (!token) {
        return next(new Error('Authentication required'));
      }

      const decoded = verifyAccessToken(token as string);
      socket.data.user = decoded;
      next();
    } catch (err) {
      next(new Error('Invalid token'));
    }
  });

  chatIo.on('connection', (socket: Socket) => {
    const userId = socket.data.user.userId;
    console.log(`[Chat] Connected: ${userId}`);

    socket.join(`user:${userId}`);

    // Join course room
    socket.on('join:course', (courseId: string) => {
      socket.join(`course:${courseId}`);
    });

    socket.on('leave:course', (courseId: string) => {
      socket.leave(`course:${courseId}`);
    });

    // Send message
    socket.on('message', async (data: { courseId: string; message: string; type?: string }, callback) => {
      try {
        // Save to database (would use lmsDB.createChatMessage)
        // Broadcast to course room
        chatIo.to(`course:${data.courseId}`).emit('message', {
          id: `msg-${Date.now()}`,
          userId,
          userName: socket.data.user.fullName,
          message: data.message,
          type: data.type || 'text',
          timestamp: Date.now()
        });

        callback({ success: true });
      } catch (err: any) {
        callback({ success: false, error: err.message });
      }
    });

    // Typing indicator
    socket.on('typing', (data: { courseId: string; isTyping: boolean }) => {
      socket.to(`course:${data.courseId}`).emit('user:typing', {
        userId,
        userName: socket.data.user.fullName,
        isTyping: data.isTyping
      });
    });

    socket.on('disconnect', () => {
      console.log(`[Chat] Disconnected: ${userId}`);
    });
  });

  // Subscribe to Redis pub/sub for cross-server events
  subscribeToProctorEvents((event) => {
    if (!io) return;

    // Broadcast to relevant rooms
    switch (event.type) {
      case 'proctor_violation':
        io.to(`attempt:${event.attemptId}`).emit('violation', event);
        io.to(`admin:exam:${event.attemptId}`).emit('violation', event);
        break;
      case 'proctor_frame_analyzed':
        // Could emit to admin dashboard for real-time monitoring
        break;
    }
  });

  console.log('[Socket] All namespaces initialized');
  return io;
}

export function getIO(): Server | null {
  return io;
}

// Helper functions for emitting events from API routes
export function emitToUser(userId: string, event: string, data: any): void {
  io?.to(`user:${userId}`).emit(event, data);
}

export function emitToCourse(courseId: string, event: string, data: any): void {
  io?.to(`course:${courseId}`).emit(event, data);
}

export function emitToAttempt(attemptId: string, event: string, data: any): void {
  io?.to(`attempt:${attemptId}`).emit(event, data);
}

export function emitToAdmins(event: string, data: any): void {
  io?.of('/admin').to('admin:all').emit(event, data);
}

export function emitExamScheduled(courseId: string, schedule: any): void {
  io?.to(`course:${courseId}`).emit('exam:scheduled', schedule);
}

export function emitResultsAvailable(attemptId: string, result: any): void {
  io?.to(`attempt:${attemptId}`).emit('results:ready', result);
}

export function emitNotification(userId: string, notification: any): void {
  io?.to(`user:${userId}`).emit('notification', notification);
}

export function emitToRoom(room: string, event: string, data: any): void {
  io?.to(room).emit(event, data);
}