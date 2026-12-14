"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getProctoringStats = exports.getActiveProctorSessions = exports.endProctorSession = exports.incrementViolations = exports.updateProctorSession = exports.getProctorSession = exports.createProctorSession = exports.analyzeProctorFrame = exports.loadFaceModels = void 0;
const canvas_1 = require("canvas");
const faceapi = __importStar(require("face-api.js"));
const redis_1 = require("../config/redis");
const uuid_1 = require("uuid");
// Model paths - download from face-api.js repo
const MODEL_PATH = process.env.FACE_MODEL_PATH || './models';
// Load models once at startup
let modelsLoaded = false;
let loadPromise = null;
async function loadFaceModels() {
    if (modelsLoaded)
        return;
    if (loadPromise)
        return loadPromise;
    loadPromise = (async () => {
        try {
            await Promise.all([
                faceapi.nets.tinyFaceDetector.loadFromDisk(MODEL_PATH),
                faceapi.nets.faceLandmark68Net.loadFromDisk(MODEL_PATH),
                faceapi.nets.faceExpressionNet.loadFromDisk(MODEL_PATH),
            ]);
            modelsLoaded = true;
            console.log('[Proctoring] Face detection models loaded');
        }
        catch (err) {
            console.error('[Proctoring] Failed to load models:', err);
            // Don't throw - allow fallback to basic detection
            modelsLoaded = false;
        }
    })();
    return loadPromise;
}
exports.loadFaceModels = loadFaceModels;
// ============================================
// VIOLATION THRESHOLDS (Configurable)
// ============================================
const VIOLATION_THRESHOLDS = {
    // Face detection
    minFaceRatio: 0.03, // Min face area / canvas area
    maxFaceRatio: 0.8, // Max face area (too close)
    centerTolerance: 0.35, // How far from center allowed
    // Multiple faces
    maxFacesAllowed: 1,
    // Face quality
    minConfidence: 0.5,
    minLandmarksVisible: 0.7,
    // Expressions (optional)
    suspiciousExpressions: ['angry', 'disgusted', 'fearful', 'surprised'],
    expressionThreshold: 0.7,
    // Auto-submit triggers
    criticalViolationsForAutoSubmit: 1, // Immediate on critical
    warningViolationsForAutoSubmit: 3, // After 3 warnings
};
// ============================================
// ANALYSIS FUNCTIONS
// ============================================
async function analyzeProctorFrame(frame) {
    const frameId = (0, uuid_1.v4)();
    const startTime = Date.now();
    try {
        // Load models if not loaded
        await loadFaceModels();
        // Decode base64 image
        const imageBuffer = Buffer.from(frame.imageData, 'base64');
        const img = await (0, canvas_1.loadImage)(imageBuffer);
        // Create canvas for face-api
        const canvas = (0, canvas_1.createCanvas)(img.width, img.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        let result;
        if (modelsLoaded) {
            result = await analyzeWithFaceAPI(canvas, frame);
        }
        else {
            result = await analyzeBasic(canvas, frame);
        }
        // Calculate violations
        const violations = detectViolations(result, frame);
        result.violations = violations;
        // Determine if should auto-submit
        const criticalCount = violations.filter(v => v.severity === 'critical').length;
        const warningCount = violations.filter(v => v.severity === 'warning').length;
        const shouldAutoSubmit = criticalCount >= VIOLATION_THRESHOLDS.criticalViolationsForAutoSubmit ||
            warningCount >= VIOLATION_THRESHOLDS.warningViolationsForAutoSubmit;
        // Publish events for violations
        for (const violation of violations) {
            await (0, redis_1.publishProctorEvent)({
                type: 'proctor_violation',
                frameId,
                attemptId: frame.attemptId,
                userId: frame.userId,
                violation: violation.type,
                severity: violation.severity,
                message: violation.message,
                details: violation.details,
                timestamp: Date.now()
            });
        }
        // Publish frame analyzed event
        await (0, redis_1.publishProctorEvent)({
            type: 'proctor_frame_analyzed',
            frameId,
            attemptId: frame.attemptId,
            userId: frame.userId,
            faceDetected: result.faceDetected,
            faceCount: result.faceCount,
            violations: violations.length,
            processingTimeMs: Date.now() - startTime,
            timestamp: Date.now()
        });
        return {
            success: true,
            frameId,
            result,
            shouldAutoSubmit,
            violationCount: violations.length
        };
    }
    catch (err) {
        console.error('[Proctoring] Analysis error:', err);
        // Fail safe - don't block exam on proctoring errors
        return {
            success: false,
            frameId,
            error: err.message,
            shouldAutoSubmit: false,
            violationCount: 0
        };
    }
}
exports.analyzeProctorFrame = analyzeProctorFrame;
// ============================================
// FACE-API.JS ANALYSIS (Production)
// ============================================
async function analyzeWithFaceAPI(canvas, frame) {
    // Detect all faces
    const detections = await faceapi.detectAllFaces(canvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 })).withFaceLandmarks().withFaceExpressions();
    const canvasArea = canvas.width * canvas.height;
    const violations = [];
    // No faces detected
    if (detections.length === 0) {
        return {
            faceDetected: false,
            faceCount: 0,
            confidence: 0,
            violations: [{
                    type: 'NO_FACE_DETECTED',
                    severity: 'warning',
                    message: 'No face detected in frame',
                    timestamp: Date.now()
                }],
            quality: 'poor'
        };
    }
    // Multiple faces
    if (detections.length > VIOLATION_THRESHOLDS.maxFacesAllowed) {
        violations.push({
            type: 'MULTIPLE_FACES_DETECTED',
            severity: 'critical',
            message: `${detections.length} faces detected - only 1 allowed`,
            details: { faceCount: detections.length },
            timestamp: Date.now()
        });
    }
    // Analyze primary face (largest)
    const primaryFace = detections.reduce((max, det) => det.detection.box.area > max.detection.box.area ? det : max);
    const box = primaryFace.detection.box;
    const faceArea = box.width * box.height;
    const faceRatio = faceArea / canvasArea;
    const confidence = primaryFace.detection.score;
    // Face too small (too far)
    if (faceRatio < VIOLATION_THRESHOLDS.minFaceRatio) {
        violations.push({
            type: 'FACE_TOO_FAR',
            severity: 'warning',
            message: 'Face too far from camera',
            details: { faceRatio, threshold: VIOLATION_THRESHOLDS.minFaceRatio },
            timestamp: Date.now()
        });
    }
    // Face too large (too close)
    if (faceRatio > VIOLATION_THRESHOLDS.maxFaceRatio) {
        violations.push({
            type: 'FACE_TOO_CLOSE',
            severity: 'warning',
            message: 'Face too close to camera',
            details: { faceRatio, threshold: VIOLATION_THRESHOLDS.maxFaceRatio },
            timestamp: Date.now()
        });
    }
    // Face not centered
    const centerX = box.x + box.width / 2;
    const centerY = box.y + box.height / 2;
    const offsetX = Math.abs(centerX - canvas.width / 2) / (canvas.width / 2);
    const offsetY = Math.abs(centerY - canvas.height / 2) / (canvas.height / 2);
    if (offsetX > VIOLATION_THRESHOLDS.centerTolerance || offsetY > VIOLATION_THRESHOLDS.centerTolerance) {
        violations.push({
            type: 'FACE_OFF_CENTER',
            severity: 'info',
            message: 'Face not centered in frame',
            details: { offsetX, offsetY, threshold: VIOLATION_THRESHOLDS.centerTolerance },
            timestamp: Date.now()
        });
    }
    // Low confidence
    if (confidence < VIOLATION_THRESHOLDS.minConfidence) {
        violations.push({
            type: 'LOW_CONFIDENCE',
            severity: 'info',
            message: 'Low face detection confidence',
            details: { confidence, threshold: VIOLATION_THRESHOLDS.minConfidence },
            timestamp: Date.now()
        });
    }
    // Check expressions (if available)
    if (primaryFace.expressions) {
        for (const expr of VIOLATION_THRESHOLDS.suspiciousExpressions) {
            if (primaryFace.expressions[expr] > VIOLATION_THRESHOLDS.expressionThreshold) {
                violations.push({
                    type: `SUSPICIOUS_EXPRESSION_${expr.toUpperCase()}`,
                    severity: 'info',
                    message: `Suspicious expression detected: ${expr}`,
                    details: { expression: expr, score: primaryFace.expressions[expr] },
                    timestamp: Date.now()
                });
            }
        }
    }
    // Landmarks
    const landmarks = primaryFace.landmarks
        ? primaryFace.landmarks.positions.map(p => ({ x: p.x, y: p.y }))
        : undefined;
    // Determine quality
    let quality = 'good';
    if (faceRatio < VIOLATION_THRESHOLDS.minFaceRatio * 1.5 || confidence < 0.7) {
        quality = 'fair';
    }
    if (faceRatio < VIOLATION_THRESHOLDS.minFaceRatio || confidence < 0.5 || violations.some(v => v.severity === 'critical')) {
        quality = 'poor';
    }
    return {
        faceDetected: true,
        faceCount: detections.length,
        faceBox: { x: box.x, y: box.y, width: box.width, height: box.height },
        landmarks,
        expressions: primaryFace.expressions,
        confidence,
        violations,
        quality
    };
}
// ============================================
// BASIC ANALYSIS (Fallback - no ML models)
// ============================================
async function analyzeBasic(canvas, frame) {
    // Simple skin-tone detection (current implementation)
    const ctx = canvas.getContext('2d');
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    let centerPixels = 0;
    let skinPixels = 0;
    const centerX = Math.floor(canvas.width / 2);
    const centerY = Math.floor(canvas.height / 2);
    const regionSize = Math.min(canvas.width, canvas.height) * 0.3;
    for (let y = centerY - regionSize / 2; y < centerY + regionSize / 2; y += 4) {
        for (let x = centerX - regionSize / 2; x < centerX + regionSize / 2; x += 4) {
            if (x >= 0 && x < canvas.width && y >= 0 && y < canvas.height) {
                const idx = (y * canvas.width + x) * 4;
                centerPixels++;
                const r = data[idx];
                const g = data[idx + 1];
                const b = data[idx + 2];
                // Simple skin tone detection
                if (r > 60 && r < 255 && g > 30 && g < 200 && b > 20 && b < 180 &&
                    r > g && r > b && Math.abs(r - g) > 15) {
                    skinPixels++;
                }
            }
        }
    }
    const faceRatio = centerPixels > 0 ? skinPixels / centerPixels : 0;
    const hasFace = faceRatio > 0.05;
    const violations = [];
    if (!hasFace) {
        violations.push({
            type: 'NO_FACE_DETECTED',
            severity: 'warning',
            message: 'Face not detected (basic analysis)',
            timestamp: Date.now()
        });
    }
    return {
        faceDetected: hasFace,
        faceCount: hasFace ? 1 : 0,
        confidence: faceRatio,
        violations,
        quality: hasFace ? 'fair' : 'poor'
    };
}
// ============================================
// VIOLATION DETECTION LOGIC
// ============================================
function detectViolations(result, frame) {
    // This is where we could add temporal analysis
    // For now, violations are detected in analyzeWithFaceAPI
    return result.violations || [];
}
const proctorSessions = new Map();
function createProctorSession(attemptId, userId, quizId) {
    const session = {
        attemptId,
        userId,
        quizId,
        startedAt: Date.now(),
        violationCount: 0,
        warningCount: 0,
        criticalCount: 0,
        lastFrameAt: Date.now(),
        framesAnalyzed: 0,
        autoSubmitted: false
    };
    proctorSessions.set(attemptId, session);
    return session;
}
exports.createProctorSession = createProctorSession;
function getProctorSession(attemptId) {
    return proctorSessions.get(attemptId);
}
exports.getProctorSession = getProctorSession;
function updateProctorSession(attemptId, updates) {
    const session = proctorSessions.get(attemptId);
    if (!session)
        return undefined;
    const updated = { ...session, ...updates };
    proctorSessions.set(attemptId, updated);
    return updated;
}
exports.updateProctorSession = updateProctorSession;
function incrementViolations(attemptId, violation) {
    const session = proctorSessions.get(attemptId);
    if (!session)
        return undefined;
    session.violationCount++;
    session.lastFrameAt = Date.now();
    session.framesAnalyzed++;
    if (violation.severity === 'critical') {
        session.criticalCount++;
    }
    else if (violation.severity === 'warning') {
        session.warningCount++;
    }
    // Check auto-submit
    if (session.criticalCount >= VIOLATION_THRESHOLDS.criticalViolationsForAutoSubmit ||
        session.warningCount >= VIOLATION_THRESHOLDS.warningViolationsForAutoSubmit) {
        session.autoSubmitted = true;
        session.autoSubmitReason = session.criticalCount > 0
            ? 'Critical proctoring violation'
            : 'Too many warnings';
    }
    proctorSessions.set(attemptId, session);
    return session;
}
exports.incrementViolations = incrementViolations;
function endProctorSession(attemptId) {
    const session = proctorSessions.get(attemptId);
    if (session) {
        proctorSessions.delete(attemptId);
    }
    return session;
}
exports.endProctorSession = endProctorSession;
function getActiveProctorSessions() {
    const now = Date.now();
    // Clean up stale sessions (older than 3 hours)
    for (const [key, session] of proctorSessions.entries()) {
        if (now - session.lastFrameAt > 3 * 60 * 60 * 1000) {
            proctorSessions.delete(key);
        }
    }
    return Array.from(proctorSessions.values());
}
exports.getActiveProctorSessions = getActiveProctorSessions;
// ============================================
// STATISTICS
// ============================================
function getProctoringStats() {
    const sessions = getActiveProctorSessions();
    const totalViolations = sessions.reduce((sum, s) => sum + s.violationCount, 0);
    const autoSubmissions = sessions.filter(s => s.autoSubmitted).length;
    const avgFrames = sessions.length > 0
        ? sessions.reduce((sum, s) => sum + s.framesAnalyzed, 0) / sessions.length
        : 0;
    return {
        activeSessions: sessions.length,
        totalViolations,
        autoSubmissions,
        avgFramesPerSession: Math.round(avgFrames)
    };
}
exports.getProctoringStats = getProctoringStats;
