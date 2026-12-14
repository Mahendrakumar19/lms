'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { lmsApi } from '@/services/api';
import QuizEngine from '@/components/lms/QuizEngine';

interface ExamSession {
  id: string;
  examId: string;
  quizId: string;
  attemptId: string;
  token: string;
  examTitle: string;
  examDescription: string;
  duration: number;
  totalQuestions: number;
  totalMarks: number;
  negativeMarking: number;
  passMarks: number;
  startTime: string;
  endTime: string;
  instructions: string;
  proctoring: {
    enabled: boolean;
    forceCamera: boolean;
    faceDetection: boolean;
    tabSwitchDetection: boolean;
    devToolsDetection: boolean;
    copyPastePrevention: boolean;
    maxViolations: number;
    sebEnforced: boolean;
  };
  questions: Array<{
    id: string;
    questionNumber: number;
    questionText: string;
    questionType: 'MCQ' | 'MSQ' | 'NUMERIC';
    options: Array<{
      id: string;
      optionText: string;
      optionOrder: number;
    }>;
    marks: number;
    negativeMarks: number;
    sectionName?: string;
    quizId?: string;
    type?: string;
    orderIndex?: number;
  }>;
  sections: Array<{
    id: string;
    name: string;
    questionCount: number;
    marks: number;
    timeLimit?: number;
  }>;
  studentInfo: {
    name: string;
    rollNumber: string;
    admitCardNumber: string;
    centerName: string;
  };
}

interface ExamState {
  currentQuestionIndex: number;
  answers: Record<string, string[]>;
  markedForReview: string[];
  timeRemaining: number;
  violations: number;
  isSubmitted: boolean;
  isAutoSubmitted: boolean;
  startTime: number;
  endTime: number;
}

export default function LiveExamPage() {
  const router = useRouter();
  const params = useParams();
  const token = params.token as string;

  const [examSession, setExamSession] = useState<ExamSession | null>(null);
  const [examState, setExamState] = useState<ExamState>({
    currentQuestionIndex: 0,
    answers: {},
    markedForReview: [],
    timeRemaining: 0,
    violations: 0,
    isSubmitted: false,
    isAutoSubmitted: false,
    startTime: 0,
    endTime: 0
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [showViolationWarning, setShowViolationWarning] = useState(false);
  const [violationMessage, setViolationMessage] = useState('');
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'connecting' | 'disconnected'>('connecting');
  const [lastSaved, setLastSaved] = useState<Date | null>(null);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const autoSaveRef = useRef<NodeJS.Timeout | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const proctoringEventsRef = useRef<Array<any>>([]);

  // Load exam session
  useEffect(() => {
    loadExamSession();
    return () => {
      cleanup();
    };
  }, [token]);

  const loadExamSession = async () => {
    if (!token) {
      setError('Invalid exam token');
      setLoading(false);
      return;
    }

    try {
      const res = await lmsApi.startExamSession(token);
      if (res.success && res.data) {
        const session = res.data;
        setExamSession(session);
        setExamState(prev => ({
          ...prev,
          timeRemaining: session.duration * 60,
          startTime: Date.now(),
          endTime: Date.now() + session.duration * 60 * 1000
        }));
        initializeProctoring();
        startTimer();
        startAutoSave();
        connectWebSocket();
      } else {
        setError(res.error || 'Failed to load exam session');
      }
    } catch (e: any) {
      setError(e.message || 'Failed to load exam');
    } finally {
      setLoading(false);
    }
  };

  const initializeProctoring = () => {
    if (!examSession?.proctoring.enabled) return;
    // QuizEngine is initialized via props, proctoring is handled internally
    // The handleViolation and handleAutoSubmit callbacks are passed via props
  };

  const handleViolation = useCallback((violation: any) => {
    const newViolations = examState.violations + 1;
    setExamState(prev => ({ ...prev, violations: newViolations }));

    // Log to proctoring events
    proctoringEventsRef.current.push({
      type: 'violation',
      violationType: violation.type,
      message: violation.message,
      timestamp: new Date().toISOString(),
      questionIndex: examState.currentQuestionIndex
    });

    // Send to server
    sendProctoringEvent({
      type: 'violation',
      violationType: violation.type,
      message: violation.message,
      questionIndex: examState.currentQuestionIndex
    });

    // Show warning
    setViolationMessage(violation.message);
    setShowViolationWarning(true);

    // Auto-submit if max violations reached
    if (newViolations >= (examSession?.proctoring.maxViolations || 3)) {
      handleAutoSubmit();
    }
  }, [examState.violations, examState.currentQuestionIndex, examSession?.proctoring.maxViolations]);

  const handleAutoSubmit = useCallback(() => {
    setExamState(prev => ({ ...prev, isAutoSubmitted: true, isSubmitted: true }));
    submitExam(true);
  }, []);

  const connectWebSocket = () => {
    const wsUrl = `${process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:3001'}/proctoring/${token}`;
    wsRef.current = new WebSocket(wsUrl);

    wsRef.current.onopen = () => {
      setConnectionStatus('connected');
      // Send initial heartbeat
      wsRef.current?.send(JSON.stringify({ type: 'heartbeat', timestamp: Date.now() }));
    };

    wsRef.current.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        handleWebSocketMessage(data);
      } catch (e) {
        console.error('WS message parse error:', e);
      }
    };

    wsRef.current.onclose = () => {
      setConnectionStatus('disconnected');
      // Attempt reconnect after 5 seconds
      setTimeout(connectWebSocket, 5000);
    };

    wsRef.current.onerror = () => {
      setConnectionStatus('disconnected');
    };

    // Heartbeat every 30 seconds
    setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'heartbeat', timestamp: Date.now() }));
      }
    }, 30000);
  };

  const handleWebSocketMessage = (data: any) => {
    switch (data.type) {
      case 'time_sync':
        // Server time sync
        break;
      case 'force_submit':
        // Admin forced submit
        handleAutoSubmit();
        break;
      case 'warning':
        // Proctoring warning from server
        setViolationMessage(data.message);
        setShowViolationWarning(true);
        break;
      case 'exam_pause':
        // Pause exam (rare)
        break;
      case 'exam_resume':
        // Resume exam
        break;
    }
  };

  const sendProctoringEvent = (event: any) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        ...event,
        attemptId: examSession?.attemptId,
        timestamp: Date.now()
      }));
    }
  };

  const startTimer = () => {
    timerRef.current = setInterval(() => {
      setExamState(prev => {
        const newTime = prev.timeRemaining - 1;
        if (newTime <= 0) {
          // Time's up - auto submit
          if (timerRef.current) clearInterval(timerRef.current);
          handleAutoSubmit();
          return { ...prev, timeRemaining: 0 };
        }
        return { ...prev, timeRemaining: newTime };
      });
    }, 1000);
  };

  const startAutoSave = () => {
    autoSaveRef.current = setInterval(() => {
      saveAnswers();
    }, 10000); // Auto-save every 10 seconds
  };

  const saveAnswers = async () => {
    if (!examSession || examState.isSubmitted) return;

    try {
      await lmsApi.saveExamAnswers(examSession.attemptId, {
        answers: examState.answers,
        markedForReview: examState.markedForReview,
        currentQuestionIndex: examState.currentQuestionIndex,
        timeRemaining: examState.timeRemaining,
        violations: examState.violations
      });
      setLastSaved(new Date());
    } catch (e) {
      console.error('Auto-save failed:', e);
    }
  };

  const submitExam = async (autoSubmitted = false) => {
    if (examState.isSubmitted && !autoSubmitted) return;

    setExamState(prev => ({ ...prev, isSubmitted: true }));
    if (timerRef.current) clearInterval(timerRef.current);
    if (autoSaveRef.current) clearInterval(autoSaveRef.current);

    // Final save
    await saveAnswers();

    // Send final proctoring events
    if (proctoringEventsRef.current.length > 0) {
      try {
        await lmsApi.submitProctoringEvents(examSession!.attemptId, proctoringEventsRef.current);
      } catch (e) {
        console.error('Failed to submit proctoring events:', e);
      }
    }

    // Submit exam
    try {
      const res = await lmsApi.submitExam(examSession!.attemptId, {
        answers: examState.answers,
        timeTaken: Math.floor((Date.now() - examState.startTime) / 1000),
        violations: examState.violations,
        autoSubmitted
      });

      if (res.success) {
        router.push(`/student/exam/result/${examSession!.attemptId}`);
      } else {
        setError(res.error || 'Failed to submit exam');
        setExamState(prev => ({ ...prev, isSubmitted: false }));
      }
    } catch (e: any) {
      setError(e.message || 'Failed to submit exam');
      setExamState(prev => ({ ...prev, isSubmitted: false }));
    }
  };

  const cleanup = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (autoSaveRef.current) clearInterval(autoSaveRef.current);
    if (wsRef.current) wsRef.current.close();
  };

  // Handle answer change
  const handleAnswerChange = useCallback((questionId: string, answerIds: string[]) => {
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
          <button
            onClick={() => router.push('/student/dashboard')}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
          >
            Back to Dashboard
          </button>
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
                      onChange={(e) => handleAnswerChange(currentQuestion.id, [e.target.value])}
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

      {/* QuizEngine for Proctoring (invisible) */}
      <QuizEngine
        quizId={examSession.quizId}
        quizTitle={examSession.examTitle}
        durationMinutes={examSession.duration}
        questions={examSession.questions.map(q => ({
          ...q,
          quizId: q.quizId || examSession.quizId,
          type: q.questionType,
          options: q.options?.map(opt => opt.optionText) || [],
          orderIndex: q.questionNumber
        }))}
        onSubmit={async () => {}}
        examId={examSession.examId}
        attemptId={examSession.attemptId}
        config={{
          faceDetection: examSession.proctoring.faceDetection,
          tabSwitchDetection: examSession.proctoring.tabSwitchDetection,
          devToolsDetection: examSession.proctoring.devToolsDetection,
          copyPastePrevention: examSession.proctoring.copyPastePrevention,
          maxViolations: examSession.proctoring.maxViolations,
          forceCamera: examSession.proctoring.forceCamera
        }}
        onViolation={handleViolation}
        onAutoSubmit={handleAutoSubmit}
      />

      {/* Violation Warning Modal */}
      {showViolationWarning && (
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
              {examSession.proctoring.maxViolations - examState.violations} more violation{examSession.proctoring.maxViolations - examState.violations > 1 ? 's' : ''} will auto-submit your exam.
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
              {examState.violations >= (examSession.proctoring.maxViolations || 3)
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

// Extend API types
declare module '@/services/api' {
  interface LmsApi {
    startExamSession: (token: string) => Promise<any>;
    saveExamAnswers: (attemptId: string, data: any) => Promise<any>;
    submitExam: (attemptId: string, data: any) => Promise<any>;
    submitProctoringEvents: (attemptId: string, events: any[]) => Promise<any>;
  }
}