'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { lmsApi } from '@/services/api';

export default function StudentExamModulePage() {
  const params = useParams();
  const router = useRouter();
  const courseId = params.id as string;

  const [moduleData, setModuleData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (courseId) {
      loadModule();
    }
  }, [courseId]);

  const loadModule = async () => {
    try {
      const res = await lmsApi.getExamModule(courseId);
      if (res.success && res.data) {
        setModuleData(res.data);
      } else {
        setError(res.error || 'Failed to load exam module');
      }
    } catch (e: any) {
      setError(e.message || 'Error loading exam module');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-black/60">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-blue-600 mr-3"></div>
        Loading exam module...
      </div>
    );
  }

  if (error || !moduleData) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center p-6 text-center">
        <div className="p-6 bg-white rounded-2xl border border-black/20 max-w-md shadow-sm">
          <p className="text-rose-600 text-sm mb-4">{error || 'Unable to load exam module.'}</p>
          <Link
            href="/student/exams"
            className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold"
          >
            ← Back to Exams
          </Link>
        </div>
      </div>
    );
  }

  const { course, quizzes, previousAttempts, canAttempt } = moduleData;

  return (
    <div className="min-h-screen bg-white text-black p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link
              href="/student/exams"
              className="text-xs font-semibold text-black/50 hover:text-black transition-colors"
            >
              ← Back to Exams
            </Link>
            <div>
              <h1 className="text-2xl font-bold text-black">{course.title}</h1>
              <p className="text-black/60 text-sm mt-1">Exam Module - {quizzes.length} Assessment{quizzes.length !== 1 ? 's' : ''}</p>
            </div>
          </div>
        </div>

        {/* Module Info Card */}
        <div className="p-6 rounded-2xl bg-white border border-black/20 shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white">
              <p className="text-xs text-black/50">Total Assessments</p>
              <p className="text-2xl font-bold text-black">{quizzes.length}</p>
            </div>
            <div className="p-4 rounded-xl bg-white">
              <p className="text-xs text-black/50">Total Questions</p>
              <p className="text-2xl font-bold text-black">
                {quizzes.reduce((sum: number, q: any) => sum + (q.questionCount || 0), 0)}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-white">
              <p className="text-xs text-black/50">Total Marks</p>
              <p className="text-2xl font-bold text-black">
                {quizzes.reduce((sum: number, q: any) => sum + (q.totalMarks || 0), 0)}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-white">
              <p className="text-xs text-black/50">Your Attempts</p>
              <p className="text-2xl font-bold text-blue-600">
                {previousAttempts.length}
              </p>
            </div>
          </div>
        </div>

        {/* Exam Guidelines */}
        <div className="p-6 rounded-2xl bg-rose-50 border border-rose-200">
          <h3 className="text-sm font-bold text-rose-600 flex items-center gap-2 mb-3">
            ⚠️ Important: AI Proctoring Enabled
          </h3>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm text-black/70">
            <li className="flex items-center gap-2">📷 Camera required - Face must be visible at all times</li>
            <li className="flex items-center gap-2">🚫 No other person in frame - Auto violation detection</li>
            <li className="flex items-center gap-2">📱 No tab switching - Full screen mode enforced</li>
            <li className="flex items-center gap-2">🎧 No headphones/external devices allowed</li>
            <li className="flex items-center gap-2">⚠️ 3 violations = Automatic submission</li>
            <li className="flex items-center gap-2">⏱ Timer runs continuously - No pause</li>
          </ul>
        </div>

        {/* Quizzes List */}
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-black">Assessments</h2>
          {quizzes.map((quiz: any) => {
            // Find previous attempts for this quiz
            const quizAttempts = previousAttempts.filter((a: any) => a.quizId === quiz.id);
            const bestAttempt = quizAttempts.length > 0
              ? quizAttempts.reduce((best: any, curr: any) => (curr.percentage > best.percentage ? curr : best))
              : null;
            const latestAttempt = quizAttempts[quizAttempts.length - 1];

            return (
              <div key={quiz.id} className="p-6 rounded-2xl bg-white border border-black/20 shadow-sm">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="text-lg font-bold text-black">{quiz.title}</h3>
                      <span className="px-2 py-1 text-[10px] font-bold uppercase bg-white text-black/60 rounded">
                        {quiz.type || 'MCQ'}
                      </span>
                    </div>
                    <p className="text-black/60 text-sm mb-3">{quiz.description || 'Standard timed evaluation.'}</p>
                    <div className="flex flex-wrap gap-4 text-xs text-black/50">
                      <span className="flex items-center gap-1">⏱ {quiz.duration} minutes</span>
                      <span className="flex items-center gap-1">❓ {quiz.questionCount} questions</span>
                      <span className="flex items-center gap-1">📊 {quiz.totalMarks} marks</span>
                      <span className="flex items-center gap-1">✓ Pass: {quiz.passingMarks || 40}%</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 lg:ml-6 flex-wrap">
                    {/* Previous Attempts Summary */}
                    {quizAttempts.length > 0 && (
                      <div className="p-3 rounded-xl bg-white border border-black/20 min-w-[200px]">
                        <p className="text-[11px] text-black/50 mb-1">Previous Attempts: {quizAttempts.length}</p>
                        <div className="flex items-center gap-4 text-sm">
                          <span className={`font-bold ${bestAttempt.passed ? 'text-emerald-600' : 'text-rose-600'}`}>
                            Best: {bestAttempt.percentage}%
                          </span>
                          <span className="text-black/50">Latest: {latestAttempt.percentage}%</span>
                        </div>
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className="flex gap-2">
                      {quizAttempts.length > 0 && (
                        <Link
                          href={`/student/exams/${courseId}/quiz/${quiz.id}?attempt=${latestAttempt.id}`}
                          className="px-4 py-2 rounded-xl bg-white hover:bg-black\/10 text-black text-xs font-semibold transition-colors"
                        >
                          View Result
                        </Link>
                      )}

                      {canAttempt && (
                        <Link
                          href={`/student/exams/${courseId}/quiz/${quiz.id}`}
                          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors shadow-md shadow-blue-600/20"
                        >
                          {quizAttempts.length > 0 ? 'Retake Assessment' : 'Start Assessment'}
                        </Link>
                      )}

                      {!canAttempt && (
                        <button className="px-4 py-2 rounded-xl bg-white text-black/50 text-xs font-semibold cursor-not-allowed" disabled>
                          Not Enrolled
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}