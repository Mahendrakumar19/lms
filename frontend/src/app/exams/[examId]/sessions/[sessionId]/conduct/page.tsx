'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { lmsApi } from '@/services/api';

type Details = {
  session: { title: string; instructions: string; startDate: string; endDate: string; live: boolean };
  quizzes: { id: string; title: string; questionCount: number }[];
};

export default function ExamConductPage() {
  const { examId, sessionId } = useParams<{ examId: string; sessionId: string }>();
  const router = useRouter();
  const [details, setDetails] = useState<Details>();
  const [quizId, setQuizId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    lmsApi.getLiveExamSession(examId, sessionId, controller.signal).then(({ data }) => {
      if (controller.signal.aborted) return;
      setDetails(data);
      setQuizId(data.quizzes[0]?.id ?? '');
    }).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [examId, sessionId]);

  async function enter() {
    setBusy(true);
    setError('');
    try {
      const { data } = await lmsApi.enterLiveExam(examId, sessionId, quizId);
      router.push(`/student/exam/attempt/${encodeURIComponent(data.attemptId)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the exam.');
      setBusy(false);
    }
  }

  return <main className="mx-auto max-w-2xl space-y-4 px-6 py-10">
    <Link href={`/exams/${encodeURIComponent(examId)}/sessions`} className="text-blue-700 underline">Exam sessions</Link>
    <h1 className="text-3xl font-semibold">{details?.session.title ?? 'Exam session'}</h1>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {!details && !error && <p role="status">Loading session…</p>}
    {details && <>
      <p className="whitespace-pre-line text-sm text-slate-700">{details.session.instructions}</p>
      <p className="text-sm text-slate-600">{new Date(details.session.startDate).toLocaleString()} – {new Date(details.session.endDate).toLocaleString()}</p>
      {details.session.live ? <>
        <label className="block text-sm font-medium">Quiz
          <select value={quizId} onChange={event => setQuizId(event.target.value)} className="ml-3 rounded border p-2" disabled={busy}>
            {details.quizzes.map(quiz => <option value={quiz.id} key={quiz.id}>{quiz.title} · {quiz.questionCount} questions</option>)}
          </select>
        </label>
        <button type="button" disabled={busy || !quizId} onClick={() => void enter()} className="rounded-lg bg-blue-700 px-4 py-2 text-white disabled:opacity-50">
          {busy ? 'Opening…' : 'Start or resume'}
        </button>
      </> : <Link className="text-blue-700 underline" href={`/student/exams/${encodeURIComponent(examId)}`}>Open exam module</Link>}
    </>}
  </main>;
}
