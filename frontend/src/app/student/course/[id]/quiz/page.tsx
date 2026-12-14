'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { lmsApi } from '@/services/api';
import QuizEngine from '@/components/lms/QuizEngine';

function StudentQuizInner() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();

  const courseId = params.id as string;
  const quizId = searchParams.get('quizId');

  const [quizData, setQuizData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
      const res = await lmsApi.getQuiz(quizId!);
      if (res.success && res.data) {
        setQuizData(res.data);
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
    const res = await lmsApi.submitQuiz(quizId!, answers, timeSpent);
    return res;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-black/60">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-blue-600 mr-3"></div>
        Preparing exam environment...
      </div>
    );
  }

  if (error || !quizData) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center p-6 text-center">
        <div className="p-6 bg-white rounded-2xl border border-black/20 max-w-md shadow-sm">
          <p className="text-rose-600 text-sm mb-4">{error || 'Unable to load test.'}</p>
          <Link
            href={`/student/course/${courseId}`}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold"
          >
            ← Return to Course
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-black p-6 flex flex-col justify-between">
      <div className="max-w-4xl w-full mx-auto mb-6 flex justify-between items-center">
        <Link
          href={`/student/course/${courseId}`}
          className="text-xs font-semibold text-black/50 hover:text-black transition-colors"
        >
          ← Exit to Course
        </Link>
        <span className="text-xs text-amber-600 font-mono">⚠️ Timed Test Session</span>
      </div>

      <div className="flex-1 max-w-4xl w-full mx-auto">
        <QuizEngine
          quizId={quizData.id}
          quizTitle={quizData.title}
          durationMinutes={quizData.duration || 60}
          questions={quizData.questions || []}
          onSubmit={handleSubmit}
        />
      </div>
    </div>
  );
}

export default function StudentQuizPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white flex items-center justify-center text-black">Loading Test...</div>}>
      <StudentQuizInner />
    </Suspense>
  );
}