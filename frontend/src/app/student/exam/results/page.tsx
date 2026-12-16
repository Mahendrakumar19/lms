'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { lmsApi } from '@/services/api';
import { ExamResult, formatDate, isPending } from '../ExamResultView';

const STATUS: Record<string, string> = {
  AWAITING_RESULT: 'Result not published', TERMINATED: 'Ended by the invigilator', IN_PROGRESS: 'Not submitted yet',
};

export default function ExamResultsPage() {
  const [results, setResults] = useState<ExamResult[]>();
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    lmsApi.getExamResults()
      .then(({ data }: { data: ExamResult[] }) => { if (active) setResults(data); })
      .catch((e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200/50 bg-white/95 shadow-sm backdrop-blur-sm">
        <div className="mx-auto flex h-20 max-w-4xl items-center px-6">
          <Link href="/student/exams" className="flex items-center gap-2 text-slate-600 no-underline hover:text-blue-600">
            <ChevronLeft className="h-4 w-4" />
            <span>My Exams</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-12">
        <h1 className="mb-8 text-3xl font-extrabold text-slate-900">Exam Results</h1>
        {error ? <p role="alert" className="text-rose-700">{error}</p>
          : !results ? <p role="status">Loading your results…</p>
          : !results.length ? <p className="text-slate-600">You have no exam results yet.</p>
          : (
            <ul className="space-y-3">
              {results.map(result => (
                <li key={result.attemptId}>
                  <Link href={`/student/exam/result/${encodeURIComponent(result.attemptId)}`} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 no-underline shadow-sm hover:border-blue-400">
                    <span>
                      <span className="block font-semibold text-slate-900">{result.quizTitle}</span>
                      <span className="text-sm text-slate-600">
                        {result.type === 'admission' ? 'Admission exam' : result.courseTitle} · {formatDate(result.submittedAt)}
                      </span>
                    </span>
                    {isPending(result)
                      ? <span className="text-sm font-medium text-amber-700">{STATUS[result.status]}</span>
                      : <span className="text-lg font-bold text-slate-900">{Number(result.score)} / {result.totalMarks}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
      </main>
    </div>
  );
}
