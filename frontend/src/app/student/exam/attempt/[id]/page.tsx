'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { lmsApi } from '@/services/api';
import { useLiveProctor } from './useLiveProctor';

type Answers = Record<string, string[]>;
type Result = { attemptId: string; submitted: boolean; usedSavedDraft: boolean; score?: number; totalMarks?: number };
type Snapshot = {
  attemptId: string; title: string; instructions?: string; deadline: string; serverTime: string; savedAt: string | null;
  revision: number; answers: Answers; result?: Result;
  requiresCamera?: boolean;
  questions: { id: string; text: string; type: 'MCQ' | 'MSQ' | 'NUMERIC'; options: { id: string; text: string }[]; marks: number }[];
};
const equalAnswers = (a: Answers, b: Answers) => Object.keys(a).length === Object.keys(b).length &&
  Object.keys(a).every(key => JSON.stringify(a[key]) === JSON.stringify(b[key]));

export default function LiveAttemptPage() {
  const { id } = useParams<{ id: string }>();
  return <LiveAttempt key={id} id={id} />;
}

function LiveAttempt({ id }: { id: string }) {
  const key = `exam-draft:${id}`;
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [answers, setAnswers] = useState<Answers>({});
  const [questionIndex, setQuestionIndex] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [result, setResult] = useState<Result>();
  const [submitting, setSubmitting] = useState(false);
  const committed = useRef({ revision: 0, answers: {} as Answers });
  const latest = useRef<Answers>({});
  const pendingSave = useRef<Promise<void> | null>(null);
  const pendingSubmit = useRef(false);
  const done = useRef(false);
  const deadline = useRef(0);
  const autoTried = useRef(false);
  const needsReload = useRef(false);
  const active = Boolean(snapshot && !result);
  const requiresCamera = Boolean(snapshot?.requiresCamera && snapshot.questions?.length);
  const proctor = useLiveProctor(id, active, requiresCamera);
  const cameraPaused = requiresCamera && proctor.cameraStatus !== 'live';
  const pendingEvents = proctor.pendingEvents;

  const cache = useCallback(() => {
    try {
      if (done.current || equalAnswers(latest.current, committed.current.answers)) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify({ revision: committed.current.revision, answers: latest.current }));
    } catch { /* continue saving to the server if browser storage is unavailable */ }
  }, [key]);

  useEffect(() => {
    const controller = new AbortController();
    lmsApi.getLiveAttempt(id, controller.signal).then(({ data }: { data: Snapshot }) => {
      if (controller.signal.aborted) return;
      setSnapshot(data);
      if (data.result) { done.current = true; setResult(data.result); cache(); return; }
      committed.current = { revision: data.revision, answers: data.answers };
      latest.current = data.answers;
      try {
        const stored = JSON.parse(sessionStorage.getItem(key) ?? 'null');
        if (stored?.revision === data.revision && stored.answers) latest.current = stored.answers;
        else if (stored?.answers && !equalAnswers(stored.answers, data.answers)) {
          setSaveMessage('A newer server draft was restored. An older draft from this tab was kept separately in browser storage.');
          sessionStorage.setItem(`${key}:previous`, JSON.stringify(stored));
        }
      } catch { /* the durable server draft is still available */ }
      setAnswers(latest.current);
      cache();
      deadline.current = performance.now() + Date.parse(data.deadline) - Date.parse(data.serverTime);
      setRemaining(Math.max(0, Math.ceil((deadline.current - performance.now()) / 1000)));
    }).catch((error: Error) => { if (!controller.signal.aborted) setLoadError(error.message); });
    return () => controller.abort();
  }, [cache, id, key]);

  const save = useCallback(() => {
    if (pendingSave.current || pendingSubmit.current || needsReload.current || done.current || performance.now() >= deadline.current ||
        equalAnswers(latest.current, committed.current.answers)) return;
    const draft = { revision: committed.current.revision, answers: latest.current };
    pendingSave.current = (async () => {
      try {
        const { data } = await lmsApi.saveLiveAttempt(id, draft);
        committed.current = { revision: data.revision, answers: draft.answers };
        cache();
        setSaveMessage('Saved to server.');
      } catch (error) {
        if ((error as { status?: number }).status === 409) {
          try {
            const { data }: { data: Snapshot } = await lmsApi.getLiveAttempt(id);
            if (data.result) { done.current = true; setResult(data.result); cache(); return; }
            if (equalAnswers(data.answers, draft.answers)) {
              committed.current = { revision: data.revision, answers: draft.answers };
              cache();
              setSaveMessage('Saved to server.');
              return;
            }
          } catch { setSaveMessage('Could not verify the server draft. Autosave will retry.'); return; }
          needsReload.current = true;
          setSaveMessage('This attempt changed on the server. Reload before editing or submitting again.');
        } else setSaveMessage('Save interrupted. Pending answers will retry automatically.');
      } finally { pendingSave.current = null; }
    })();
  }, [cache, id]);

  const submit = useCallback(async () => {
    if (done.current || pendingSubmit.current) return;
    pendingSubmit.current = true;
    setSubmitting(true);
    setSubmitError('');
    try {
      await pendingSave.current;
      if (done.current) return;
      const { data } = await lmsApi.submitLiveAttempt(id, { revision: committed.current.revision, answers: latest.current }, pendingEvents());
      done.current = true;
      setResult(data);
      cache();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Submission was interrupted. Retry to confirm.');
    } finally { pendingSubmit.current = false; setSubmitting(false); }
  }, [cache, id, pendingEvents]);

  useEffect(() => {
    if (!active) return;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((deadline.current - performance.now()) / 1000));
      setRemaining(seconds);
      if (!seconds && !autoTried.current) { autoTried.current = true; void submit(); }
    };
    let timer: ReturnType<typeof setTimeout>;
    const autosave = () => {
      save();
      timer = setTimeout(autosave, 6000 + Math.random() * 6000);
    };
    timer = setTimeout(autosave, 3000 + Math.random() * 5000);
    const clock = setInterval(tick, 1000);
    const online = () => { save(); if (performance.now() >= deadline.current) void submit(); };
    window.addEventListener('online', online);
    return () => { clearInterval(clock); clearTimeout(timer); window.removeEventListener('online', online); };
  }, [active, save, submit]);

  function answer(questionId: string, selections: string[]) {
    if (cameraPaused || document.hidden || pendingSubmit.current || needsReload.current || performance.now() >= deadline.current) return;
    latest.current = { ...latest.current, [questionId]: selections };
    setAnswers(latest.current);
    cache();
    setSaveMessage('Changes pending.');
  }

  if (loadError) return <main className="mx-auto max-w-2xl px-6 py-12"><p role="alert">{loadError}</p><Link className="text-blue-700 underline" href="/student/exams">My exams</Link></main>;
  if (!snapshot) return <main className="p-8" role="status">Opening the live exam…</main>;
  if (result) return <main className="mx-auto max-w-2xl space-y-4 px-6 py-12">
    <h1 className="text-2xl font-semibold">Exam submitted</h1>
    <p>{snapshot.title}</p><p className="break-all text-sm text-slate-600">Receipt {result.attemptId}</p>
    {result.usedSavedDraft && <p>Your answers saved before the deadline were submitted.</p>}
    {result.score !== undefined && <p>Score {result.score} / {result.totalMarks}</p>}
    <Link href="/student/exams" className="text-blue-700 underline">My exams</Link>
  </main>;
  if (!snapshot.questions.length) return <main className="mx-auto max-w-2xl space-y-4 px-6 py-12">
    <h1 className="text-2xl font-semibold">Exam time has ended</h1>
    <p>Your saved answers will be used for submission.</p>
    {submitError && <p role="alert" className="text-red-700">{submitError}</p>}
    <button type="button" className="rounded bg-blue-700 px-4 py-2 text-white" disabled={submitting} onClick={() => void submit()}>
      {submitting ? 'Confirming submission…' : 'Submit saved answers'}
    </button>
  </main>;

  const question = snapshot.questions[questionIndex];
  const selected = answers[question.id] ?? [];
  const locked = submitting || !remaining || needsReload.current;
  const clock = [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60].map(value => String(value).padStart(2, '0')).join(':');
  return <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
    <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
      <div><h1 className="text-2xl font-semibold">{snapshot.title}</h1><p className="text-sm text-slate-600">{snapshot.instructions}</p></div>
      <div className="text-right"><p className="font-mono text-xl tabular-nums" aria-label="Time remaining">{clock}</p><p className="text-sm text-slate-600">Proctor link {proctor.status}</p></div>
    </header>
    {!!proctor.tabLeaves && <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      Leaving the exam tab was logged ({proctor.tabLeaves}). Stay in this tab until you submit.
    </p>}
    <div className="grid gap-4 lg:grid-cols-[1fr_15rem]">
      {cameraPaused ? <section className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-5" aria-label="Camera check">
        <h2 className="text-lg font-semibold">Answer editing paused</h2>
        <p className="text-sm">Restore your camera to view the questions and continue. Your timer keeps running and saved answers are retained.</p>
      </section> : <section className="space-y-4 rounded-xl border border-slate-200 p-5">
        <p className="text-sm text-slate-600">Question {questionIndex + 1} of {snapshot.questions.length} · {question.marks} marks</p>
        <h2 className="whitespace-pre-line text-lg font-semibold">{question.text}</h2>
        {question.type === 'NUMERIC' ? <input type="number" step="any" aria-label="Numeric answer" value={selected[0] ?? ''} disabled={locked}
          onChange={event => answer(question.id, event.target.value ? [event.target.value] : [])} className="rounded border p-2" /> :
          <fieldset disabled={locked} className="space-y-2">{question.options.map(option => <label key={option.id} className="flex gap-3 rounded border p-3">
            <input type={question.type === 'MSQ' ? 'checkbox' : 'radio'} name={question.id} checked={selected.includes(option.id)}
              onChange={() => answer(question.id, question.type !== 'MSQ' ? [option.id] : selected.includes(option.id) ? selected.filter(id => id !== option.id) : [...selected, option.id])} />
            {option.text}
          </label>)}</fieldset>}
        <div className="flex flex-wrap gap-3 text-sm">
          <button disabled={questionIndex === 0} onClick={() => setQuestionIndex(value => value - 1)} className="rounded border px-3 py-2 disabled:opacity-50">Previous</button>
          <button disabled={questionIndex === snapshot.questions.length - 1} onClick={() => setQuestionIndex(value => value + 1)} className="rounded border px-3 py-2 disabled:opacity-50">Next</button>
          <button disabled={locked || !selected.length} onClick={() => answer(question.id, [])} className="rounded border px-3 py-2 disabled:opacity-50">Clear answer</button>
        </div>
      </section>}
      <aside className="space-y-4 rounded-xl border border-slate-200 p-4">
        <div aria-label="Question navigation" className="grid grid-cols-5 gap-1.5">{snapshot.questions.map((entry, index) => <button key={entry.id} type="button"
          aria-label={`Question ${index + 1}${answers[entry.id]?.length ? ', answered' : ''}`} aria-current={index === questionIndex ? 'step' : undefined}
          onClick={() => setQuestionIndex(index)} disabled={cameraPaused} className="rounded border py-1 text-sm aria-current:bg-blue-700 aria-current:text-white disabled:opacity-50">{index + 1}</button>)}</div>
        <video ref={proctor.video} muted autoPlay playsInline aria-label="Local camera preview" className="aspect-video w-full rounded bg-slate-100" />
        {proctor.cameraStatus === 'live' ? <p className="text-sm font-medium text-green-800" role="status">Camera on</p> :
          <button type="button" onClick={() => void proctor.startCamera()} disabled={proctor.cameraStatus === 'checking'}
            className="text-sm text-blue-700 underline disabled:opacity-50">
            {proctor.cameraStatus === 'checking' ? 'Checking camera…' : requiresCamera ? 'Enable or reconnect camera' : 'Enable camera preview'}
          </button>}
        {proctor.cameraError && <p className="text-sm" role="status">{proctor.cameraError}</p>}
      </aside>
    </div>
    <footer className="space-y-2">
      <p className="text-sm text-slate-600" role="status">{saveMessage || (snapshot.savedAt ? 'Saved answers restored.' : 'Answers save automatically.')}</p>
      {submitError && <p role="alert" className="text-red-700">{submitError}</p>}
      <button disabled={submitting} onClick={() => { if (!remaining || window.confirm('Submit your final answers?')) void submit(); }}
        className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-50">{submitting ? 'Confirming submission…' : 'Submit exam'}</button>
    </footer>
  </main>;
}
