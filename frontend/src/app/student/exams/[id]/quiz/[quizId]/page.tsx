'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { lmsApi } from '@/services/api';
import QuizEngine from '@/components/lms/QuizEngine';

function StudentExamQuizInner() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();

  const courseId = params.id as string;
  const quizId = params.quizId as string;
  const attemptId = searchParams.get('attempt');

  const [quizData, setQuizData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [resultData, setResultData] = useState<any>(null);

  useEffect(() => {
    if (quizId) {
      loadQuiz();
    } else {
      setError('No Quiz ID specified.');
      setLoading(false);
    }
  }, [quizId]);

  const loadQuiz = async () => {
    try {
      const res = await lmsApi.getExamQuiz(courseId, quizId);
      if (res.success && res.data) {
        setQuizData(res.data);

        // If viewing a previous attempt result
        if (attemptId && res.data.previousAttempts) {
          const attempt = res.data.previousAttempts.find((a: any) => a.id === attemptId);
          if (attempt) {
            setShowResult(true);
            setResultData(attempt);
          }
        }
      } else {
        setError(res.error || 'Failed to load assessment.');
      }
    } catch (e: any) {
      setError(e.message || 'Error loading quiz.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (answers: Record<string, number>, timeSpent: number) => {
    // Collect proctor data from QuizEngine (we'll get it via a ref or state)
    const proctorData = (window as any).__proctorData || {
      violationCount: 0,
      autoSubmitted: false
    };

    const res = await lmsApi.submitExamQuiz(courseId, quizId, answers, timeSpent, proctorData);

    if (res.success && res.data) {
      setResultData(res.data);
      setShowResult(true);
      return res;
    } else {
      throw new Error(res.error || 'Failed to submit quiz');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-black">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-indigo-500 mr-3"></div>
        Preparing exam environment with proctoring...
      </div>
    );
  }

  if (error || !quizData) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center p-6 text-center">
        <div className="p-6 bg-white rounded-2xl border border-black/20 max-w-md">
          <p className="text-rose-600 text-sm mb-4">{error || 'Unable to load test.'}</p>
          <Link
            href={`/student/exams/${courseId}`}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
          >
            ← Return to Module
          </Link>
        </div>
      </div>
    );
  }

  const { course, quiz, previousAttempts, canAttempt } = quizData;

  // Show result if available
  if (showResult && resultData) {
    return (
      <div className="min-h-screen bg-white text-black p-6">
        <div className="max-w-4xl w-full mx-auto space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between">
            <Link
              href={`/student/exams/${courseId}`}
              className="text-xs font-semibold text-black/50 hover:text-black transition-colors"
            >
              ← Back to Module
            </Link>
          </div>

          {/* Result Card */}
          <div className="p-6 rounded-2xl bg-white border border-black/20">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h1 className="text-xl font-bold text-black">{quiz.title}</h1>
                <p className="text-black/40 text-sm">Completed on {new Date(resultData.completedAt).toLocaleString()}</p>
              </div>
              <div className={`p-4 rounded-xl text-center ${
                resultData.passed ? 'bg-emerald-600/20 border border-emerald-500/30' : 'bg-rose-600/20 border border-rose-500/30'
              }`}>
                <p className="text-3xl font-bold text-black">{resultData.percentage}%</p>
                <p className={`text-sm ${resultData.passed ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {resultData.passed ? 'PASSED' : 'FAILED'}
                </p>
              </div>
            </div>

            {/* Score Details */}
            <div className="grid grid-cols-4 gap-4 mb-6">
              <div className="p-4 rounded-xl bg-white border border-black/10 text-center">
                <p className="text-xs text-black/40">Score</p>
                <p className="text-2xl font-bold text-black">{resultData.score} / {resultData.totalMarks}</p>
              </div>
              <div className="p-4 rounded-xl bg-white border border-black/10 text-center">
                <p className="text-xs text-black/40">Time Spent</p>
                <p className="text-2xl font-bold text-black">
                  {Math.floor(resultData.timeSpentSeconds / 60)}m {resultData.timeSpentSeconds % 60}s
                </p>
              </div>
              <div className="p-4 rounded-xl bg-white border border-black/10 text-center">
                <p className="text-xs text-black/40">Proctor Violations</p>
                <p className="text-2xl font-bold text-rose-600">{resultData.proctorViolations || 0}</p>
              </div>
              <div className="p-4 rounded-xl bg-white border border-black/10 text-center">
                <p className="text-xs text-black/40">Status</p>
                <p className="text-2xl font-bold text-amber-600">
                  {resultData.autoSubmitted ? 'Auto-Submitted' : 'Manual Submit'}
                </p>
              </div>
            </div>

            {/* Question Review */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-black">Question Review</h3>
              {quiz.questions.map((q: any, idx: number) => {
                const answer = resultData.answers?.find((a: any) => a.questionId === q.id);
                return (
                  <div key={q.id} className="p-4 rounded-xl bg-white border border-black/10 border border-black/70">
                    <div className="flex items-start justify-between gap-4 mb-2">
                      <span className="text-xs font-semibold text-black/40">Q{idx + 1}</span>
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded ${
                        answer?.isCorrect ? 'bg-emerald-600/20 text-emerald-600' : 'bg-rose-600/20 text-rose-600'
                      }`}>
                        {answer?.isCorrect ? '✓ Correct' : '✗ Incorrect'}
                      </span>
                    </div>
                    <p className="text-sm text-black mb-3">{q.questionText}</p>
                    <div className="space-y-1 text-xs">
                      {q.options.map((opt: string, oIdx: number) => (
                        <div key={oIdx} className={`flex items-center gap-2 p-2 rounded ${
                          oIdx === answer?.userAnswer ? 'bg-indigo-600/20' : ''
                        } ${oIdx === q.correctAnswer ? 'bg-emerald-600/10' : ''}`}>
                          <span className="w-5 h-5 rounded-full border-2 flex items-center justify-center text-[10px] shrink-0 ${
                            oIdx === answer?.userAnswer ? 'border-indigo-500 bg-indigo-500 text-white' :
                            oIdx === q.correctAnswer ? 'border-emerald-500 bg-emerald-500 text-white' :
                            'border-black/60 text-black/50'
                          }">
                            {oIdx === answer?.userAnswer ? '✓' : oIdx === q.correctAnswer ? '✓' : ''}
                          </span>
                          <span className={`text-black/30 ${
                            oIdx === answer?.userAnswer ? 'font-semibold' : ''
                          } ${oIdx === q.correctAnswer && oIdx !== answer?.userAnswer ? 'text-emerald-600' : ''}`}>
                            {opt}
                            {oIdx === q.correctAnswer && oIdx !== answer?.userAnswer && ' (Correct)'}
                          </span>
                        </div>
                      ))}
                    </div>
                    {answer?.explanation && (
                      <p className="text-xs text-black/40 mt-2">Explanation: {answer.explanation}</p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex gap-3 mt-6">
              <Link
                href={`/student/exams/${courseId}`}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
              >
                Back to Module
              </Link>
              <Link
                href={`/student/exams/${courseId}/quiz/${quizId}`}
                className="px-4 py-2 rounded-xl bg-white border border-black/30 hover:bg-black/5 text-black text-xs font-semibold"
              >
                Retake Assessment
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Show exam start screen if not yet attempted or retaking
  if (!canAttempt) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center p-6 text-center">
        <div className="p-6 bg-white rounded-2xl border border-black/20 max-w-md">
          <p className="text-rose-600 text-sm mb-4">You are not enrolled in this module.</p>
          <Link
            href={`/student/exams/${courseId}`}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
          >
            ← Return to Module
          </Link>
        </div>
      </div>
    );
  }

  // Show quiz engine
  return (
    <div className="min-h-screen bg-white text-black p-6 flex flex-col justify-between">
      <div className="max-w-4xl w-full mx-auto mb-6 flex justify-between items-center">
        <Link
          href={`/student/exams/${courseId}`}
          className="text-xs font-semibold text-black/50 hover:text-black transition-colors"
        >
          ← Exit to Module
        </Link>
        <span className="text-xs text-amber-600 font-mono">🔴 LIVE PROCTORED EXAM</span>
      </div>

      <div className="flex-1 max-w-4xl w-full mx-auto">
        <QuizEngine
          quizId={quiz.id}
          quizTitle={quiz.title}
          durationMinutes={quiz.duration || 60}
          questions={quiz.questions || []}
          onSubmit={handleSubmit}
        />
      </div>
    </div>
  );
}

export default function StudentExamQuizPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white flex items-center justify-center text-black">Loading Proctored Exam...</div>}>
      <StudentExamQuizInner />
    </Suspense>
  );
}