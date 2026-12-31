'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, CalendarClock, ClipboardList, Copy, Database, Download, FileUp, Plus, RefreshCw, Search, SlidersHorizontal, Trash2, Users } from 'lucide-react';
import { adminApi, examBuilderApi, lmsApi, uploadsApi } from '@/services/api';
import { Alert, Badge, Button, Input, Modal, Select, Textarea } from '@/components/ui/design-system';

type Exam = { id: string; title: string; type: string; duration?: string; isPublished: boolean };
type Question = { questionText: string; options: string[]; correctAnswerIndex: number };
type BankQuestion = { id: string; topic: string; difficulty: string; questionText: string; options: string[]; correctAnswer: string; marks: number; negativeMarks: number };
type Operations = {
  candidates: number;
  quizzes: { id: string; title: string; published: boolean; questionCount: number }[];
  schedules: { id: string; startDate: string | null; endDate: string | null; enabled: boolean }[];
};
type Dialog = 'create' | 'quiz' | 'import' | 'schedule' | 'delete' | 'clone' | 'blueprint' | 'bank';
type Blueprint = {
  timeLimitMinutes: number;
  passingScore: number;
  maxAttempts: number;
  negativeMarking: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showResultImmediately: boolean;
  proctoringEnabled: boolean;
};
const defaultBlueprint: Blueprint = {
  timeLimitMinutes: 60,
  passingScore: 40,
  maxAttempts: 1,
  negativeMarking: 0,
  shuffleQuestions: false,
  shuffleOptions: false,
  showResultImmediately: true,
  proctoringEnabled: false,
};

const examTypes = [
  { value: 'exam', label: 'Exam' },
  { value: 'entrance_exam', label: 'Entrance exam' },
  { value: 'test_series', label: 'Test series' }
];
const newExam = { title: '', type: 'exam', duration: '180 mins', price: 0, description: '', isPublished: false };
const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const formatDate = (value: string | null) => value ? dateFormat.format(new Date(value)) : 'Unset';

export default function AdminExamsPage() {
  const reduceMotion = useReducedMotion();
  const [exams, setExams] = useState<Exam[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loadedOperations, setLoadedOperations] = useState<{ examId: string; data: Operations }>();
  const [operationsError, setOperationsError] = useState('');
  const [dialog, setDialog] = useState<Dialog>();
  const [dialogError, setDialogError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(newExam);
  const [windowTimes, setWindowTimes] = useState({ start: '', end: '', instructions: '' });
  const [file, setFile] = useState<File>();
  const [rawText, setRawText] = useState('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [quizId, setQuizId] = useState('');
  const [shuffle, setShuffle] = useState(false);
  const [cloneTitle, setCloneTitle] = useState('');
  const [blueprint, setBlueprint] = useState<Blueprint>(defaultBlueprint);
  const [bankItems, setBankItems] = useState<BankQuestion[]>([]);
  const [bankFilter, setBankFilter] = useState({ topic: '', difficulty: '', search: '' });
  const [bankForm, setBankForm] = useState({
    topic: 'General',
    difficulty: 'medium' as 'easy' | 'medium' | 'hard',
    questionText: '',
    optA: '',
    optB: '',
    optC: '',
    optD: '',
    correctAnswerIndex: 0,
    marks: 1,
    negativeMarks: 0,
    imageUrl: '',
  });
  const [populateCount, setPopulateCount] = useState(10);
  const [aiNotes, setAiNotes] = useState('');

  const filtered = exams.filter(exam =>
    exam.title.toLowerCase().includes(search.trim().toLowerCase()) &&
    (!status || exam.isPublished === (status === 'published'))
  );
  const selected = filtered.find(exam => exam.id === selectedId) ?? filtered[0];
  const currentId = selected?.id;
  const operations = loadedOperations?.examId === currentId ? loadedOperations?.data : undefined;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    adminApi.getCourses(true).then(({ data }) => {
      if (active) setExams(data.filter((exam: Exam) => examTypes.some(type => type.value === exam.type)));
    }).catch(() => {
      if (active) setError('Could not load the exam list. Refresh to try again.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();
    setLoadedOperations(undefined);
    setOperationsError('');
    if (currentId) {
      adminApi.getExamOperations(currentId, controller.signal).then(({ data }) => {
        if (!controller.signal.aborted) setLoadedOperations({ examId: currentId, data });
      }).catch((err: Error) => {
        if (!controller.signal.aborted) setOperationsError(err.message || 'Could not load exam operations.');
      });
    }
    return () => controller.abort();
  }, [currentId, refresh]);

  function openDialog(next: Dialog, targetQuizId?: string) {
    setDialogError('');
    setForm(newExam);
    setWindowTimes({ start: '', end: '', instructions: '' });
    setRawText('');
    setFile(undefined);
    setQuestions([]);
    setQuizId(targetQuizId ?? operations?.quizzes[0]?.id ?? '');
    setShuffle(false);
    if (next === 'clone' && selected) {
      setCloneTitle(`${selected.title} (Shift 2)`);
    }
    if (next === 'blueprint' && targetQuizId) {
      setBlueprint(defaultBlueprint);
      void examBuilderApi.getBlueprint(targetQuizId).then(({ data }) => {
        setBlueprint({
          timeLimitMinutes: Number(data.timeLimitMinutes ?? 60),
          passingScore: Number(data.passingScore ?? 40),
          maxAttempts: Number(data.maxAttempts ?? 1),
          negativeMarking: Number(data.negativeMarking ?? 0),
          shuffleQuestions: Boolean(data.shuffleQuestions),
          shuffleOptions: Boolean(data.shuffleOptions),
          showResultImmediately: data.showResultImmediately !== false,
          proctoringEnabled: Boolean(data.proctoringEnabled),
        });
      }).catch(err => setDialogError(err instanceof Error ? err.message : 'Failed to load blueprint.'));
    }
    if (next === 'bank') {
      void loadBank();
    }
    setDialog(next);
  }

  async function loadBank(overrides?: Partial<typeof bankFilter>) {
    const f = { ...bankFilter, ...overrides };
    try {
      const { data } = await examBuilderApi.getQuestionBank(f);
      setBankItems(data || []);
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : 'Could not load question bank.');
    }
  }

  async function runAction(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setDialogError('');
    try { await action(); }
    catch (err) { setDialogError(err instanceof Error ? err.message : 'This action could not be completed.'); }
    finally { setBusy(false); }
  }

  function complete(message: string) {
    setDialog(undefined);
    setNotice(message);
    setRefresh(value => value + 1);
  }

  function saveExam(event: FormEvent) {
    event.preventDefault();
    void runAction(async () => {
      const title = form.title.trim();
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'exam';
      const { data } = await adminApi.createCourse({ ...form, title, slug: `${slug}-${Date.now().toString(36)}` });
      setSearch('');
      setStatus('');
      setSelectedId(data.id);
      complete('Exam draft created.');
    });
  }

  function scheduleExam(event: FormEvent) {
    event.preventDefault();
    if (!currentId) return;
    void runAction(async () => {
      const start = new Date(windowTimes.start);
      const end = new Date(windowTimes.end);
      if (end.getTime() <= start.getTime()) throw new Error('End time must be after start time.');
      await lmsApi.scheduleExam(currentId, {
        startDate: start.toISOString(), endDate: end.toISOString(), instructions: windowTimes.instructions, live: true
      });
      complete('Exam session scheduled.');
    });
  }

  function createQuiz(event: FormEvent) {
    event.preventDefault();
    if (!currentId) return;
    void runAction(async () => {
      await adminApi.createExamQuiz(currentId, form.title.trim());
      complete('Quiz draft created. Import its question set to prepare it for publication.');
    });
  }

  async function publish(action: () => Promise<unknown>, message: string) {
    if (busy) return;
    setBusy(true);
    setOperationsError('');
    try { await action(); complete(message); }
    catch (err) { setOperationsError(err instanceof Error ? err.message : 'Could not publish.'); }
    finally { setBusy(false); }
  }

  function extractQuestions() {
    void runAction(async () => {
      const body = file ? new FormData() : JSON.stringify({ text: rawText });
      if (body instanceof FormData && file) body.append('file', file);
      const { data } = await adminApi.extractQuestions(body);
      setQuestions(data.questions);
      if (!data.questions.length) throw new Error('No questions were found. Check the file format or answer markers.');
    });
  }

  const dateNow = Date.now();
  const publishedQuizzes = operations?.quizzes.filter(quiz => quiz.published).length ?? 0;

  return (
    <motion.div initial={reduceMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.22 }} className="admin-page space-y-5">
      <header data-ui-page-header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1>Exam operations</h1>
          <p className="mt-1 max-w-xl text-sm text-slate-500">Prepare question sets, schedule sessions, and check candidate enrollment.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => openDialog('bank')}><Database className="mr-2 size-4" /> Question bank</Button>
          <Button type="button" variant="primary" onClick={() => openDialog('create')}><Plus className="mr-2 size-4" /> New exam</Button>
        </div>
      </header>

      <section className="admin-panel admin-panel-padded border">
        <h2>Exam delivery</h2>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="font-semibold text-slate-900">Online exams</span>
          <Link href="/admin/exam-security" className="font-medium text-indigo-700 hover:underline">Safe Exam Browser setup</Link>
        </div>
        <details className="mt-3">
          <summary className="w-fit cursor-pointer font-medium text-indigo-700">Offline test centre options</summary>
          <div className="mt-3 flex flex-wrap gap-4">
            <Link href="/admin/test-centers" className="text-indigo-700 hover:underline">Centres, shifts and allotment</Link>
            <Link href="/admin/invigilators" className="text-indigo-700 hover:underline">Invigilator assignments</Link>
          </div>
        </details>
      </section>

      {error && <Alert variant="danger">{error}</Alert>}
      {notice && <div role="status"><Alert variant="success">{notice}</Alert></div>}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <section aria-labelledby="exam-list" className="admin-panel overflow-hidden border">
          <div className="space-y-3 border-b border-slate-100 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 id="exam-list" className="font-semibold text-slate-900">Exams <span className="ml-1 text-sm font-normal text-slate-500">{filtered.length}</span></h2>
              <Button type="button" variant="outline" size="sm" disabled={loading} onClick={() => setRefresh(value => value + 1)}>
                <RefreshCw className="mr-1.5 size-4 motion-safe:transition-transform" /> Refresh
              </Button>
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <div className="relative min-w-0">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input aria-label="Search exams" placeholder="Search exams" value={search} onChange={event => setSearch(event.target.value)}
                  className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm focus-visible:outline-2 focus-visible:outline-blue-600" />
              </div>
              <select aria-label="Filter exam status" value={status} onChange={event => setStatus(event.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-2 text-sm text-slate-700">
                <option value="">All statuses</option><option value="published">Published</option><option value="draft">Draft</option>
              </select>
            </div>
          </div>
          {loading && <p role="status" className="p-5 text-sm text-slate-500">Loading exams…</p>}
          {!loading && !filtered.length && <p className="p-5 text-sm text-slate-500">{exams.length ? 'No exams match your filters.' : 'Create an exam to get started.'}</p>}
          <ul className="divide-y divide-slate-100">
            {filtered.map(exam => (
              <li key={exam.id}>
                <button type="button" aria-pressed={exam.id === currentId} onClick={() => setSelectedId(exam.id)}
                  className="flex w-full items-center justify-between gap-3 border-l-4 border-transparent px-4 py-3.5 text-left hover:bg-slate-50 aria-pressed:border-blue-600 aria-pressed:bg-blue-50 motion-safe:transition-colors">
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-semibold text-slate-900">{exam.title}</span>
                    <span className="mt-1 block text-xs text-slate-600">{examTypes.find(type => type.value === exam.type)?.label}{exam.duration ? ` · ${exam.duration}` : ''}</span>
                  </span>
                  <Badge variant={exam.isPublished ? 'success' : 'default'}>{exam.isPublished ? 'Published' : 'Draft'}</Badge>
                </button>
              </li>
            ))}
          </ul>
        </section>

        {selected && <motion.section key={selected.id} initial={reduceMotion ? false : { opacity: 0, x: 5 }} animate={{ opacity: 1, x: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.18 }} aria-labelledby="selected-exam" className="admin-panel admin-panel-padded space-y-5 border">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 id="selected-exam" className="text-slate-900">{selected.title}</h2>
            <Link href={`/admin/courses/${encodeURIComponent(selected.id)}`} className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline">Course builder <ArrowUpRight className="size-4" /></Link>
          </div>
          {operationsError && <Alert variant="danger">{operationsError}</Alert>}
          {!operations && !operationsError && <p role="status" className="text-sm text-slate-500">Loading exam details…</p>}
          {operations && <>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-50 p-3">
                <Users className="mb-2 size-4 text-blue-700" />
                <p className="text-sm text-slate-600">Active enrollments</p>
                <p className="text-2xl font-semibold tabular-nums text-slate-950">{operations.candidates.toLocaleString('en-IN')}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <ClipboardList className="mb-2 size-4 text-blue-700" />
                <p className="text-sm text-slate-600">Published quizzes</p>
                <p className="text-2xl font-semibold tabular-nums text-slate-950">{publishedQuizzes} <span className="text-sm font-normal text-slate-500">/ {operations.quizzes.length}</span></p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="primary" size="sm" onClick={() => openDialog('schedule')} disabled={!selected.isPublished || !publishedQuizzes}>
                <CalendarClock className="mr-1.5 size-4" /> Schedule session
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => openDialog('import')} disabled={!operations.quizzes.length}>
                <FileUp className="mr-1.5 size-4" /> Import questions
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => openDialog('quiz')}><Plus className="mr-1.5 size-4" /> New quiz</Button>
              <Button type="button" variant="outline" size="sm" onClick={() => openDialog('clone')}><Copy className="mr-1.5 size-4" /> Clone shift</Button>
              {!selected.isPublished && <Button type="button" variant="outline" size="sm" disabled={busy || !publishedQuizzes}
                onClick={() => void publish(() => adminApi.publishCourse(selected.id), 'Exam published.')}>Publish exam</Button>}
            </div>
            {(!selected.isPublished || !publishedQuizzes) && <p className="text-sm text-slate-600">Publish the exam and at least one quiz to schedule a session.</p>}
            {operations.quizzes.length > 0 && <div>
              <h3 className="admin-subheading mb-2 text-slate-900">Quizzes</h3>
              <ul className="divide-y divide-slate-100">
                {operations.quizzes.map(quiz => <li key={quiz.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="text-sm text-slate-900">{quiz.title} <span className="ml-1 text-xs text-slate-600">{quiz.questionCount} questions</span></span>
                  <div className="flex items-center gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => openDialog('blueprint', quiz.id)}>
                      <SlidersHorizontal className="mr-1 size-3.5" /> Rules
                    </Button>
                    {quiz.published ? <Badge variant="success">Published</Badge> : <Button type="button" variant="outline" size="sm"
                      disabled={busy || !quiz.questionCount} onClick={() => void publish(() => adminApi.publishExamQuiz(quiz.id), 'Quiz published.')}>Publish quiz</Button>}
                  </div>
                </li>)}
              </ul>
            </div>}
            <div>
              <h3 className="admin-subheading mb-2 text-slate-900">Session windows</h3>
              {operations.schedules.length ? <ul className="divide-y divide-slate-100 text-sm">
                {operations.schedules.map(session => {
                  const closed = session.endDate && Date.parse(session.endDate) <= dateNow;
                  const upcoming = session.startDate && Date.parse(session.startDate) > dateNow;
                  const label = !session.enabled ? 'Disabled' : closed ? 'Ended' : upcoming ? 'Upcoming' : 'Open';
                  return <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="text-slate-700">{formatDate(session.startDate)} – {formatDate(session.endDate)}</span>
                    <Badge variant={label === 'Open' ? 'success' : 'default'}>{label}</Badge>
                  </li>;
                })}
              </ul> : <p className="text-sm text-slate-600">No sessions scheduled.</p>}
            </div>
          </>}
          <div className="border-t border-slate-100 pt-3">
            <Button type="button" variant="ghost" size="sm" className="text-red-700" onClick={() => openDialog('delete')}><Trash2 className="mr-1.5 size-4" /> Delete exam</Button>
          </div>
        </motion.section>}
      </div>

      <Modal open={Boolean(dialog)} onClose={() => { if (!busy) setDialog(undefined); }}
        title={dialog === 'create' ? 'New exam draft' : dialog === 'quiz' ? 'New quiz draft' : dialog === 'schedule' ? 'Schedule a session' : dialog === 'import' ? 'Import questions' : dialog === 'clone' ? 'Clone exam / create shift' : dialog === 'blueprint' ? 'Dynamic exam blueprint & rules' : dialog === 'bank' ? 'Reusable question bank' : 'Delete exam'}>
        {dialogError && <div role="alert" className="mb-3"><Alert variant="danger">{dialogError}</Alert></div>}
        {dialog === 'create' && <form className="space-y-3" onSubmit={saveExam}>
          <Input label="Exam name" required maxLength={255} value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} />
          <Select label="Exam type" options={examTypes} value={form.type} onChange={event => setForm({ ...form, type: event.target.value })} />
          <Input label="Duration" value={form.duration} onChange={event => setForm({ ...form, duration: event.target.value })} />
          <Input label="Fee (INR)" min={0} step="0.01" type="number" value={form.price} onChange={event => setForm({ ...form, price: Number(event.target.value) })} />
          <Textarea label="Description" value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} />
          <Button variant="primary" type="submit" disabled={busy || !form.title.trim()}>{busy ? 'Creating…' : 'Create draft'}</Button>
        </form>}
        {dialog === 'quiz' && <form className="space-y-3" onSubmit={createQuiz}>
          <Input label="Quiz title" required maxLength={255} value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} />
          <Button type="submit" variant="primary" disabled={busy || !form.title.trim()}>{busy ? 'Creating…' : 'Create quiz draft'}</Button>
        </form>}
        {dialog === 'schedule' && <form className="space-y-3" onSubmit={scheduleExam}>
          <p className="text-sm text-slate-600">{selected?.title} · Times use {Intl.DateTimeFormat().resolvedOptions().timeZone}.</p>
          <Input label="Start time" type="datetime-local" required value={windowTimes.start} onChange={event => setWindowTimes({ ...windowTimes, start: event.target.value })} />
          <Input label="End time" type="datetime-local" required min={windowTimes.start} value={windowTimes.end} onChange={event => setWindowTimes({ ...windowTimes, end: event.target.value })} />
          <Textarea label="Instructions for students" maxLength={4000} value={windowTimes.instructions} onChange={event => setWindowTimes({ ...windowTimes, instructions: event.target.value })} />
          <Button variant="primary" type="submit" disabled={busy}>{busy ? 'Scheduling…' : 'Schedule session'}</Button>
        </form>}
        {dialog === 'import' && <div className="space-y-3">
          <Select label="Target quiz" options={operations?.quizzes.map(quiz => ({ value: quiz.id, label: quiz.title })) ?? []}
            value={quizId} onChange={event => setQuizId(event.target.value)} />
          <Input label="Question file" type="file" accept=".txt,.csv,.json,.md,.pdf,.docx" onChange={event => { setFile(event.target.files?.[0]); setQuestions([]); }} />
          <Textarea label="Or paste questions and answer markers" rows={4} disabled={Boolean(file)} value={rawText}
            onChange={event => { setRawText(event.target.value); setQuestions([]); }} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="outline" size="sm" disabled={busy || (!file && !rawText.trim())} onClick={extractQuestions}>Preview questions</Button>
            <a href={examBuilderApi.getCsvTemplateUrl()} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline">
              <Download className="size-3.5" /> Download CSV template
            </a>
          </div>
          {questions.length > 0 && <>
            <div className="max-h-48 overflow-auto rounded-xl border border-slate-200 p-3">
              <ol className="list-decimal space-y-2 pl-5 text-sm">
                {questions.map((question, index) => <li key={index}>{question.questionText}
                  <p className="text-xs text-slate-600">Answer · {question.options[question.correctAnswerIndex] ?? 'Invalid option'}</p>
                </li>)}
              </ol>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={shuffle} onChange={event => setShuffle(event.target.checked)} /> Shuffle question order</label>
            <Button type="button" variant="primary" disabled={busy || !quizId || questions.length > 500}
              onClick={() => void runAction(async () => {
                await adminApi.importQuestions({ quizId, questions, shuffle });
                complete(`Imported ${questions.length} questions.`);
              })}>Import {questions.length} questions</Button>
            {questions.length > 500 && <p className="text-sm text-slate-600">Import at most 500 questions at a time.</p>}
          </>}
        </div>}
        {dialog === 'clone' && <form className="space-y-3" onSubmit={e => {
          e.preventDefault();
          if (!currentId) return;
          void runAction(async () => {
            const { data } = await examBuilderApi.cloneExam(currentId, cloneTitle.trim());
            setSelectedId(data.id);
            complete(`Cloned exam with ${data.clonedQuizzes} quizzes and ${data.clonedQuestions} questions.`);
          });
        }}>
          <p className="text-sm text-slate-600">Duplicates all quizzes, blueprint rules, and questions into a new draft exam shift.</p>
          <Input label="New exam / shift title" required maxLength={255} value={cloneTitle} onChange={e => setCloneTitle(e.target.value)} />
          <Button variant="primary" type="submit" disabled={busy || !cloneTitle.trim()}>{busy ? 'Cloning…' : 'Clone exam'}</Button>
        </form>}
        {dialog === 'blueprint' && <form className="space-y-3" onSubmit={e => {
          e.preventDefault();
          if (!quizId) return;
          void runAction(async () => {
            await examBuilderApi.saveBlueprint(quizId, blueprint);
            complete('Exam blueprint rules saved.');
          });
        }}>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Time limit (mins)" type="number" min={1} max={600} value={blueprint.timeLimitMinutes} onChange={e => setBlueprint({ ...blueprint, timeLimitMinutes: Number(e.target.value) })} />
            <Input label="Passing score (%)" type="number" min={0} max={100} value={blueprint.passingScore} onChange={e => setBlueprint({ ...blueprint, passingScore: Number(e.target.value) })} />
            <Input label="Max attempts" type="number" min={1} max={50} value={blueprint.maxAttempts} onChange={e => setBlueprint({ ...blueprint, maxAttempts: Number(e.target.value) })} />
            <Input label="Negative marking" type="number" min={0} max={10} step="0.25" value={blueprint.negativeMarking} onChange={e => setBlueprint({ ...blueprint, negativeMarking: Number(e.target.value) })} />
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1 text-sm text-slate-700">
            <label className="flex items-center gap-2"><input type="checkbox" checked={blueprint.shuffleQuestions} onChange={e => setBlueprint({ ...blueprint, shuffleQuestions: e.target.checked })} /> Shuffle questions</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={blueprint.shuffleOptions} onChange={e => setBlueprint({ ...blueprint, shuffleOptions: e.target.checked })} /> Shuffle options</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={blueprint.showResultImmediately} onChange={e => setBlueprint({ ...blueprint, showResultImmediately: e.target.checked })} /> Show result immediately</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={blueprint.proctoringEnabled} onChange={e => setBlueprint({ ...blueprint, proctoringEnabled: e.target.checked })} /> Enable proctoring</label>
          </div>
          <Button variant="primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save rules'}</Button>
        </form>}
        {dialog === 'bank' && <div className="space-y-4">
          <form className="space-y-2 rounded-xl border border-slate-200 p-3" onSubmit={e => {
            e.preventDefault();
            const options = [bankForm.optA, bankForm.optB, bankForm.optC, bankForm.optD].map(o => o.trim()).filter(Boolean);
            if (options.length < 2) { setDialogError('Enter at least 2 options.'); return; }
            void runAction(async () => {
              await examBuilderApi.addBankQuestion({
                topic: bankForm.topic.trim() || 'General',
                difficulty: bankForm.difficulty,
                questionText: bankForm.questionText.trim(),
                options,
                correctAnswerIndex: Math.min(bankForm.correctAnswerIndex, options.length - 1),
                marks: bankForm.marks,
                negativeMarks: bankForm.negativeMarks,
                imageUrl: bankForm.imageUrl.trim() || null,
              });
              setBankForm({ ...bankForm, questionText: '', optA: '', optB: '', optC: '', optD: '', imageUrl: '' });
              await loadBank();
            });
          }}>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Add to bank</p>
            <div className="grid grid-cols-3 gap-2">
              <Input label="Topic" value={bankForm.topic} onChange={e => setBankForm({ ...bankForm, topic: e.target.value })} />
              <Select label="Difficulty" options={[{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }]} value={bankForm.difficulty} onChange={e => setBankForm({ ...bankForm, difficulty: e.target.value as 'easy' | 'medium' | 'hard' })} />
              <Input label="Marks" type="number" min={0.25} step="0.25" value={bankForm.marks} onChange={e => setBankForm({ ...bankForm, marks: Number(e.target.value) })} />
            </div>
            <Textarea label="Question" required rows={2} value={bankForm.questionText} onChange={e => setBankForm({ ...bankForm, questionText: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <Input label="Option A" required value={bankForm.optA} onChange={e => setBankForm({ ...bankForm, optA: e.target.value })} />
              <Input label="Option B" required value={bankForm.optB} onChange={e => setBankForm({ ...bankForm, optB: e.target.value })} />
              <Input label="Option C" value={bankForm.optC} onChange={e => setBankForm({ ...bankForm, optC: e.target.value })} />
              <Input label="Option D" value={bankForm.optD} onChange={e => setBankForm({ ...bankForm, optD: e.target.value })} />
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <Select label="Correct option" options={[{ value: '0', label: 'Option A' }, { value: '1', label: 'Option B' }, { value: '2', label: 'Option C' }, { value: '3', label: 'Option D' }]} value={String(bankForm.correctAnswerIndex)} onChange={e => setBankForm({ ...bankForm, correctAnswerIndex: Number(e.target.value) })} />
              <label className="text-xs text-slate-600">
                <span className="mb-1 block font-medium">Question image (B2/S3)</span>
                <input type="file" accept="image/*" className="text-xs" onChange={e => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  void runAction(async () => {
                    const res = await uploadsApi.uploadFile(f);
                    setBankForm(prev => ({ ...prev, imageUrl: res.data.url }));
                    setNotice('Image uploaded to cloud storage.');
                  });
                }} />
              </label>
              <Button variant="primary" size="sm" type="submit" disabled={busy}>Add question</Button>
            </div>
            {bankForm.imageUrl && <p className="text-[11px] text-emerald-700">Attached image ready.</p>}
          </form>

          <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-800">AI / Smart Auto-Quiz Generator</p>
            <Textarea label="Paste study notes or paragraph" rows={3} value={aiNotes} onChange={e => setAiNotes(e.target.value)} placeholder="Paste chapter notes here to auto-generate MCQs into the bank..." />
            <Button type="button" variant="outline" size="sm" disabled={busy || aiNotes.trim().length < 20} onClick={() => void runAction(async () => {
              const res = await examBuilderApi.generateFromText({ text: aiNotes.trim(), topic: bankForm.topic || 'General', difficulty: bankForm.difficulty, count: 5, saveToBank: true });
              setAiNotes('');
              setNotice(`Generated ${res.data.count} questions (${res.data.provider}) and saved to bank.`);
              await loadBank();
            })}>Generate 5 MCQs into bank</Button>
          </div>

          {operations && operations.quizzes.length > 0 && <div className="flex flex-wrap items-end gap-2 rounded-xl bg-blue-50 p-3">
            <Select label="Auto-fill quiz" options={operations.quizzes.map(q => ({ value: q.id, label: q.title }))} value={quizId} onChange={e => setQuizId(e.target.value)} />
            <Input label="Random count" type="number" min={1} max={200} value={populateCount} onChange={e => setPopulateCount(Number(e.target.value))} />
            <Button type="button" variant="primary" size="sm" disabled={busy || !quizId} onClick={() => void runAction(async () => {
              const { data } = await examBuilderApi.populateQuizFromBank({
                quizId,
                count: populateCount,
                topic: bankFilter.topic || undefined,
                difficulty: (bankFilter.difficulty || undefined) as 'easy' | 'medium' | 'hard' | undefined,
              });
              complete(`Added ${data.inserted} random questions from bank.`);
            })}>Fill randomly</Button>
          </div>}

          <div className="flex flex-wrap gap-2">
            <input placeholder="Filter topic" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs" value={bankFilter.topic} onChange={e => setBankFilter({ ...bankFilter, topic: e.target.value })} />
            <select className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs" value={bankFilter.difficulty} onChange={e => setBankFilter({ ...bankFilter, difficulty: e.target.value })}>
              <option value="">All levels</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
            </select>
            <Button type="button" variant="outline" size="sm" onClick={() => void loadBank()}>Apply</Button>
          </div>

          <ul className="max-h-56 divide-y divide-slate-100 overflow-auto rounded-xl border border-slate-200">
            {bankItems.length === 0 && <li className="p-3 text-xs text-slate-500">No questions in bank yet.</li>}
            {bankItems.map(item => <li key={item.id} className="flex items-start justify-between gap-2 p-2.5 text-xs">
              <div className="min-w-0">
                <p className="font-medium text-slate-900">{item.questionText}</p>
                <p className="mt-0.5 text-slate-500">{item.topic} · {item.difficulty} · {item.marks} mark(s)</p>
              </div>
              <Button type="button" variant="ghost" size="sm" className="text-red-600" onClick={() => void runAction(async () => {
                await examBuilderApi.deleteBankQuestion(item.id);
                await loadBank();
              })}><Trash2 className="size-3.5" /></Button>
            </li>)}
          </ul>
        </div>}
        {dialog === 'delete' && <div className="space-y-4">
          <p className="text-sm text-slate-700">Permanently delete {selected?.title} and its related course data?</p>
          <Button type="button" variant="danger" disabled={busy || !currentId}
            onClick={() => void runAction(async () => {
              await adminApi.deleteCourse(currentId!);
              complete('Exam deleted.');
            })}>{busy ? 'Deleting…' : 'Delete exam'}</Button>
        </div>}
      </Modal>
    </motion.div>
  );
}
