'use client';

import { useState, useEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { lmsApi } from '@/services/api';
import Link from 'next/link';

interface ExamToken {
  examId: string;
  attemptId: string;
  token: string;
  examTitle: string;
  examDate: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  centerName: string;
  duration: number;
  requiresSEB: boolean;
  requiresCamera: boolean;
  requiresMic: boolean;
  proctoringLevel: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH';
  instructions: string;
}

interface CheckResult {
  name: string;
  status: 'pending' | 'pass' | 'fail' | 'warning';
  message: string;
  details?: string;
  autoFix?: () => Promise<void>;
}

function PreExamCheckPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';

  const [examInfo, setExamInfo] = useState<ExamToken | null>(null);
  const [checks, setChecks] = useState<CheckResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [validatingToken, setValidatingToken] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [allPassed, setAllPassed] = useState(false);
  const [startExam, setStartExam] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Validate token on load
  useEffect(() => {
    validateToken();
  }, [token]);

  const validateToken = async () => {
    if (!token) {
      setError('Invalid or missing exam token');
      setValidatingToken(false);
      return;
    }
    try {
      const res = await lmsApi.validateExamToken(token);
      if (res.success && res.data) {
        setExamInfo(res.data);
        initializeChecks();
      } else {
        setError(res.error || 'Invalid exam token. Token may have expired or already been used.');
      }
    } catch (e: any) {
      setError(e.message || 'Failed to validate exam token');
    } finally {
      setValidatingToken(false);
    }
  };

  const initializeChecks = () => {
    const checkList: CheckResult[] = [
      { name: 'Browser Compatibility', status: 'pending', message: 'Checking browser support...' },
      { name: 'Camera Access', status: 'pending', message: 'Checking camera permission...' },
      { name: 'Microphone Access', status: 'pending', message: 'Checking microphone permission...' },
      { name: 'Screen Resolution', status: 'pending', message: 'Checking display resolution...' },
      { name: 'Internet Connection', status: 'pending', message: 'Testing network connectivity...' },
      { name: 'SEB Compatibility', status: 'pending', message: 'Checking Safe Exam Browser...' },
      { name: 'Device Fingerprint', status: 'pending', message: 'Verifying device registration...' },
      { name: 'VPN/Proxy Detection', status: 'pending', message: 'Checking for VPN/Proxy...' },
    ];
    setChecks(checkList);
    runAllChecks();
  };

  const runAllChecks = async () => {
    if (!examInfo) return;

    // Run checks sequentially with small delays for UI feedback
    await runCheck(0, checkBrowser);
    await runCheck(1, () => checkCamera(examInfo.requiresCamera));
    await runCheck(2, () => checkMicrophone(examInfo.requiresMic));
    await runCheck(3, checkScreenResolution);
    await runCheck(4, checkInternetConnection);
    await runCheck(5, () => checkSEB(examInfo.requiresSEB));
    await runCheck(6, checkDeviceFingerprint);
    await runCheck(7, checkVPNProxy);

    const passed = checks.every(c => c.status === 'pass');
    setAllPassed(passed);
    setLoading(false);
  };

  const runCheck = async (index: number, checkFn: () => Promise<Partial<CheckResult>>) => {
    setChecks(prev => prev.map((c, i) => i === index ? { ...c, status: 'pending', message: 'Checking...' } : c));
    await new Promise(r => setTimeout(r, 300));
    try {
      const result = await checkFn();
      setChecks(prev => prev.map((c, i) => i === index ? { ...c, ...result, status: result.status || 'pass' } : c));
    } catch (e: any) {
      setChecks(prev => prev.map((c, i) => i === index ? { ...c, status: 'fail', message: e.message || 'Check failed' } : c));
    }
  };

  const checkBrowser = async (): Promise<Partial<CheckResult>> => {
    const ua = navigator.userAgent;
    const isChrome = /Chrome\/(\d+)/.test(ua);
    const isEdge = /Edg\/(\d+)/.test(ua);
    const isFirefox = /Firefox\/(\d+)/.test(ua);
    const isSafari = /Safari\/(\d+)/.test(ua) && !isChrome && !isEdge;

    let version = 0;
    const match = ua.match(/(?:Chrome|Edg|Firefox|Safari)\/(\d+)/);
    if (match) version = parseInt(match[1], 10);

    const supported = (isChrome || isEdge) && version >= 100 || isFirefox && version >= 90 || isSafari && version >= 15;

    return {
      status: supported ? 'pass' : 'fail',
      message: supported ? `Supported browser detected (${isChrome ? 'Chrome' : isEdge ? 'Edge' : isFirefox ? 'Firefox' : 'Safari'} ${version})` : `Unsupported browser. Use Chrome 100+, Edge 100+, Firefox 90+, or Safari 15+`,
      details: `User Agent: ${ua.substring(0, 100)}...`
    };
  };

  const checkCamera = async (required: boolean): Promise<Partial<CheckResult>> => {
    if (!required) {
      return { status: 'pass', message: 'Camera not required for this exam', details: 'Proctoring level does not require camera' };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 }
        }
      });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const track = stream.getVideoTracks()[0];
      const settings = track.getSettings();

      return {
        status: 'pass',
        message: 'Camera access granted',
        details: `Device: ${track.label || 'Default'} | Resolution: ${settings.width}x${settings.height} | FPS: ${settings.frameRate || 'Auto'}`
      };
    } catch (e: any) {
      return {
        status: 'fail',
        message: 'Camera access denied or not available',
        details: e.name === 'NotAllowedError' ? 'Please allow camera permission in browser settings' : e.message
      };
    }
  };

  const checkMicrophone = async (required: boolean): Promise<Partial<CheckResult>> => {
    if (!required) {
      return { status: 'pass', message: 'Microphone not required for this exam', details: 'Proctoring level does not require microphone' };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getAudioTracks().forEach(t => t.stop());

      return {
        status: 'pass',
        message: 'Microphone access granted',
        details: 'Audio input device detected and accessible'
      };
    } catch (e: any) {
      return {
        status: 'fail',
        message: 'Microphone access denied or not available',
        details: e.name === 'NotAllowedError' ? 'Please allow microphone permission in browser settings' : e.message
      };
    }
  };

  const checkScreenResolution = async (): Promise<Partial<CheckResult>> => {
    const width = window.screen.width;
    const height = window.screen.height;
    const minWidth = 1366;
    const minHeight = 768;
    const isOk = width >= minWidth && height >= minHeight;

    return {
      status: isOk ? 'pass' : 'warning',
      message: isOk ? `Screen resolution: ${width}x${height} ✓` : `Screen resolution: ${width}x${height} (Minimum: ${minWidth}x${minHeight})`,
      details: `Viewport: ${window.innerWidth}x${window.innerHeight} | Device Pixel Ratio: ${window.devicePixelRatio}`
    };
  };

  const checkInternetConnection = async (): Promise<Partial<CheckResult>> => {
    const start = performance.now();
    try {
      await fetch('/api/health', { method: 'HEAD', cache: 'no-cache' });
      const latency = Math.round(performance.now() - start);

      let status: 'pass' | 'warning' = 'pass';
      if (latency > 500) status = 'warning';

      return {
        status,
        message: `Connection OK • Latency: ${latency}ms`,
        details: latency > 500 ? 'High latency detected. Wired connection recommended.' : 'Network latency within acceptable limits'
      };
    } catch {
      return {
        status: 'fail',
        message: 'No internet connection',
        details: 'Unable to reach exam server. Check your network connection.'
      };
    }
  };

  const checkSEB = async (required: boolean): Promise<Partial<CheckResult>> => {
    if (!required) {
      return { status: 'pass', message: 'SEB not required for this exam', details: 'Exam can be taken in regular browser' };
    }

    // Check if running in SEB
    const isSEB = typeof window !== 'undefined' && (window as any).sebExamKey !== undefined;

    return {
      status: isSEB ? 'pass' : 'fail',
      message: isSEB ? 'Safe Exam Browser detected' : 'Safe Exam Browser (SEB) required but not detected',
      details: isSEB ? 'Running in SEB mode with exam key validation' : 'Download and launch exam through SEB client. Regular browser not allowed.',
      autoFix: isSEB ? undefined : async () => {
        window.open('https://safeexambrowser.org/download/', '_blank');
      }
    };
  };

  const checkDeviceFingerprint = async (): Promise<Partial<CheckResult>> => {
    try {
      // Generate fingerprint
      const canvas = document.createElement('canvas');
      canvas.width = 200;
      canvas.height = 50;
      const ctx = canvas.getContext('2d')!;
      ctx.textBaseline = 'top';
      ctx.font = '14px Arial';
      ctx.fillText('Device Fingerprint Test', 2, 2);
      const canvasFp = canvas.toDataURL();

      const gl = canvas.getContext('webgl');
      const webglFp = gl ? `${gl.getParameter(gl.VENDOR)}~${gl.getParameter(gl.RENDERER)}` : 'no-webgl';

      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const oscillator = audioCtx.createOscillator();
      const analyser = audioCtx.createAnalyser();
      oscillator.connect(analyser);
      analyser.connect(audioCtx.destination);
      oscillator.frequency.value = 10000;
      oscillator.start(0);
      oscillator.stop(0.01);
      const audioFp = 'audio-context-available';
      audioCtx.close();

      const fpString = `${canvasFp.substring(0,50)}|${webglFp}|${audioFp}`;
      const hashBuffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(fpString));
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const fingerprint = hashArray.map(b => b.toString(16).padStart(2, '0')).join('').substring(0, 32);

      // Send to backend for validation
      const res = await lmsApi.validateDeviceFingerprint(token, fingerprint);

      return {
        status: res.success ? 'pass' : 'fail',
        message: res.success ? 'Device fingerprint verified' : 'Device not registered for this exam',
        details: `Fingerprint: ${fingerprint} | ${res.success ? 'Authorized device' : res.message || 'Register this device first'}`
      };
    } catch (e: any) {
      return {
        status: 'fail',
        message: 'Device fingerprint check failed',
        details: e.message
      };
    }
  };

  const checkVPNProxy = async (): Promise<Partial<CheckResult>> => {
    try {
      const res = await lmsApi.checkVPNProxy();
      return {
        status: res.data?.isVPN ? 'fail' : 'pass',
        message: res.data?.isVPN ? 'VPN/Proxy detected - Access denied' : 'No VPN/Proxy detected',
        details: res.data?.isVPN ? `Detected: ${res.data.type} (${res.data.country})` : 'Direct connection confirmed'
      };
    } catch {
      return {
        status: 'warning',
        message: 'VPN/Proxy check skipped',
        details: 'Could not verify connection type. Proceeding with caution.'
      };
    }
  };

  const handleStartExam = () => {
    if (allPassed) {
      setStartExam(true);
      // Navigate to live exam page with token
      router.push(`/student/exam/live/${token}`);
    }
  };

  const handleRetry = (index: number) => {
    const checkFns = [
      checkBrowser,
      () => checkCamera(examInfo?.requiresCamera || false),
      () => checkMicrophone(examInfo?.requiresMic || false),
      checkScreenResolution,
      checkInternetConnection,
      () => checkSEB(examInfo?.requiresSEB || false),
      checkDeviceFingerprint,
      checkVPNProxy
    ];
    runCheck(index, checkFns[index]);
  };

  if (validatingToken) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-t-3 border-blue-600 mx-auto mb-4"></div>
          <p className="text-black">Validating exam token...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="max-w-md w-full p-8 bg-white rounded-2xl border border-rose-200 text-center shadow-lg">
          <div className="text-6xl mb-4">🚫</div>
          <h2 className="text-xl font-bold text-rose-700 mb-2">Access Denied</h2>
          <p className="text-black text-sm mb-6">{error}</p>
          <div className="space-y-2 text-xs text-black">
            <p>Please contact your exam center invigilator</p>
            <p>Or check your admit card for the correct token</p>
          </div>
          <Link
            href="/student/dashboard"
            className="mt-6 inline-block px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  if (!examInfo) {
    return null;
  }

  const passedCount = checks.filter(c => c.status === 'pass').length;
  const failCount = checks.filter(c => c.status === 'fail').length;
  const warningCount = checks.filter(c => c.status === 'warning').length;

  return (
    <div className="min-h-screen bg-white py-8">
      <div className="max-w-4xl mx-auto px-4">
        {/* Header */}
        <div className="mb-8">
          <Link
            href="/student/dashboard"
            className="text-xs font-semibold text-black hover:text-black transition-colors mb-2 inline-block"
          >
            ← Back to Dashboard
          </Link>
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-xl bg-blue-600 flex items-center justify-center text-white text-2xl font-black">🔍</div>
            <div>
              <h1 className="text-2xl font-bold text-black">Pre-Exam System Check</h1>
              <p className="text-black opacity-70 text-sm">{examInfo.examTitle}</p>
            </div>
          </div>
        </div>

        {/* Exam Info Card */}
        <div className="mb-6 p-4 bg-blue-50 border border-blue-100 rounded-xl">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <p className="text-xs font-semibold text-black uppercase">Date</p>
              <p className="font-medium text-black">{new Date(examInfo.examDate).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-black uppercase">Shift</p>
              <p className="font-medium text-black">{examInfo.shiftName}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-black uppercase">Time</p>
              <p className="font-medium text-black">{examInfo.startTime} - {examInfo.endTime}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-black uppercase">Center</p>
              <p className="font-medium text-black truncate">{examInfo.centerName}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {examInfo.requiresSEB && <span className="px-2 py-1 text-xs font-semibold bg-purple-100 text-purple-700 rounded">🔒 SEB Required</span>}
            {examInfo.requiresCamera && <span className="px-2 py-1 text-xs font-semibold bg-blue-100 text-blue-700 rounded">📷 Camera Required</span>}
            {examInfo.requiresMic && <span className="px-2 py-1 text-xs font-semibold bg-emerald-100 text-emerald-700 rounded">🎤 Mic Required</span>}
            <span className={`px-2 py-1 text-xs font-semibold rounded ${
              examInfo.proctoringLevel === 'HIGH' ? 'bg-red-100 text-red-700' :
              examInfo.proctoringLevel === 'MEDIUM' ? 'bg-amber-100 text-amber-700' :
              'bg-white text-black/70'
            }`}>
              Proctoring: {examInfo.proctoringLevel}
            </span>
          </div>
        </div>

        {/* Progress Summary */}
        <div className="mb-6 p-4 bg-white border border-black/20 rounded-xl">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-black">System Checks</h3>
            <div className="flex items-center gap-4 text-sm">
              <span className="px-3 py-1 bg-emerald-100 text-emerald-700 rounded-full font-semibold">{passedCount} Passed</span>
              {warningCount > 0 && <span className="px-3 py-1 bg-amber-100 text-amber-700 rounded-full font-semibold">{warningCount} Warnings</span>}
              {failCount > 0 && <span className="px-3 py-1 bg-rose-100 text-rose-700 rounded-full font-semibold">{failCount} Failed</span>}
            </div>
          </div>
          <div className="h-2 bg-white rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${(passedCount / checks.length) * 100}%` }}
            />
          </div>
        </div>

        {/* Camera Preview */}
        {examInfo.requiresCamera && (
          <div className="mb-6 p-4 bg-white border border-black/20 rounded-xl">
            <h4 className="text-sm font-semibold text-black mb-3 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-blue-600"></span>
              Camera Preview
            </h4>
            <div className="relative max-w-md mx-auto">
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                className="w-full aspect-video bg-black rounded-lg"
              />
              {checks[1]?.status === 'fail' && (
                <div className="absolute inset-0 bg-black/50 rounded-lg flex items-center justify-center">
                  <div className="text-center text-white p-4">
                    <p className="font-medium">Camera Access Required</p>
                    <p className="text-sm opacity-80 mt-1">Click the camera icon in address bar to allow access</p>
                    <button
                      onClick={() => handleRetry(1)}
                      className="mt-3 px-4 py-2 bg-white text-black rounded-lg text-sm font-semibold hover:bg-white"
                    >
                      Retry Camera
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Checks List */}
        <div className="space-y-3">
          {checks.map((check, index) => (
            <div
              key={index}
              className={`p-4 rounded-xl border transition-all ${
                check.status === 'pass' ? 'bg-emerald-50 border-emerald-200' :
                check.status === 'fail' ? 'bg-rose-50 border-rose-200' :
                check.status === 'warning' ? 'bg-amber-50 border-amber-200' :
                'bg-white border-black/20 animate-pulse'
              }`}
            >
              <div className="flex items-start gap-4">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                  check.status === 'pass' ? 'bg-emerald-100 text-emerald-600' :
                  check.status === 'fail' ? 'bg-rose-100 text-rose-600' :
                  check.status === 'warning' ? 'bg-amber-100 text-amber-600' :
                  'bg-white text-black/50'
                }`}>
                  {check.status === 'pass' && '✓'}
                  {check.status === 'fail' && '✕'}
                  {check.status === 'warning' && '⚠'}
                  {check.status === 'pending' && (
                    <div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h4 className="font-semibold text-black">{check.name}</h4>
                    {check.status === 'fail' && (
                      <button
                        onClick={() => handleRetry(index)}
                        className="text-xs px-2 py-1 bg-rose-100 text-rose-700 rounded hover:bg-rose-200 transition-colors"
                      >
                        Retry
                      </button>
                    )}
                    {check.status === 'fail' && check.autoFix && (
                      <button
                        onClick={check.autoFix}
                        className="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded hover:bg-blue-200 transition-colors"
                      >
                        Fix
                      </button>
                    )}
                  </div>
                  <p className={`text-sm ${check.status === 'pass' ? 'text-emerald-700' : check.status === 'fail' ? 'text-rose-700' : check.status === 'warning' ? 'text-amber-700' : 'text-black'}`}>
                    {check.message}
                  </p>
                  {check.details && (
                    <p className="text-xs text-black/60 mt-1 font-mono">{check.details}</p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Instructions */}
        {examInfo.instructions && (
          <div className="mt-6 p-4 bg-blue-50 border border-blue-100 rounded-xl">
            <h4 className="text-sm font-semibold text-blue-800 mb-2 flex items-center gap-2">
              <span>📋</span>
              Exam Instructions
            </h4>
            <div className="text-sm text-blue-700 whitespace-pre-line">{examInfo.instructions}</div>
          </div>
        )}

        {/* Start Button */}
        <div className="mt-8 sticky bottom-0 bg-white py-6 border-t border-black/20">
          <div className="max-w-4xl mx-auto">
            {failCount > 0 ? (
              <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-center">
                <p className="text-rose-700 font-medium mb-2">Cannot Start Exam</p>
                <p className="text-rose-600 text-sm mb-4">
                  {failCount} critical check{failCount > 1 ? 's' : ''} failed. Please resolve all issues before starting.
                </p>
                <p className="text-rose-500 text-xs">Contact invigilator if you need assistance</p>
              </div>
            ) : (
              <button
                onClick={handleStartExam}
                disabled={loading || !allPassed}
                className="w-full py-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-black disabled:cursor-not-allowed text-white font-semibold text-lg transition-all shadow-lg shadow-blue-600/20 flex items-center justify-center gap-3"
              >
                {loading ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    Starting Exam...
                  </>
                ) : (
                  <>
                    <span className="text-2xl">🚀</span>
                    Start Exam Now
                  </>
                )}
              </button>
            )}

            {warningCount > 0 && failCount === 0 && (
              <p className="text-center text-xs text-amber-600 mt-3">
                ⚠️ {warningCount} warning{warningCount > 1 ? 's' : ''} detected. Exam can start but may affect proctoring quality.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// Extend API types
declare module '@/services/api' {
  interface LmsApi {
    validateExamToken: (token: string) => Promise<any>;
    validateDeviceFingerprint: (token: string, fingerprint: string) => Promise<any>;
    checkVPNProxy: () => Promise<any>;
  }
}

function PreExamCheckPageWrapper() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Loading...</div>}>
      <PreExamCheckPage />
    </Suspense>
  );
}

export default PreExamCheckPageWrapper;