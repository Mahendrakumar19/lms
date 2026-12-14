'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { lmsApi } from '@/services/api';
import {
  Card,
  Button,
  Badge,
  ProgressBar,
  Container,
  Alert,
  Modal,
  Input,
} from '@/components/ui/design-system';

interface Question {
  id: string;
  quizId: string;
  questionText: string;
  type: string;
  options: string[];
  marks: number;
  orderIndex: number;
  questionNumber?: number;
  questionType?: 'MCQ' | 'MSQ' | 'NUMERIC';
  questionOptions?: Array<{
    id: string;
    optionText: string;
    optionOrder: number;
  }>;
  negativeMarks?: number;
  sectionName?: string;
}

interface ProctorInitData {
  proctoringRequired: boolean;
  sebRequired: boolean;
  sebConfig?: {
    browserExamKey: string;
    allowedDomains: string[];
    blockedUrls: string[];
    forceFullscreen: boolean;
    disableDevTools: boolean;
    disablePrintScreen: boolean;
    disableClipboard: boolean;
    disableTaskSwitcher: boolean;
    requireCamera: boolean;
  };
  sessionBinding?: {
    enabled: boolean;
    challenge?: string;
    fingerprint?: string;
    maxDevices: number;
    allowReentry: boolean;
  };
  forceCamera: boolean;
  minFaceConfidence: number;
  resume: boolean;
}

interface QuizEngineProps {
  quizId: string;
  quizTitle: string;
  durationMinutes: number;
  questions: Question[];
  onSubmit: (answers: Record<string, number>, timeSpent: number, proctorData?: { violationCount: number; autoSubmitted: boolean }) => Promise<any>;
  // Optional proctoring config
  examId?: string;
  attemptId?: string;
  config?: {
    faceDetection?: boolean;
    tabSwitchDetection?: boolean;
    devToolsDetection?: boolean;
    copyPastePrevention?: boolean;
    maxViolations?: number;
    forceCamera?: boolean;
  };
  onViolation?: (violation: any) => void;
  onAutoSubmit?: () => void;
}

function generateFingerprint(): Promise<{
  hash: string;
  userAgent: string;
  screenResolution: string;
  timezone: string;
  language: string;
  canvasFingerprint: string;
  webglFingerprint: string;
  audioFingerprint: string;
}> {
  return new Promise((resolve) => {
    // Canvas fingerprint
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = 200;
    canvas.height = 50;
    if (ctx) {
      ctx.textBaseline = 'top';
      ctx.font = '14px Arial';
      ctx.fillStyle = '#f60';
      ctx.fillRect(10, 10, 60, 30);
      ctx.fillStyle = '#069';
      ctx.fillText('🦊 Fingerprint', 2, 15);
      ctx.fillStyle = 'rgba(102, 204, 0, 0.7)';
      ctx.fillRect(100, 15, 80, 20);
    }
    const canvasFingerprint = canvas.toDataURL();

    // WebGL fingerprint
    let webglFingerprint = '';
    try {
      const gl = canvas.getContext('webgl');
      if (gl) {
        const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
        if (debugInfo) {
          webglFingerprint = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '';
        }
      }
    } catch {}

    // Audio fingerprint
    let audioFingerprint = '';
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const oscillator = audioCtx.createOscillator();
      const analyser = audioCtx.createAnalyser();
      const gainNode = audioCtx.createGain();
      oscillator.connect(analyser);
      analyser.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      oscillator.frequency.value = 10000;
      oscillator.start(0);
      const buffer = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(buffer);
      audioFingerprint = Array.from(buffer).join(',');
      oscillator.stop(0);
      audioCtx.close();
    } catch {}

    // Combine all
    const fingerprintData = {
      userAgent: navigator.userAgent,
      screenResolution: `${screen.width}x${screen.height}x${screen.colorDepth}`,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      language: navigator.language,
      canvasFingerprint,
      webglFingerprint,
      audioFingerprint,
    };

    // Hash it
    const encoder = new TextEncoder();
    const data = encoder.encode(JSON.stringify(fingerprintData));
    crypto.subtle.digest('SHA-256', data).then((hashBuffer) => {
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const hashHex = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
      resolve({ ...fingerprintData, hash: hashHex });
    });
  });
}

export default function QuizEngine({
  quizId,
  quizTitle,
  durationMinutes,
  questions,
  onSubmit
}: QuizEngineProps) {
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [timeRemaining, setTimeRemaining] = useState(durationMinutes * 60);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);

  // Proctoring state
  const [proctorEnabled, setProctorEnabled] = useState(true);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [faceDetected, setFaceDetected] = useState(true);
  const [violationCount, setViolationCount] = useState(0);
  const [proctorWarnings, setProctorWarnings] = useState<string[]>([]);
  const [isCameraLoading, setIsCameraLoading] = useState(false);
  const [proctorInitialized, setProctorInitialized] = useState(false);
  const [sessionStarted, setSessionStarted] = useState(false);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [sebValidated, setSebValidated] = useState(false);
  const [forceCamera, setForceCamera] = useState(true);
  const [minFaceConfidence, setMinFaceConfidence] = useState(0.05);
  const [sessionBindingEnabled, setSessionBindingEnabled] = useState(false);
  const [sebRequired, setSebRequired] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [showSebModal, setShowSebModal] = useState(false);
  const [examLocked, setExamLocked] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const faceDetectionRef = useRef<NodeJS.Timeout | null>(null);
  const startTimeRef = useRef<number>(Date.now());
  const violationRef = useRef(0);
  const tabSwitchRef = useRef(0);
  const lastFaceLostTime = useRef<number>(0);
  const proctorEventQueue = useRef<Array<{type: string; data: any}>>([]);
  const isProcessingQueue = useRef(false);

  // Detect tab/window visibility changes
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && !isSubmitted && proctorEnabled) {
        tabSwitchRef.current++;
        addProctorWarning(`⚠️ Tab switched away (${tabSwitchRef.current}/3)`);
        logProctorEvent('tab_switch', 'warning', 'Tab/window focus lost', tabSwitchRef.current);
        if (tabSwitchRef.current >= 3) {
          handleAutoSubmit('Too many tab switches');
        }
      } else if (!document.hidden && !isSubmitted) {
        logProctorEvent('tab_returned', 'info', 'Tab/window focus returned');
      }
    };

    const handleBlur = () => {
      if (!isSubmitted && proctorEnabled) {
        logProctorEvent('fullscreen_exit', 'warning', 'Window lost focus');
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleBlur);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleBlur);
    };
  }, [isSubmitted, proctorEnabled]);

  // Disable right-click, copy-paste, devtools
  useEffect(() => {
    if (!proctorEnabled) return;

    const preventRightClick = (e: MouseEvent) => {
      if (proctorEnabled) {
        e.preventDefault();
        logProctorEvent('right_click', 'warning', 'Right-click blocked');
      }
    };

    const preventCopy = (e: ClipboardEvent) => {
      if (proctorEnabled) {
        e.preventDefault();
        logProctorEvent('copy_paste', 'warning', 'Copy blocked');
      }
    };

    const preventPaste = (e: ClipboardEvent) => {
      if (proctorEnabled) {
        e.preventDefault();
        logProctorEvent('copy_paste', 'warning', 'Paste blocked');
      }
    };

    const preventKeys = (e: KeyboardEvent) => {
      // F12, Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+U
      if ((e.key === 'F12') ||
          (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'J' || e.key === 'C')) ||
          (e.ctrlKey && e.key === 'u') ||
          (e.metaKey && e.key === 'u')) {
        e.preventDefault();
        logProctorEvent('devtools_opened', 'critical', 'DevTools shortcut blocked');
      }
    };

    document.addEventListener('contextmenu', preventRightClick);
    document.addEventListener('copy', preventCopy);
    document.addEventListener('cut', preventCopy);
    document.addEventListener('paste', preventPaste);
    document.addEventListener('keydown', preventKeys);

    return () => {
      document.removeEventListener('contextmenu', preventRightClick);
      document.removeEventListener('copy', preventCopy);
      document.removeEventListener('cut', preventCopy);
      document.removeEventListener('paste', preventPaste);
      document.removeEventListener('keydown', preventKeys);
    };
  }, [proctorEnabled]);

  // Initialize proctoring session
  const initProctoring = useCallback(async () => {
    try {
      const res = await lmsApi.initializeProctoring(quizId);
      if (!res.success) {
        console.error('Proctor init failed:', res.error);
        setProctorEnabled(false);
        return;
      }

      const data: ProctorInitData = res.data;
      setProctorEnabled(data.proctoringRequired);
      setForceCamera(data.forceCamera);
      setMinFaceConfidence(data.minFaceConfidence);
      setSessionBindingEnabled(data.sessionBinding?.enabled || false);
      setSebRequired(data.sebRequired);

      if (data.sebRequired && data.sebConfig) {
        // Check if running in SEB
        const isInSEB = (window as any).sebClient || (navigator.userAgent.includes('SEB') || navigator.userAgent.includes('SafeExamBrowser'));
        if (!isInSEB) {
          setShowSebModal(true);
          setExamLocked(true);
          return;
        }
        setSebValidated(true);
      }

      if (data.sessionBinding?.enabled && !data.resume) {
        // Need to start new session with fingerprint
        const fingerprint = await generateFingerprint();
        // Store for start call
        (window as any).__examFingerprint = fingerprint;
      }

      setProctorInitialized(true);

      // If force camera, show camera permission modal
      if (data.forceCamera && data.proctoringRequired) {
        setShowCameraModal(true);
      } else {
        // Start camera directly
        await initCamera();
      }
    } catch (err) {
      console.error('Proctor init error:', err);
      setProctorEnabled(false);
    }
  }, [quizId]);

  // Initialize camera for proctoring
  const initCamera = useCallback(async () => {
    if (!proctorEnabled) return;

    setIsCameraLoading(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 }
        },
        audio: false
      });
      setCameraStream(stream);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setShowCameraModal(false);

      // Start face detection loop
      startFaceDetection();
    } catch (err) {
      console.error('Camera access denied:', err);
      addProctorWarning('⚠️ Camera access denied - Exam cannot start');
      if (forceCamera) {
        setExamLocked(true);
        setShowCameraModal(true);
      } else {
        setProctorEnabled(false);
      }
    } finally {
      setIsCameraLoading(false);
    }
  }, [proctorEnabled, forceCamera]);

  // Start proctoring session with fingerprint
  const startProctoringSession = useCallback(async () => {
    if (!proctorEnabled || sessionStarted) return;

    try {
      const fingerprint = (window as any).__examFingerprint;
      if (!fingerprint && sessionBindingEnabled) {
        // Generate if not already
        const fp = await generateFingerprint();
        (window as any).__examFingerprint = fp;
      }

      // Check SEB browser exam key if required
      let sebBrowserExamKey = '';
      if (sebRequired) {
        // In real SEB, this comes from SEB client
        sebBrowserExamKey = (window as any).sebBrowserExamKey || 'seb-exam-key-' + quizId;
      }

      const res = await lmsApi.startProctoring({
        quizId,
        fingerprint: fingerprint || await generateFingerprint(),
        sebBrowserExamKey: sebRequired ? sebBrowserExamKey : undefined,
        cameraGranted: !!cameraStream,
        micGranted: false
      });

      if (res.success) {
        setAttemptId(res.data.attemptId);
        setSebValidated(res.data.sebValidated);
        setSessionStarted(true);
        logProctorEvent('session_start', 'info', 'Proctoring session started');
      } else {
        if (res.error?.code === 'CAMERA_REQUIRED') {
          setExamLocked(true);
          setShowCameraModal(true);
        } else if (res.error?.code === 'SEB_REQUIRED') {
          setExamLocked(true);
          setShowSebModal(true);
        }
      }
    } catch (err) {
      console.error('Start proctoring failed:', err);
    }
  }, [quizId, proctorEnabled, sessionStarted, sessionBindingEnabled, sebRequired, cameraStream]);

  // Face detection using simple canvas analysis
  const startFaceDetection = useCallback(() => {
    if (!proctorEnabled || !videoRef.current || !canvasRef.current) return;

    const detectFace = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) {
        faceDetectionRef.current = setTimeout(detectFace, 2000);
        return;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      // Simple face detection: check if there's significant content in the center
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;

      // Check center region for skin-tone-like pixels (simplified)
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
      const hasFace = faceRatio > minFaceConfidence;

      setFaceDetected(hasFace);

      if (!hasFace) {
        const now = Date.now();
        if (now - lastFaceLostTime.current > 3000) { // Debounce 3 seconds
          lastFaceLostTime.current = now;
          violationRef.current++;
          setViolationCount(violationRef.current);
          addProctorWarning(`⚠️ Face not detected! Violation #${violationRef.current}`);
          logProctorEvent('face_lost', 'warning', 'Face not detected in camera', violationRef.current);

          if (violationRef.current >= 3) {
            handleAutoSubmit('Too many proctoring violations - face not detected');
          }
        }
      } else {
        // Face returned
        if (violationRef.current > 0 && lastFaceLostTime.current > 0) {
          logProctorEvent('face_returned', 'info', 'Face detected again');
        }
      }

      faceDetectionRef.current = setTimeout(detectFace, 2000); // Check every 2 seconds
    };

    detectFace();
  }, [proctorEnabled, minFaceConfidence]);

  const addProctorWarning = (msg: string) => {
    setProctorWarnings(prev => [...prev.slice(-9), msg]);
  };

  // Log proctor event to backend (queue for reliability)
  const logProctorEvent = useCallback(async (eventType: string, severity: 'info' | 'warning' | 'critical', message: string, violationCountAtEvent?: number) => {
    if (!attemptId) return;

    proctorEventQueue.current.push({
      type: eventType,
      data: { attemptId, eventType, severity, message, violationCountAtEvent, timeElapsedSeconds: Math.floor((Date.now() - startTimeRef.current) / 1000) }
    });

    // Process queue
    if (!isProcessingQueue.current) {
      isProcessingQueue.current = true;
      while (proctorEventQueue.current.length > 0) {
        const event = proctorEventQueue.current.shift();
        if (event) {
          try {
            await lmsApi.logProctorEvent(event.data);
          } catch (err) {
            console.error('Failed to log proctor event:', err);
            // Re-queue on failure
            proctorEventQueue.current.unshift(event);
            break;
          }
        }
      }
      isProcessingQueue.current = false;
    }
  }, [attemptId]);

  // Timer countdown
  useEffect(() => {
    if (isSubmitted || examLocked) return;

    timerRef.current = setInterval(() => {
      setTimeRemaining(prev => {
        if (prev <= 1) {
          handleAutoSubmit('Time expired');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isSubmitted, examLocked]);

  // Initialize on mount
  useEffect(() => {
    initProctoring();

    return () => {
      // Cleanup
      if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
      }
      if (faceDetectionRef.current) clearTimeout(faceDetectionRef.current);
    };
  }, [initProctoring]);

  // Handle answer selection
  const handleAnswer = (questionId: string, optionIndex: number) => {
    setAnswers(prev => ({ ...prev, [questionId]: optionIndex }));
  };

  // Navigate to next/previous question
  const goToQuestion = (index: number) => {
    if (index >= 0 && index < questions.length) {
      setCurrentQuestionIndex(index);
    }
  };

  // Auto submit
  const handleAutoSubmit = async (reason: string) => {
    if (isSubmitted) return;
    setIsSubmitted(true);
    setExamLocked(true);
    addProctorWarning(`🔴 ${reason} - Auto submitting...`);
    logProctorEvent('auto_submit', 'critical', reason, violationRef.current);

    const timeSpent = Math.floor((Date.now() - startTimeRef.current) / 1000);
    const proctorData = {
      violationCount: violationRef.current,
      autoSubmitted: true
    };
    try {
      await onSubmit(answers, timeSpent, proctorData);
    } catch (err) {
      console.error('Auto submit failed:', err);
    }
  };

  // Manual submit
  const handleSubmit = async () => {
    setShowSubmitModal(true);
  };

  const confirmSubmit = async () => {
    setShowSubmitModal(false);
    setIsSubmitted(true);
    setExamLocked(true);
    logProctorEvent('manual_submit', 'info', 'Exam submitted by student', violationRef.current);

    const timeSpent = Math.floor((Date.now() - startTimeRef.current) / 1000);
    const proctorData = {
      violationCount: violationRef.current,
      autoSubmitted: false
    };
    try {
      await onSubmit(answers, timeSpent, proctorData);
      await lmsApi.endProctoring(attemptId || '', 'Exam completed normally');
    } catch (err) {
      console.error('Submit failed:', err);
      setIsSubmitted(false);
      setExamLocked(false);
    }
  };

  // Format time
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const currentQuestion = questions[currentQuestionIndex];
  const answeredCount = Object.keys(answers).length;

  if (isSubmitted) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <Container size="sm">
          <Card padding="lg" className="text-center">
            <div className="text-6xl mb-4">📝</div>
            <h2 className="text-xl font-bold text-black mb-2">Test Submitted Successfully</h2>
            <p className="text-black/60 text-sm">Your assessment has been submitted for evaluation.</p>
            <p className="text-primary-600 text-xs mt-4">Results will be available shortly.</p>
          </Card>
        </Container>
      </div>
    );
  }

  // Camera permission modal
  if (showCameraModal && !cameraStream) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <Container size="sm">
          <Card padding="lg" className="text-center max-w-md w-full">
            <div className="text-6xl mb-4">📷</div>
            <h2 className="text-xl font-bold text-black mb-2">Camera Access Required</h2>
            <p className="text-black/60 text-sm mb-6">
              This exam requires camera monitoring for proctoring.
              Please allow camera access to continue.
            </p>
            {isCameraLoading && (
              <div className="flex justify-center mb-4">
                <div className="w-8 h-8 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
              </div>
            )}
            <Button
              onClick={initCamera}
              disabled={isCameraLoading}
              size="lg"
              className="w-full"
            >
              {isCameraLoading ? 'Requesting Access...' : 'Allow Camera Access'}
            </Button>
            {forceCamera && (
              <p className="text-xs text-danger-600 mt-3">
                Camera is mandatory for this exam. Exam cannot start without it.
              </p>
            )}
            {!forceCamera && (
              <Button
                variant="ghost"
                onClick={() => { setProctorEnabled(false); setShowCameraModal(false); }}
                className="w-full mt-3"
              >
                Continue Without Camera
              </Button>
            )}
          </Card>
        </Container>
      </div>
    );
  }

  // SEB required modal
  if (showSebModal) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <Container size="sm">
          <Card padding="lg" className="text-center max-w-md w-full">
            <div className="text-6xl mb-4">🔒</div>
            <h2 className="text-xl font-bold text-black mb-2">Safe Exam Browser Required</h2>
            <p className="text-black/60 text-sm mb-6">
              This exam must be taken using the Safe Exam Browser (SEB) client.
              Please download and launch the exam from SEB.
            </p>
            <div className="text-left p-4 bg-white border border-neutral-200 rounded-lg mb-4 text-sm">
              <p className="font-medium mb-2 text-black">To proceed:</p>
              <ol className="list-decimal list-inside space-y-1 text-black/70">
                <li>Download SEB from <a href="https://safeexambrowser.org" target="_blank" rel="noopener" className="text-primary-600">safeexambrowser.org</a></li>
                <li>Install SEB on your system</li>
                <li>Launch the exam link from within SEB</li>
                <li>Enter the Browser Exam Key when prompted</li>
              </ol>
            </div>
            <Button
              variant="primary"
              onClick={() => window.location.reload()}
              size="lg"
              className="w-full"
            >
              Retry After Launching SEB
            </Button>
          </Card>
        </Container>
      </div>
    );
  }

  // Exam locked modal
  if (examLocked && !isSubmitted) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <Container size="sm">
          <Card padding="lg" className="text-center max-w-md w-full border-danger-300">
            <div className="text-6xl mb-4">🔒</div>
            <h2 className="text-xl font-bold text-black mb-2">Exam Locked</h2>
            <p className="text-black/60 text-sm mb-6">
              The exam cannot be started due to proctoring requirements.
              Please ensure you have camera access and required software.
            </p>
            <Button
              variant="primary"
              onClick={() => window.location.reload()}
              size="lg"
              className="w-full"
            >
              Refresh & Retry
            </Button>
          </Card>
        </Container>
      </div>
    );
  }

  // Start proctoring session if camera ready
  useEffect(() => {
    if (cameraStream && proctorInitialized && !sessionStarted && !examLocked) {
      startProctoringSession();
    }
  }, [cameraStream, proctorInitialized, sessionStarted, examLocked, startProctoringSession]);

  return (
    <div className="min-h-screen bg-white flex flex-col">
      {/* Top Bar */}
      <header className="bg-white/95 border-b border-neutral-200 sticky top-0 z-40 shadow-sm">
        <Container>
          <div className="h-14 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <h1 className="text-sm font-bold text-black truncate max-w-xs">{quizTitle}</h1>
              <Badge
                variant={violationCount > 0 ? 'danger' : 'success'}
                size="sm"
                dot={violationCount === 0}
              >
                {violationCount > 0 ? `⚠ ${violationCount} violations` : 'Proctor Active'}
              </Badge>
              {sebValidated && (
                <Badge variant="info" size="sm" dot>
                  SEB Verified
                </Badge>
              )}
              {sessionBindingEnabled && (
                <Badge variant="info" size="sm" dot>
                  Device Bound
                </Badge>
              )}
            </div>

            {/* Timer */}
            <div className={`flex items-center gap-3 px-4 py-2 rounded-xl font-mono text-lg font-bold ${
              timeRemaining < 300 ? 'bg-danger-50 text-danger-600 border border-danger-300 animate-pulse'
              : timeRemaining < 600 ? 'bg-warning-50 text-warning-600 border border-warning-300'
              : 'bg-success-50 text-success-600 border border-success-300'
            }`}>
              ⏱ {formatTime(timeRemaining)}
            </div>

            {/* Camera Preview - Proctor */}
            {proctorEnabled && (
              <div className="relative">
                <video
                  ref={videoRef}
                  className="w-24 h-18 rounded-lg border border-neutral-300 object-cover"
                  autoPlay
                  muted
                  playsInline
                />
                <canvas ref={canvasRef} className="hidden" />
                <div className="absolute -top-2 -right-2 w-5 h-5 rounded-full border-2 flex items-center justify-center text-[10px] font-bold"
                  style={{
                    borderColor: faceDetected ? '#22c55e' : '#ef4444',
                    backgroundColor: faceDetected ? '#22c55e' : '#ef4444'
                  }}>
                  {faceDetected ? '✓' : '✗'}
                </div>
              </div>
            )}
          </div>

          {/* Proctor Warnings Banner */}
          {proctorWarnings.length > 0 && (
            <div className="px-4 py-2 bg-danger-50 border-t border-danger-200">
              <div className="flex flex-wrap gap-2 text-[11px] text-danger-700">
                {proctorWarnings.slice(-3).map((w, i) => (
                  <span key={i} className="flex items-center gap-1">{w}</span>
                ))}
              </div>
            </div>
          )}
        </Container>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex overflow-hidden">
        {/* Left: Question Panel */}
        <div className="flex-1 max-w-3xl p-6 overflow-y-auto">
          {/* Question Header */}
          <div className="mb-6 flex items-center justify-between">
            <div>
              <p className="text-xs text-black/50">Question {currentQuestionIndex + 1} of {questions.length}</p>
              <h2 className="text-lg font-bold text-black mt-1">{currentQuestion?.questionText}</h2>
            </div>
            <Badge variant="info" size="sm">
              {currentQuestion?.marks} mark{currentQuestion?.marks > 1 ? 's' : ''}
            </Badge>
          </div>

          {/* Options */}
          <div className="space-y-3">
            {currentQuestion?.options?.map((option, idx) => (
              <button
                key={idx}
                onClick={() => handleAnswer(currentQuestion.id, idx)}
                className={`w-full p-4 rounded-xl border-2 transition-all text-left ${
                  answers[currentQuestion.id] === idx
                    ? 'bg-primary-50 border-primary-500 text-black'
                    : 'bg-white border-neutral-200 text-black hover:border-neutral-300 hover:bg-neutral-100'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    answers[currentQuestion.id] === idx
                      ? 'bg-primary-500 border-primary-500'
                      : 'border-neutral-300'
                  }`}>
                    {answers[currentQuestion.id] === idx && (
                      <span className="text-[10px] text-white font-bold">✓</span>
                    )}
                  </div>
                  <span className="text-sm text-black">{option}</span>
                </div>
              </button>
            ))}
          </div>

          {/* Question Navigator */}
          <Card padding="lg" className="mt-8">
            <p className="text-xs font-semibold text-black/50 mb-3">Question Palette</p>
            <div className="grid grid-cols-10 gap-2 mb-3">
              {questions.map((q, idx) => (
                <button
                  key={q.id}
                  onClick={() => goToQuestion(idx)}
                  className={`w-full h-10 rounded-lg text-xs font-semibold transition-all ${
                    idx === currentQuestionIndex
                      ? 'bg-primary-500 text-white ring-2 ring-primary-300'
                      : answers[q.id] !== undefined
                        ? 'bg-success-50 border border-success-300 text-success-700'
                        : 'bg-white border border-neutral-200 text-black/50 hover:border-neutral-300 hover:bg-neutral-100'
                  }`}
                >
                  {idx + 1}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-4 text-[11px]">
              <span className="inline-flex items-center gap-1 text-success-600">
                <span className="w-2 h-2 rounded bg-success-500"></span> Answered
              </span>
              <span className="inline-flex items-center gap-1 text-primary-600">
                <span className="w-2 h-2 rounded bg-primary-500"></span> Current
              </span>
              <span className="inline-flex items-center gap-1 text-black/50">
                <span className="w-2 h-2 rounded border border-neutral-300"></span> Unanswered
              </span>
            </div>
          </Card>
        </div>

        {/* Right: Proctor Panel */}
        <div className="w-full lg:w-80 border-l border-neutral-200 bg-white p-4 overflow-y-auto shrink-0">
          {/* Proctor Status */}
          <Card padding="lg" className="mb-6">
            <h3 className="text-xs font-bold uppercase tracking-wider text-black mb-3 flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${proctorEnabled ? 'bg-success-500' : 'bg-danger-500'}`}></span>
              AI Proctor Status
            </h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-black/50">Camera</span>
                <span className={proctorEnabled ? 'text-success-600' : 'text-danger-600'}>
                  {isCameraLoading ? 'Starting...' : proctorEnabled ? 'Active ✓' : 'Disabled'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-black/50">Face Detection</span>
                <span className={faceDetected ? 'text-success-600' : 'text-danger-600'}>
                  {faceDetected ? 'Detected ✓' : 'NOT DETECTED ✗'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-black/50">Violations</span>
                <Badge variant={violationCount > 0 ? 'danger' : 'success'} size="sm">
                  {violationCount} / 3
                </Badge>
              </div>
              <div className="flex justify-between pt-2 border-t border-neutral-200">
                <span className="text-black/50">Questions Answered</span>
                <span className="text-primary-600 font-bold">{answeredCount} / {questions.length}</span>
              </div>
            </div>
          </Card>

          {/* Guidelines */}
          <Card padding="lg">
            <h4 className="text-xs font-bold uppercase tracking-wider text-black mb-3">Exam Guidelines</h4>
            <ul className="space-y-2 text-[11px] text-black/60">
              <li className="flex items-start gap-2">📷 Keep your face visible in camera at all times</li>
              <li className="flex items-start gap-2">🚫 No other person should be in frame</li>
              <li className="flex items-start gap-2">📱 Do not switch tabs or windows</li>
              <li className="flex items-start gap-2">🎧 No headphones or external devices</li>
              <li className="flex items-start gap-2">⚠️ 3 violations = Auto submit</li>
              {sebRequired && <li className="flex items-start gap-2">🔒 Exam must run in Safe Exam Browser</li>}
              {sessionBindingEnabled && <li className="flex items-start gap-2">🖥️ Exam bound to this device only</li>}
            </ul>
          </Card>

          {/* Submit Button */}
          <Button
            onClick={handleSubmit}
            disabled={isSubmitted}
            className="w-full mt-6"
            size="lg"
          >
            Submit Test
          </Button>
        </div>
      </main>

      {/* Submit Confirmation Modal */}
      {showSubmitModal && (
        <Modal
          isOpen={showSubmitModal}
          onClose={() => setShowSubmitModal(false)}
          title="Submit Test?"
          size="md"
        >
          <p className="text-black/60 text-sm mb-6">
            You have answered <span className="font-bold text-primary-600">{answeredCount}</span> out of <span className="font-bold">{questions.length}</span> questions.
            {answeredCount < questions.length && (
              <span className="text-warning-600 ml-2">({questions.length - answeredCount} unanswered)</span>
            )}
          </p>
          <div className="flex gap-3">
            <Button
              variant="ghost"
              onClick={() => setShowSubmitModal(false)}
              className="flex-1"
            >
              Review Answers
            </Button>
            <Button
              variant="primary"
              onClick={confirmSubmit}
              className="flex-1"
            >
              Confirm Submit
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}