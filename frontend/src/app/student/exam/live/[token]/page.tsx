'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { lmsApi } from '@/services/api';

type Answers = Record<string, string[]>;

interface ExamSession {
  attemptId: string;
  examTitle: string;
  endTime: string;
  timeRemaining: number;
  violations: number;
  currentQuestionIndex: number;
  answers: Answers;
  markedForReview: string[];
  proctoring: { enabled: boolean; forceCamera: boolean; maxViolations: number };
  questions: Array<{
    id: string;
    questionNumber: number;
    questionText: string;
    questionType: 'MCQ' | 'MSQ' | 'NUMERIC';
    options: Array<{ id: string; optionText: string; optionOrder: number }>;
    marks: number;
    negativeMarks: number;
    sectionName?: string;
  }>;
  sections: Array<{ id: string; name: string; questionCount: number; marks: number }>;
  studentInfo: { name: string; rollNumber: string; admitCardNumber: string; centerName: string };
}

interface ExamState {
  currentQuestionIndex: number;
  answers: Answers;
  markedForReview: string[];
  timeRemaining: number;
  violations: number;
  isSubmitted: boolean;
  isAutoSubmitted: boolean;
}

type ProctorEvent = { type: 'tab_switch' | 'copy_paste' | 'devtools_open' | 'camera_on' | 'camera_blocked'; message: string };

const statusOf = (error: unknown) => (error as { status?: number })?.status;
const messageOf = (error: unknown, fallback: string) => (error instanceof Error && error.message) || fallback;

export default function LiveExamPage() {
  const { token } = useParams<{ token: string }>();
  return <LiveExam key={token} token={token} />;
}

function LiveExam({ token }: { token: string }) {
  const router = useRouter();

  const [examSession, setExamSession] = useState<ExamSession | null>(null);
  const [examState, setExamState] = useState<ExamState>({
    currentQuestionIndex: 0,
    answers: {},
    markedForReview: [],
    timeRemaining: 0,
    violations: 0,
    isSubmitted: false,
    isAutoSubmitted: false
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [showViolationWarning, setShowViolationWarning] = useState(false);
  const [violationMessage, setViolationMessage] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'connecting' | 'disconnected'>('connecting');

  // Timers and browser events outlive a render, so they read the current exam from here.
  const latest = useRef(examState);
  latest.current = examState;
  const deadline = useRef(0);
  const savedDraft = useRef('');
  const saving = useRef<Promise<void> | null>(null);
  const closed = useRef(false);
  const submitting = useRef(false);
  const retryAt = useRef(0);
  const events = useRef<ProctorEvent[]>([]);
  const sendingEvents = useRef(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  const attemptId = examSession?.attemptId;

  const draft = () => ({
    answers: latest.current.answers,
    markedForReview: latest.current.markedForReview,
    currentQuestionIndex: latest.current.currentQuestionIndex
  });

  useEffect(() => {
    let active = true;
    lmsApi.startExamSession(token).then(({ data }: { data: ExamSession }) => {
      if (!active) return;
      // The server decides when the exam ends; reloading the page does not add time.
      deadline.current = performance.now() + data.timeRemaining * 1000;
      savedDraft.current = JSON.stringify({ answers: data.answers, markedForReview: data.markedForReview, currentQuestionIndex: data.currentQuestionIndex });
      setExamSession(data);
      setConnectionStatus('connected');
      setExamState(prev => ({
        ...prev,
        answers: data.answers,
        markedForReview: data.markedForReview,
        currentQuestionIndex: data.currentQuestionIndex,
        timeRemaining: data.timeRemaining,
        violations: data.violations
      }));
    }).catch((e: unknown) => {
      if (active) setError(messageOf(e, 'Failed to load exam'));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [token]);

  const leave = useCallback(() => {
    closed.current = true;
    router.replace(`/student/exam/result/${attemptId}`);
  }, [attemptId, router]);

  const save = useCallback((): Promise<void> => {
    if (!attemptId || closed.current) return Promise.resolve();
    if (saving.current) return saving.current;
    const body = draft();
    const key = JSON.stringify(body);
    if (key === savedDraft.current) return Promise.resolve();
    saving.current = lmsApi.saveExamAnswers(attemptId, body).then(() => {
      savedDraft.current = key;
      setSaveMessage(`Saved ${new Date().toLocaleTimeString()}`);
      setConnectionStatus('connected');
    }).catch((e: unknown) => {
      // The exam was submitted or ended elsewhere: the result page says what happened.
      if (statusOf(e) === 409 || statusOf(e) === 403) leave();
      else {
        setSaveMessage('Not saved yet. Trying again…');
        setConnectionStatus('disconnected');
      }
    }).finally(() => { saving.current = null; });
    return saving.current;
  }, [attemptId, leave]);

  const submitExam = useCallback(async (autoSubmitted = false) => {
    if (!attemptId || submitting.current || closed.current) return;
    submitting.current = true;
    setSubmitError('');
    setShowSubmitConfirm(false);
    setExamState(prev => ({ ...prev, isSubmitted: true, isAutoSubmitted: autoSubmitted }));
    try {
      await saving.current;
      if (closed.current) return;
      await lmsApi.submitExam(attemptId, draft());
      leave();
    } catch (e: unknown) {
      retryAt.current = performance.now() + 5000;
      setSubmitError(messageOf(e, 'Failed to submit exam'));
      setExamState(prev => ({ ...prev, isSubmitted: false, isAutoSubmitted: false }));
    } finally {
      submitting.current = false;
    }
  }, [attemptId, leave]);

  const sendEvents = useCallback(async () => {
    if (!attemptId || sendingEvents.current || closed.current || !events.current.length) return;
    sendingEvents.current = true;
    const batch = events.current.slice(0, 50);
    try {
      await save();
      const { data } = await lmsApi.submitProctoringEvents(attemptId, batch);
      events.current = events.current.slice(batch.length);
      setExamState(prev => ({ ...prev, violations: data.violations, isAutoSubmitted: data.closed || prev.isAutoSubmitted }));
      if (data.closed) { closed.current = true; setTimeout(leave, 3000); }
    } catch { /* kept in the queue and sent again with the next save */ }
    finally { sendingEvents.current = false; }
  }, [attemptId, leave, save]);

  // Countdown and autosave
  useEffect(() => {
    if (!attemptId) return;
    const clock = setInterval(() => {
      const timeRemaining = Math.max(0, Math.ceil((deadline.current - performance.now()) / 1000));
      setExamState(prev => prev.timeRemaining === timeRemaining ? prev : { ...prev, timeRemaining });
      if (!timeRemaining && performance.now() >= retryAt.current) void submitExam(true);
    }, 1000);
    const autosave = setInterval(() => { void save(); void sendEvents(); }, 10000);
    return () => { clearInterval(clock); clearInterval(autosave); };
  }, [attemptId, save, sendEvents, submitExam]);

  // Proctoring
  const proctored = Boolean(examSession?.proctoring.enabled);
  useEffect(() => {
    if (!attemptId || !proctored) return;
    const violation = (type: ProctorEvent['type'], message: string) => {
      if (closed.current || submitting.current) return;
      events.current.push({ type, message });
      setViolationMessage(message);
      setShowViolationWarning(true);
      void sendEvents();
    };
    const visibility = () => { if (document.hidden) violation('tab_switch', 'You left the exam tab or window.'); };
    const clipboard = (event: ClipboardEvent) => { event.preventDefault(); violation('copy_paste', 'Copy and paste are not allowed during the exam.'); };
    const menu = (event: MouseEvent) => event.preventDefault();
    const keys = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const modifier = event.ctrlKey || event.metaKey;
      if (key === 'f12' || (modifier && (event.shiftKey || event.altKey) && ['i', 'j', 'c'].includes(key)) || (modifier && key === 'u')) {
        event.preventDefault();
        violation('devtools_open', 'Developer tools are not allowed during the exam.');
      }
    };
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('copy', clipboard);
    document.addEventListener('cut', clipboard);
    document.addEventListener('paste', clipboard);
    document.addEventListener('contextmenu', menu);
    document.addEventListener('keydown', keys);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('copy', clipboard);
      document.removeEventListener('cut', clipboard);
      document.removeEventListener('paste', clipboard);
      document.removeEventListener('contextmenu', menu);
      document.removeEventListener('keydown', keys);
    };
  }, [attemptId, proctored, sendEvents]);

  // Camera preview. The picture stays in this browser; the invigilator only sees whether the camera is on.
  const needsCamera = Boolean(examSession?.proctoring.forceCamera);
  useEffect(() => {
    if (!attemptId || !needsCamera) return;
    let active = true;
    const report = (type: 'camera_on' | 'camera_blocked', message: string) => {
      events.current.push({ type, message });
      setCameraError(type === 'camera_on' ? '' : message);
      void sendEvents();
    };
    (async () => {
      try {
        const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
        if (!active) { media.getTracks().forEach(track => track.stop()); return; }
        stream.current = media;
        if (videoRef.current) videoRef.current.srcObject = media;
        media.getVideoTracks()[0]?.addEventListener('ended', () => { if (active) report('camera_blocked', 'The camera was turned off.'); });
        report('camera_on', 'Camera is on.');
      } catch {
        if (active) report('camera_blocked', 'The camera is not available.');
      }
    })();
    return () => {
      active = false;
      stream.current?.getTracks().forEach(track => track.stop());
      stream.current = null;
    };
  }, [attemptId, needsCamera, sendEvents]);

  // Handle answer change
  const handleAnswerChange = useCallback((questionId: string, answerIds: string[]) => {
    if (submitting.current || closed.current) return;
    setExamState(prev => ({
      ...prev,
      answers: { ...prev.answers, [questionId]: answerIds }
    }));
  }, []);

  // Handle mark for review
  const handleMarkReview = useCallback((questionId: string) => {
    setExamState(prev => {
      const marked = prev.markedForReview.includes(questionId);
      return {
        ...prev,
        markedForReview: marked
          ? prev.markedForReview.filter(id => id !== questionId)
          : [...prev.markedForReview, questionId]
      };
    });
  }, []);

  // Navigate to question
  const goToQuestion = useCallback((index: number) => {
    if (index >= 0 && index < (examSession?.questions.length || 0)) {
      setExamState(prev => ({ ...prev, currentQuestionIndex: index }));
    }
  }, [examSession?.questions.length]);

  // Navigation helpers
  const goToPrevious = () => goToQuestion(examState.currentQuestionIndex - 1);
  const goToNext = () => goToQuestion(examState.currentQuestionIndex + 1);

  // Format time
  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Get current question
  const currentQuestion = examSession?.questions[examState.currentQuestionIndex];

  // Calculate progress
  const answeredCount = Object.keys(examState.answers).filter(k => examState.answers[k].length > 0).length;
  const progress = examSession ? (answeredCount / examSession.questions.length) * 100 : 0;

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-t-3 border-blue-600 mx-auto mb-4"></div>
          <p className="text-black">Loading exam session...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="max-w-md w-full p-8 bg-white rounded-2xl border border-rose-200 text-center shadow-lg">
          <div className="text-6xl mb-4">⚠️</div>
          <h2 className="text-xl font-bold text-rose-700 mb-2">Error</h2>
          <p className="text-black text-sm mb-6">{error}</p>
          <div className="flex justify-center gap-3">
            <Link href="/student/exam/results" className="px-5 py-2.5 rounded-xl border border-black/20 text-black text-xs font-semibold">
              My Results
            </Link>
            <Link href="/student/dashboard" className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold">
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!examSession) return null;

  // Exam submitted - redirect to result
  if (examState.isSubmitted && !examState.isAutoSubmitted) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-t-3 border-emerald-600 mx-auto mb-4"></div>
          <p className="text-black">Submitting exam...</p>
        </div>
      </div>
    );
  }

  const timeColor = examState.timeRemaining < 300 ? 'text-rose-600' : examState.timeRemaining < 600 ? 'text-amber-600' : 'text-emerald-600';
  const violationColor = examState.violations >= 2 ? 'text-rose-600' : examState.violations >= 1 ? 'text-amber-600' : 'text-emerald-600';

  return (
    <div className="min-h-screen bg-white flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-black/20 sticky top-0 z-40 shadow-sm">
        <div className="max-w-full mx-auto px-4">
          <div className="flex items-center justify-between h-16">
            {/* Left: Exam Info */}
            <div className="flex items-center gap-4">
              <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white text-sm font-bold">📝</div>
              <div>
                <h1 className="text-sm font-bold text-black truncate max-w-xs">{examSession.examTitle}</h1>
                <p className="text-[10px] text-black/70">{examSession.studentInfo.name} • {examSession.studentInfo.rollNumber}</p>
              </div>
            </div>

            {/* Center: Timer */}
            <div className="flex items-center gap-4">
              <div className="text-center">
                <p className={`text-2xl font-mono font-bold ${timeColor} tabular-nums`}>{formatTime(examState.timeRemaining)}</p>
                <p className="text-[10px] text-black/70 uppercase tracking-wider">Time Remaining</p>
              </div>

              {/* Connection Status */}
              <div className={`flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${
                connectionStatus === 'connected' ? 'bg-emerald-100 text-emerald-700' :
                connectionStatus === 'connecting' ? 'bg-amber-100 text-amber-700' :
                'bg-rose-100 text-rose-700'
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${connectionStatus === 'connected' ? 'bg-emerald-500' : 'bg-amber-500'}`}></span>
                {connectionStatus === 'connected' ? 'Live' : connectionStatus === 'connecting' ? 'Connecting...' : 'Offline'}
              </div>

              {/* Violations */}
              {examSession.proctoring.enabled && (
                <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-black/20`}>
                  <span className="text-[10px] text-black/70 uppercase">Violations</span>
                  <span className={`text-lg font-bold ${violationColor}`}>{examState.violations} / {examSession.proctoring.maxViolations}</span>
                </div>
              )}
            </div>

            {/* Right: Progress & Actions */}
            <div className="flex items-center gap-3">
              {/* Progress Ring */}
              <div className="relative w-14 h-14">
                <svg className="w-full h-full transform -rotate-90">
                  <circle
                    cx="28" cy="28" r="24"
                    fill="none" stroke="#000000" strokeWidth="4"
                  />
                  <circle
                    cx="28" cy="28" r="24"
                    fill="none" stroke="#3b82f6" strokeWidth="4"
                    strokeLinecap="round"
                    strokeDasharray={`${progress * 1.508} 150.8`}
                    className="transition-all duration-500"
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-xs font-bold text-black">{Math.round(progress)}%</span>
                </div>
              </div>

              {/* Submit Button */}
              <button
                onClick={() => setShowSubmitConfirm(true)}
                disabled={examState.isSubmitted}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 flex items-center gap-1"
              >
                <span>✅</span> Submit
              </button>
            </div>
          </div>
        </div>

        {/* Question Palette */}
        <div className="px-4 py-3 border-t border-black/20 overflow-x-auto">
          <div className="flex items-center gap-2 min-w-max">
            {examSession.sections.map((section, sectionIdx) => (
              <div key={section.id} className="flex items-center gap-2 mr-4">
                <span className="text-[10px] font-semibold text-black/70 uppercase px-2 py-1 bg-white rounded">{section.name}</span>
                {examSession.questions
                  .filter(q => q.sectionName === section.name)
                  .map((q, qIdx) => {
                    const globalIdx = examSession.questions.findIndex(question => question.id === q.id);
                    const answered = examState.answers[q.id]?.length > 0;
                    const marked = examState.markedForReview.includes(q.id);
                    const isCurrent = globalIdx === examState.currentQuestionIndex;

                    return (
                      <button
                        key={q.id}
                        onClick={() => goToQuestion(globalIdx)}
                        className={`w-8 h-8 rounded-lg text-[10px] font-bold transition-all flex items-center justify-center relative ${
                          isCurrent ? 'bg-blue-600 text-white shadow-lg' :
                          answered ? marked ? 'bg-amber-100 text-amber-700 border border-amber-300' :
                                     'bg-emerald-100 text-emerald-700' :
                          marked ? 'bg-amber-100 text-amber-700 border border-amber-300' :
                          'bg-white text-black/50 hover:bg-black/20'
                        }`}
                        title={answered ? (marked ? 'Answered & Marked' : 'Answered') : (marked ? 'Marked for Review' : 'Not Answered')}
                      >
                        {q.questionNumber}
                        {marked && <span className="absolute -top-1 -right-1 w-3 h-3 bg-amber-500 rounded-full" />}
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>
      </header>

      {(submitError || cameraError || saveMessage) && (
        <div role="status" className="px-4 py-2 text-xs border-b border-black/10 flex flex-wrap gap-x-6 gap-y-1">
          {submitError && <span className="font-semibold text-rose-700">Not submitted: {submitError} Please try again.</span>}
          {cameraError && <span className="text-amber-700">{cameraError}</span>}
          {saveMessage && <span className="text-black/60">{saveMessage}</span>}
        </div>
      )}

      {/* Main Exam Area */}
      <main className="flex-1 overflow-hidden flex">
        {/* Left: Question Panel */}
        <div className="w-full lg:w-3/4 p-4 lg:p-6 overflow-y-auto">
          {currentQuestion && (
            <div className="max-w-3xl mx-auto">
              {/* Question Header */}
              <div className="flex items-start justify-between gap-4 mb-4 p-4 bg-white rounded-xl">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center text-sm font-bold">
                    {currentQuestion.questionNumber}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-black/70">
                      {currentQuestion.sectionName ? `${currentQuestion.sectionName} • ` : ''}
                      {currentQuestion.questionType} • {currentQuestion.marks} marks
                    </p>
                    <p className="text-[11px] text-black/50">
                      {currentQuestion.negativeMarks > 0 ? `Negative: ${currentQuestion.negativeMarks} marks` : 'No negative marking'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleMarkReview(currentQuestion.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 ${
                      examState.markedForReview.includes(currentQuestion.id)
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-white text-black/60 hover:bg-black/20'
                    }`}
                  >
                    {examState.markedForReview.includes(currentQuestion.id) ? '🔖' : '🔖'} Mark
                  </button>
                  <button
                    onClick={goToPrevious}
                    disabled={examState.currentQuestionIndex === 0}
                    className="p-2 rounded-lg bg-white border border-black/20 hover:bg-white disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    ←
                  </button>
                  <button
                    onClick={goToNext}
                    disabled={examState.currentQuestionIndex >= (examSession.questions.length - 1)}
                    className="p-2 rounded-lg bg-white border border-black/20 hover:bg-white disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    →
                  </button>
                </div>
              </div>

              {/* Question Text */}
              <div className="mb-6 p-6 bg-white border border-black/20 rounded-xl">
                <div className="prose prose-slate max-w-none">
                  <p className="text-lg text-black whitespace-pre-line">{currentQuestion.questionText}</p>
                </div>
              </div>

              {/* Options */}
              <div className="space-y-3">
                {currentQuestion.options.map((option) => {
                  const isSelected = examState.answers[currentQuestion.id]?.includes(option.id);
                  const isMultiSelect = currentQuestion.questionType === 'MSQ';

                  return (
                    <button
                      key={option.id}
                      onClick={() => {
                        const currentAnswers = examState.answers[currentQuestion.id] || [];
                        let newAnswers: string[];

                        if (isMultiSelect) {
                          newAnswers = currentAnswers.includes(option.id)
                            ? currentAnswers.filter(id => id !== option.id)
                            : [...currentAnswers, option.id];
                        } else {
                          newAnswers = currentAnswers.includes(option.id) ? [] : [option.id];
                        }

                        handleAnswerChange(currentQuestion.id, newAnswers);
                      }}
                      className={`w-full p-4 rounded-xl border-2 transition-all text-left ${
                        isSelected
                          ? 'bg-blue-50 border-blue-500 shadow-lg shadow-blue-500/10'
                          : 'bg-white border-black/20 hover:border-black/30 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 ${
                          isMultiSelect ? 'border-black/40' : 'border-black/40'
                        } ${isSelected ? 'border-blue-500 bg-blue-500' : ''}`}>
                          {isSelected && (
                            <svg className="w-3.5 h-3.5 text-white" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                            </svg>
                          )}
                        </div>
                        <span className={`font-medium ${isSelected ? 'text-blue-700' : 'text-black/70'}`}>
                          <span className="font-mono text-black/50 mr-2">{String.fromCharCode(65 + option.optionOrder - 1)}.</span>
                          {option.optionText}
                        </span>
                      </div>
                    </button>
                  );
                })}

                {/* Numeric input for numeric questions */}
                {currentQuestion.questionType === 'NUMERIC' && (
                  <div className="p-4 bg-white rounded-xl border border-black/20">
                    <label className="block text-sm font-medium text-black/70 mb-2">Enter numeric answer:</label>
                    <input
                      type="number"
                      step="any"
                      value={examState.answers[currentQuestion.id]?.[0] || ''}
                      onChange={(e) => handleAnswerChange(currentQuestion.id, e.target.value ? [e.target.value] : [])}
                      className="w-full max-w-xs px-4 py-3 rounded-lg border border-black/30 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 text-lg font-mono"
                      placeholder="Enter your answer"
                    />
                  </div>
                )}
              </div>

              {/* Navigation */}
              <div className="mt-6 flex items-center justify-between">
                <button
                  onClick={goToPrevious}
                  disabled={examState.currentQuestionIndex === 0}
                  className="px-4 py-2 rounded-xl bg-white border border-black/30 hover:bg-white text-black/70 font-medium disabled:opacity-50 flex items-center gap-2"
                >
                  ← Previous
                </button>
                <div className="flex items-center gap-4 text-sm text-black/50">
                  <span>Question {examState.currentQuestionIndex + 1} of {examSession.questions.length}</span>
                  <span className="px-2 py-1 bg-white rounded-full">{answeredCount} Answered</span>
                </div>
                <button
                  onClick={goToNext}
                  disabled={examState.currentQuestionIndex >= examSession.questions.length - 1}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-medium disabled:opacity-50 flex items-center gap-2"
                >
                  Next →
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Section Navigator (Desktop only) */}
        <aside className="hidden lg:block w-1/4 border-l border-black/20 p-4 overflow-y-auto bg-white">
          {examSession.proctoring.forceCamera && (
            <video ref={videoRef} muted autoPlay playsInline aria-label="Your camera preview" className="mb-4 aspect-video w-full rounded-xl bg-black/10" />
          )}
          <h3 className="text-sm font-bold text-black/70 uppercase tracking-wider mb-4 px-2">Section Navigator</h3>
          <div className="space-y-3">
            {examSession.sections.map((section) => (
              <div key={section.id} className="bg-white rounded-xl p-3 border border-black/20">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-sm font-semibold text-black">{section.name}</h4>
                  <span className="text-xs text-black/50">{section.marks} marks</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {examSession.questions
                    .filter(q => q.sectionName === section.name)
                    .map((q) => {
                      const globalIdx = examSession.questions.findIndex(question => question.id === q.id);
                      const answered = examState.answers[q.id]?.length > 0;
                      const marked = examState.markedForReview.includes(q.id);
                      const isCurrent = globalIdx === examState.currentQuestionIndex;

                      return (
                        <button
                          key={q.id}
                          onClick={() => goToQuestion(globalIdx)}
                          className={`w-7 h-7 rounded-lg text-[10px] font-bold transition-all flex items-center justify-center relative ${
                            isCurrent ? 'bg-blue-600 text-white' :
                            answered ? marked ? 'bg-amber-100 text-amber-700 border border-amber-300' :
                                       'bg-emerald-100 text-emerald-700' :
                            marked ? 'bg-amber-100 text-amber-700 border border-amber-300' :
                            'bg-white text-black/50 hover:bg-black/20'
                          }`}
                          title={String(q.questionNumber)}
                        >
                          {q.questionNumber}
                          {marked && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-amber-500 rounded-full" />}
                        </button>
                      );
                    })}
                </div>
              </div>
            ))}
          </div>

          {/* Legend */}
          <div className="mt-6 p-3 bg-white rounded-xl border border-black/20">
            <h4 className="text-xs font-bold text-black/70 mb-3">Legend</h4>
            <div className="space-y-2 text-xs text-black/60">
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 rounded-lg bg-blue-600"></div>
                <span>Current Question</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 rounded-lg bg-emerald-100 border border-emerald-300"></div>
                <span>Answered</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 rounded-lg bg-amber-100 border border-amber-300 relative">
                  <span className="absolute -top-1 -right-1 w-2 h-2 bg-amber-500 rounded-full"></span>
                </div>
                <span>Marked for Review</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 rounded-lg bg-white border border-black/30"></div>
                <span>Not Answered</span>
              </div>
            </div>
          </div>
        </aside>
      </main>

      {/* Violation Warning Modal */}
      {showViolationWarning && !examState.isAutoSubmitted && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full text-center shadow-2xl border border-rose-200">
            <div className="w-16 h-16 mx-auto mb-4 bg-rose-100 rounded-full flex items-center justify-center">
              <span className="text-3xl">⚠️</span>
            </div>
            <h3 className="text-lg font-bold text-rose-700 mb-2">Proctoring Violation Detected</h3>
            <p className="text-sm text-black/60 mb-4">{violationMessage}</p>
            <p className="text-xs text-rose-600 mb-4">
              Violations: {examState.violations} / {examSession.proctoring.maxViolations}
            </p>
            <p className="text-xs text-black/50 mb-6">
              Your exam is submitted automatically at {examSession.proctoring.maxViolations} violations.
            </p>
            <button
              onClick={() => setShowViolationWarning(false)}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold"
            >
              I Understand - Continue Exam
            </button>
          </div>
        </div>
      )}

      {/* Submit Confirmation Modal */}
      {showSubmitConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl">
            <h3 className="text-lg font-bold text-black mb-2 text-center">Submit Exam?</h3>
            <p className="text-sm text-black/60 text-center mb-6">
              You have answered <strong>{answeredCount}</strong> out of <strong>{examSession.questions.length}</strong> questions.
              {examState.markedForReview.length > 0 && ` ${examState.markedForReview.length} marked for review.`}
            </p>

            <div className="grid grid-cols-2 gap-2 mb-4">
              <div className="p-2 bg-emerald-50 rounded-lg text-center">
                <p className="text-2xl font-bold text-emerald-700">{answeredCount}</p>
                <p className="text-xs text-emerald-600">Answered</p>
              </div>
              <div className="p-2 bg-amber-50 rounded-lg text-center">
                <p className="text-2xl font-bold text-amber-700">{examState.markedForReview.length}</p>
                <p className="text-xs text-amber-600">Marked</p>
              </div>
              <div className="p-2 bg-rose-50 rounded-lg text-center">
                <p className="text-2xl font-bold text-rose-700">{examSession.questions.length - answeredCount}</p>
                <p className="text-xs text-rose-600">Unanswered</p>
              </div>
              <div className="p-2 bg-white rounded-lg text-center">
                <p className="text-2xl font-bold text-black/70">{examSession.questions.length}</p>
                <p className="text-xs text-black/60">Total</p>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowSubmitConfirm(false)}
                className="flex-1 py-2.5 rounded-xl border border-black/30 hover:bg-white text-black/70 font-semibold"
              >
                Review Answers
              </button>
              <button
                onClick={() => submitExam(false)}
                disabled={examState.isSubmitted}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
              >
                {examState.isSubmitted ? 'Submitting...' : 'Confirm Submit'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auto-submit notification */}
      {examState.isAutoSubmitted && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center shadow-2xl">
            <div className="w-20 h-20 mx-auto mb-4 bg-amber-100 rounded-full flex items-center justify-center">
              <span className="text-4xl">⏰</span>
            </div>
            <h3 className="text-xl font-bold text-black mb-2">Exam Auto-Submitted</h3>
            <p className="text-black/60 mb-6">
              {examState.violations >= examSession.proctoring.maxViolations
                ? `Maximum proctoring violations (${examSession.proctoring.maxViolations}) reached.`
                : 'Time expired.'}
            </p>
            <p className="text-sm text-black/50">Your answers have been saved. Redirecting to results...</p>
          </div>
        </div>
      )}
    </div>
  );
}
