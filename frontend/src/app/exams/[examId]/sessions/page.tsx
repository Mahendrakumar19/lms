'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { lmsApi } from '@/services/api';

type Session = { id: string; title: string; startDate: string; endDate: string; canAttempt: boolean; live: boolean };

export default function ExamSessionsPage() {
  const { examId } = useParams<{ examId: string }>();
  const [sessions, setSessions] = useState<Session[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    lmsApi.getExamSessions(examId, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setSessions(data.sessions);
    }).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [examId]);

  return <main className="mx-auto max-w-4xl space-y-4 px-6 py-10">
    <Link className="text-blue-700 underline" href="/student/exams">My exams</Link>
    <h1 className="text-3xl font-semibold">Exam sessions</h1>
    {error && <p role="alert">{error}</p>}
    {!sessions && !error && <p role="status">Loading sessions…</p>}
    {sessions?.length === 0 && <p>No sessions have been scheduled.</p>}
    <ul className="space-y-3">{sessions?.map(session => <li key={session.id} className="rounded-xl border border-slate-200 p-5">
      <h2 className="font-semibold">{session.title}</h2>
      <p className="my-2 text-sm text-slate-600">{session.startDate ? new Date(session.startDate).toLocaleString() : 'Unscheduled'} – {session.endDate ? new Date(session.endDate).toLocaleString() : 'Unscheduled'}</p>
      {session.live ? <Link href={`/exams/${encodeURIComponent(examId)}/sessions/${encodeURIComponent(session.id)}/conduct`} className="text-blue-700 underline">
        {session.canAttempt ? 'Open live session' : 'View session'}
      </Link> : <Link className="text-blue-700 underline" href={`/student/exams/${encodeURIComponent(examId)}`}>Open exam module</Link>}
    </li>)}</ul>
  </main>;
}
