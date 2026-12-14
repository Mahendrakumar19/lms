import { createCanvas, loadImage } from 'canvas';
import * as faceapi from 'face-api.js';
import { publishProctorEvent } from '../config/redis';
import { v4 as uuidv4 } from 'uuid';

// Model paths - download from face-api.js repo
const MODEL_PATH = process.env.FACE_MODEL_PATH || './models';

// Load models once at startup
let modelsLoaded = false;
let loadPromise: Promise<void> | null = null;

export async function loadFaceModels(): Promise<void> {
  if (modelsLoaded) return;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromDisk(MODEL_PATH),
        faceapi.nets.faceLandmark68Net.loadFromDisk(MODEL_PATH),
        faceapi.nets.faceExpressionNet.loadFromDisk(MODEL_PATH),
      ]);
      modelsLoaded = true;
      console.log('[Proctoring] Face detection models loaded');
    } catch (err) {
      console.error('[Proctoring] Failed to load models:', err);
      // Don't throw - allow fallback to basic detection
      modelsLoaded = false;
    }
  })();

  return loadPromise;
}

// ============================================
// TYPES
// ============================================

export interface ProctorFrame {
  attemptId: string;
  userId: string;
  timestamp: number;
  imageData: string; // base64 JPEG
  metadata: {
    width: number;
    height: number;
    facingMode: string;
    devicePixelRatio?: number;
  };
}

export interface FaceDetectionResult {
  faceDetected: boolean;
  faceCount: number;
  faceBox?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  landmarks?: Array<{ x: number; y: number }>;
  expressions?: Record<string, number>;
  confidence: number;
  violations: ProctorViolation[];
  quality: 'good' | 'fair' | 'poor';
}

export interface ProctorViolation {
  type: string;
  severity: 'info' | 'warning' | 'critical';
  message: string;
  details?: any;
  timestamp: number;
}

export interface ProctorAnalysisResult {
  success: boolean;
  frameId: string;
  result?: FaceDetectionResult;
  error?: string;
  shouldAutoSubmit: boolean;
  violationCount: number;
}

// ============================================
// VIOLATION THRESHOLDS (Configurable)
// ============================================

const VIOLATION_THRESHOLDS = {
  // Face detection
  minFaceRatio: 0.03,        // Min face area / canvas area
  maxFaceRatio: 0.8,         // Max face area (too close)
  centerTolerance: 0.35,     // How far from center allowed

  // Multiple faces
  maxFacesAllowed: 1,

  // Face quality
  minConfidence: 0.5,
  minLandmarksVisible: 0.7,

  // Expressions (optional)
  suspiciousExpressions: ['angry', 'disgusted', 'fearful', 'surprised'],
  expressionThreshold: 0.7,

  // Auto-submit triggers
  criticalViolationsForAutoSubmit: 1,  // Immediate on critical
  warningViolationsForAutoSubmit: 3,   // After 3 warnings
};

// ============================================
// ANALYSIS FUNCTIONS
// ============================================

export async function analyzeProctorFrame(frame: ProctorFrame): Promise<ProctorAnalysisResult> {
  const frameId = uuidv4();
  const startTime = Date.now();

  try {
    // Load models if not loaded
    await loadFaceModels();

    // Decode base64 image
    const imageBuffer = Buffer.from(frame.imageData, 'base64');
    const img = await loadImage(imageBuffer);

    // Create canvas for face-api
    const canvas = createCanvas(img.width, img.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);

    let result: FaceDetectionResult;

    if (modelsLoaded) {
      result = await analyzeWithFaceAPI(canvas, frame);
    } else {
      result = await analyzeBasic(canvas, frame);
    }

    // Calculate violations
    const violations = detectViolations(result, frame);
    result.violations = violations;

    // Determine if should auto-submit
    const criticalCount = violations.filter(v => v.severity === 'critical').length;
    const warningCount = violations.filter(v => v.severity === 'warning').length;

    const shouldAutoSubmit =
      criticalCount >= VIOLATION_THRESHOLDS.criticalViolationsForAutoSubmit ||
      warningCount >= VIOLATION_THRESHOLDS.warningViolationsForAutoSubmit;

    // Publish events for violations
    for (const violation of violations) {
      await publishProctorEvent({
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
    await publishProctorEvent({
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

  } catch (err: any) {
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

// ============================================
// FACE-API.JS ANALYSIS (Production)
// ============================================

async function analyzeWithFaceAPI(
  canvas: any,
  frame: ProctorFrame
): Promise<FaceDetectionResult> {
  // Detect all faces
  const detections = await faceapi.detectAllFaces(
    canvas,
    new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 })
  ).withFaceLandmarks().withFaceExpressions();

  const canvasArea = canvas.width * canvas.height;
  const violations: ProctorViolation[] = [];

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
  const primaryFace = detections.reduce((max, det) =>
    det.detection.box.area > max.detection.box.area ? det : max
  );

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
  let quality: 'good' | 'fair' | 'poor' = 'good';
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
    expressions: primaryFace.expressions as unknown as Record<string, number>,
    confidence,
    violations,
    quality
  };
}

// ============================================
// BASIC ANALYSIS (Fallback - no ML models)
// ============================================

async function analyzeBasic(
  canvas: any,
  frame: ProctorFrame
): Promise<FaceDetectionResult> {
  // Simple skin-tone detection (current implementation)
  const ctx = canvas.getContext('2d');
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;

  let centerPixels = 0;
  let skinPixels = 0;
  const centerX = Math.floor(canvas.width / 2);
  const centerY = Math.floor(canvas.height / 2);
  const regionSize = Math.min(canvas.width, canvas.height) * 0.3;

  for (let y = centerY - regionSize/2; y < centerY + regionSize/2; y += 4) {
    for (let x = centerX - regionSize/2; x < centerX + regionSize/2; x += 4) {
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

  const violations: ProctorViolation[] = [];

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

function detectViolations(
  result: FaceDetectionResult,
  frame: ProctorFrame
): ProctorViolation[] {
  // This is where we could add temporal analysis
  // For now, violations are detected in analyzeWithFaceAPI
  return result.violations || [];
}

// ============================================
// PROCTORING SESSION MANAGEMENT
// ============================================

interface ProctorSession {
  attemptId: string;
  userId: string;
  quizId: string;
  startedAt: number;
  violationCount: number;
  warningCount: number;
  criticalCount: number;
  lastFrameAt: number;
  framesAnalyzed: number;
  autoSubmitted: boolean;
  autoSubmitReason?: string;
}

const proctorSessions = new Map<string, ProctorSession>();

export function createProctorSession(
  attemptId: string,
  userId: string,
  quizId: string
): ProctorSession {
  const session: ProctorSession = {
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

export function getProctorSession(attemptId: string): ProctorSession | undefined {
  return proctorSessions.get(attemptId);
}

export function updateProctorSession(
  attemptId: string,
  updates: Partial<ProctorSession>
): ProctorSession | undefined {
  const session = proctorSessions.get(attemptId);
  if (!session) return undefined;

  const updated = { ...session, ...updates };
  proctorSessions.set(attemptId, updated);
  return updated;
}

export function incrementViolations(
  attemptId: string,
  violation: ProctorViolation
): ProctorSession | undefined {
  const session = proctorSessions.get(attemptId);
  if (!session) return undefined;

  session.violationCount++;
  session.lastFrameAt = Date.now();
  session.framesAnalyzed++;

  if (violation.severity === 'critical') {
    session.criticalCount++;
  } else if (violation.severity === 'warning') {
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

export function endProctorSession(attemptId: string): ProctorSession | undefined {
  const session = proctorSessions.get(attemptId);
  if (session) {
    proctorSessions.delete(attemptId);
  }
  return session;
}

export function getActiveProctorSessions(): ProctorSession[] {
  const now = Date.now();
  // Clean up stale sessions (older than 3 hours)
  for (const [key, session] of proctorSessions.entries()) {
    if (now - session.lastFrameAt > 3 * 60 * 60 * 1000) {
      proctorSessions.delete(key);
    }
  }
  return Array.from(proctorSessions.values());
}

// ============================================
// STATISTICS
// ============================================

export function getProctoringStats(): {
  activeSessions: number;
  totalViolations: number;
  autoSubmissions: number;
  avgFramesPerSession: number;
} {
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