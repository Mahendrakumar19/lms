'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { lmsApi } from '@/services/api';

type Enrollment = { course_id: string; title: string; type: string };
const examTypes = new Set(['exam', 'entrance_exam', 'test_series']);

export default function StudentExamsPage() {
  const [exams, setExams] = useState<Enrollment[]>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    lmsApi.getMyEnrollments().then(({ data }: { data: Enrollment[] }) => {
      if (active) setExams(data.filter(enrollment => examTypes.has(enrollment.type)));
    }).catch(err => {
      if (active) setError(err instanceof Error ? err.message : 'Could not load your exams.');
    });
    return () => { active = false; };
  }, [revision]);

  return <main className="mx-auto max-w-4xl space-y-5 px-6 py-10">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-semibold text-slate-950">My exams</h1>
      <Link href="/student/dashboard" className="text-blue-700 underline">Dashboard</Link>
    </header>
    {error && <div className="rounded-xl border border-rose-200 p-4">
      <p role="alert" className="text-rose-800">{error}</p>
      <button className="text-blue-700 underline" onClick={() => { setError(''); setRevision(value => value + 1); }}>Try again</button>
    </div>}
    {!exams && !error && <p role="status">Loading your enrolled exams…</p>}
    {exams?.length === 0 && !error && <p>You do not have an active exam enrollment.</p>}
    <ul className="space-y-3">{exams?.map(exam => <li key={exam.course_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="font-semibold text-slate-900">{exam.title}</h2>
      <Link href={`/exams/${encodeURIComponent(exam.course_id)}/sessions`} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">View sessions</Link>
    </li>)}</ul>
  </main>;
}
