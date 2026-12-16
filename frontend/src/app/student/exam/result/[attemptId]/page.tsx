'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { lmsApi } from '@/services/api';
import { ExamResult, ExamResultView } from '../../ExamResultView';

export default function ExamResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const [result, setResult] = useState<ExamResult>();
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    lmsApi.getExamResultDetail(attemptId)
      .then(({ data }: { data: ExamResult }) => { if (active) setResult(data); })
      .catch((e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [attemptId]);

  return (
    <main className="mx-auto min-h-screen max-w-3xl space-y-6 px-6 py-12">
      <Link href="/student/exam/results" className="text-sm text-blue-700 hover:underline">← All results</Link>
      {error ? <p role="alert" className="text-rose-700">{error}</p>
        : result ? <ExamResultView result={result} />
        : <p role="status">Loading your result…</p>}
    </main>
  );
}
