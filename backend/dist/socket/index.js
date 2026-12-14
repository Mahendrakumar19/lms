"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.emitToRoom = exports.emitNotification = exports.emitResultsAvailable = exports.emitExamScheduled = exports.emitToAdmins = exports.emitToAttempt = exports.emitToCourse = exports.emitToUser = exports.getIO = exports.initializeSocket = void 0;
const socket_io_1 = require("socket.io");
const jwt_1 = require("../services/jwt");
const proctoringService_1 = require("../services/proctoringService");
const redis_1 = require("../config/redis");
let io = null;
function initializeSocket(server) {
    io = new socket_io_1.Server(server, {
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
    io.use(async (socket, next) => {
        try {
            const token = socket.handshake.auth.token || socket.handshake.query.token;
            if (!token) {
                return next(new Error('Authentication required'));
            }
            const decoded = (0, jwt_1.verifyAccessToken)(token);
            socket.data.user = decoded;
            next();
        }
        catch (err) {
            next(new Error('Invalid token'));
        }
    });
    // Main namespace
    io.on('connection', (socket) => {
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
    proctorIo.use(async (socket, next) => {
        try {
            const token = socket.handshake.auth.token || socket.handshake.query.token;
            const attemptId = socket.handshake.query.attemptId;
            if (!token) {
                return next(new Error('Authentication required'));
            }
            if (!attemptId) {
                return next(new Error('Attempt ID required'));
            }
            const decoded = (0, jwt_1.verifyAccessToken)(token);
            socket.data.user = decoded;
            socket.data.attemptId = attemptId;
            next();
        }
        catch (err) {
            next(new Error('Invalid token'));
        }
    });
    proctorIo.on('connection', (socket) => {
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
        (0, proctoringService_1.createProctorSession)(attemptId, userId, socket.handshake.query.quizId || '');
        // Handle frame analysis
        socket.on('frame', async (data, callback) => {
            try {
                const session = (0, proctoringService_1.getProctorSession)(attemptId);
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
                const result = await (0, proctoringService_1.analyzeProctorFrame)({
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
                        (0, proctoringService_1.incrementViolations)(attemptId, violation);
                    }
                }
                // Get updated session
                const updatedSession = (0, proctoringService_1.getProctorSession)(attemptId);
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
            }
            catch (err) {
                console.error('[Proctor] Frame error:', err);
                callback({ success: false, error: err.message });
            }
        });
        // Heartbeat to keep session alive
        socket.on('heartbeat', (_, callback) => {
            const session = (0, proctoringService_1.getProctorSession)(attemptId);
            if (session) {
                (0, proctoringService_1.updateProctorSession)(attemptId, { lastFrameAt: Date.now() });
            }
            callback({ success: true, timestamp: Date.now() });
        });
        // Manual submit notification
        socket.on('submit', (_, callback) => {
            (0, proctoringService_1.endProctorSession)(attemptId);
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
    adminIo.use(async (socket, next) => {
        try {
            const token = socket.handshake.auth.token || socket.handshake.query.token;
            if (!token) {
                return next(new Error('Authentication required'));
            }
            const decoded = (0, jwt_1.verifyAccessToken)(token);
            if (decoded.role !== 'admin' && decoded.role !== 'faculty') {
                return next(new Error('Admin access required'));
            }
            socket.data.user = decoded;
            next();
        }
        catch (err) {
            next(new Error('Invalid token'));
        }
    });
    adminIo.on('connection', (socket) => {
        const userId = socket.data.user.userId;
        console.log(`[Admin Socket] Connected: ${userId}`);
        socket.join(`admin:all`);
        socket.join(`admin:user:${userId}`);
        socket.on('disconnect', () => {
            console.log(`[Admin Socket] Disconnected: ${userId}`);
        });
        // Subscribe to exam monitoring
        socket.on('monitor:exam', (examId) => {
            socket.join(`admin:exam:${examId}`);
        });
        socket.on('unmonitor:exam', (examId) => {
            socket.leave(`admin:exam:${examId}`);
        });
    });
    // Chat namespace
    const chatIo = io.of('/chat');
    chatIo.use(async (socket, next) => {
        try {
            const token = socket.handshake.auth.token || socket.handshake.query.token;
            if (!token) {
                return next(new Error('Authentication required'));
            }
            const decoded = (0, jwt_1.verifyAccessToken)(token);
            socket.data.user = decoded;
            next();
        }
        catch (err) {
            next(new Error('Invalid token'));
        }
    });
    chatIo.on('connection', (socket) => {
        const userId = socket.data.user.userId;
        console.log(`[Chat] Connected: ${userId}`);
        socket.join(`user:${userId}`);
        // Join course room
        socket.on('join:course', (courseId) => {
            socket.join(`course:${courseId}`);
        });
        socket.on('leave:course', (courseId) => {
            socket.leave(`course:${courseId}`);
        });
        // Send message
        socket.on('message', async (data, callback) => {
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
            }
            catch (err) {
                callback({ success: false, error: err.message });
            }
        });
        // Typing indicator
        socket.on('typing', (data) => {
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
    (0, redis_1.subscribeToProctorEvents)((event) => {
        if (!io)
            return;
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
exports.initializeSocket = initializeSocket;
function getIO() {
    return io;
}
exports.getIO = getIO;
// Helper functions for emitting events from API routes
function emitToUser(userId, event, data) {
    io?.to(`user:${userId}`).emit(event, data);
}
exports.emitToUser = emitToUser;
function emitToCourse(courseId, event, data) {
    io?.to(`course:${courseId}`).emit(event, data);
}
exports.emitToCourse = emitToCourse;
function emitToAttempt(attemptId, event, data) {
    io?.to(`attempt:${attemptId}`).emit(event, data);
}
exports.emitToAttempt = emitToAttempt;
function emitToAdmins(event, data) {
    io?.of('/admin').to('admin:all').emit(event, data);
}
exports.emitToAdmins = emitToAdmins;
function emitExamScheduled(courseId, schedule) {
    io?.to(`course:${courseId}`).emit('exam:scheduled', schedule);
}
exports.emitExamScheduled = emitExamScheduled;
function emitResultsAvailable(attemptId, result) {
    io?.to(`attempt:${attemptId}`).emit('results:ready', result);
}
exports.emitResultsAvailable = emitResultsAvailable;
function emitNotification(userId, notification) {
    io?.to(`user:${userId}`).emit('notification', notification);
}
exports.emitNotification = emitNotification;
function emitToRoom(room, event, data) {
    io?.to(room).emit(event, data);
}
exports.emitToRoom = emitToRoom;
