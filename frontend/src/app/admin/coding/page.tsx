'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Code2, ExternalLink, Plus, RefreshCw, Trash2, Trophy } from 'lucide-react';
import { codingApi } from '@/services/api';
import { Alert, Badge, Button, Input, Modal, Textarea } from '@/components/ui/design-system';

export default function AdminCodingPage() {
  const [tab, setTab] = useState<'problems' | 'contests'>('problems');
  const [problems, setProblems] = useState<any[]>([]);
  const [contests, setContests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create Problem
  const [showProbModal, setShowProbModal] = useState(false);
  const [probForm, setProbForm] = useState({
    title: '',
    slug: '',
    difficulty: 'easy' as 'easy' | 'medium' | 'hard',
    category: 'Arrays',
    statement: '',
    constraints: '',
    starterJs: 'function solve(input) {\n  return input;\n}',
    testCasesJson: '[\n  { "input": [1, 2], "expected": 3, "hidden": false }\n]',
  });

  // Create Contest
  const [showContestModal, setShowContestModal] = useState(false);
  const [contestForm, setContestForm] = useState({
    title: '',
    slug: '',
    description: '',
    startAt: '',
    endAt: '',
    problemSlugs: [] as string[],
  });

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [p, c] = await Promise.all([codingApi.getProblems(), codingApi.getContests()]);
      setProblems(p?.data || []);
      setContests(c?.data || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load coding arena data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function handleCreateProblem(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const testCases = JSON.parse(probForm.testCasesJson);
      await codingApi.createProblem({
        title: probForm.title.trim(),
        slug: probForm.slug.trim().toLowerCase(),
        difficulty: probForm.difficulty,
        category: probForm.category.trim(),
        statement: probForm.statement.trim(),
        constraints: probForm.constraints.trim(),
        starterCode: { javascript: probForm.starterJs },
        testCases,
      });
      setShowProbModal(false);
      setNotice('Coding problem created.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Invalid JSON or problem details.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateContest(e: FormEvent) {
    e.preventDefault();
    if (contestForm.problemSlugs.length === 0) {
      setError('Select at least one problem for the contest.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await codingApi.createContest({
        title: contestForm.title.trim(),
        slug: contestForm.slug.trim().toLowerCase(),
        description: contestForm.description.trim(),
        startAt: contestForm.startAt,
        endAt: contestForm.endAt,
        problemSlugs: contestForm.problemSlugs,
      });
      setShowContestModal(false);
      setNotice('Coding contest scheduled.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to create contest.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-page space-y-6">
      <header data-ui-page-header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1>Code Arena Management</h1>
          <p className="mt-1 text-sm text-slate-500">Create DSA problems, hidden test cases, and timed coding contests (local preview).</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/coding" target="_blank" className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            Open Arena <ExternalLink className="size-3.5" />
          </Link>
          <Button type="button" variant="outline" size="sm" disabled={loading} onClick={() => void loadAll()}>
            <RefreshCw className="mr-1.5 size-4" /> Refresh
          </Button>
          {tab === 'problems' ? (
            <Button type="button" variant="primary" size="sm" onClick={() => setShowProbModal(true)}>
              <Plus className="mr-1.5 size-4" /> New Problem
            </Button>
          ) : (
            <Button type="button" variant="primary" size="sm" onClick={() => setShowContestModal(true)}>
              <Plus className="mr-1.5 size-4" /> New Contest
            </Button>
          )}
        </div>
      </header>

      {error && <Alert variant="danger">{error}</Alert>}
      {notice && <Alert variant="success">{notice}</Alert>}

      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <Button type="button" size="sm" variant={tab === 'problems' ? 'primary' : 'outline'} onClick={() => setTab('problems')}>
          <Code2 className="mr-1.5 size-4" /> Problems ({problems.length})
        </Button>
        <Button type="button" size="sm" variant={tab === 'contests' ? 'primary' : 'outline'} onClick={() => setTab('contests')}>
          <Trophy className="mr-1.5 size-4" /> Contests ({contests.length})
        </Button>
      </div>

      {tab === 'problems' && (
        <section className="admin-panel overflow-hidden border">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Slug</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Difficulty</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {problems.map(p => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-semibold text-slate-900">{p.title}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{p.slug}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{p.category}</td>
                  <td className="px-4 py-3"><Badge variant="default">{p.difficulty}</Badge></td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <Link href={`/coding/${encodeURIComponent(p.slug)}`} target="_blank" className="text-xs font-semibold text-blue-700 hover:underline">
                      Open IDE
                    </Link>
                    <Button type="button" variant="ghost" size="sm" className="text-red-600" disabled={busy} onClick={async () => {
                      setBusy(true);
                      try {
                        await codingApi.deleteProblem(p.id);
                        setNotice('Problem deleted.');
                        await loadAll();
                      } finally { setBusy(false); }
                    }}><Trash2 className="size-4" /></Button>
                  </td>
                </tr>
              ))}
              {!loading && problems.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">No problems yet.</td></tr>
              )}
            </tbody>
          </table>
        </section>
      )}

      {tab === 'contests' && (
        <section className="admin-panel overflow-hidden border">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Contest</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Problems</th>
                <th className="px-4 py-3">Window</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {contests.map(c => (
                <tr key={c.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{c.title}</p>
                    <p className="text-xs text-slate-500">{c.description}</p>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={c.status === 'live' ? 'success' : 'default'}>{c.status.toUpperCase()}</Badge>
                  </td>
                  <td className="px-4 py-3 text-xs font-mono text-slate-600">{(c.problemSlugs || []).length} problem(s)</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {new Date(c.startAt).toLocaleString('en-IN')} – {new Date(c.endAt).toLocaleString('en-IN')}
                  </td>
                </tr>
              ))}
              {!loading && contests.length === 0 && (
                <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-500">No contests yet.</td></tr>
              )}
            </tbody>
          </table>
        </section>
      )}

      <Modal open={showProbModal} onClose={() => { if (!busy) setShowProbModal(false); }} title="Create Coding Problem">
        <form onSubmit={handleCreateProblem} className="space-y-3">
          <Input label="Title" required value={probForm.title} onChange={e => {
            const title = e.target.value;
            const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
            setProbForm({ ...probForm, title, slug: probForm.slug || slug });
          }} />
          <div className="grid grid-cols-3 gap-2">
            <Input label="Slug" required value={probForm.slug} onChange={e => setProbForm({ ...probForm, slug: e.target.value })} />
            <Input label="Category" required value={probForm.category} onChange={e => setProbForm({ ...probForm, category: e.target.value })} />
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Difficulty</label>
              <select value={probForm.difficulty} onChange={e => setProbForm({ ...probForm, difficulty: e.target.value as any })} className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-sm">
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
          </div>
          <Textarea label="Problem Statement" required rows={3} value={probForm.statement} onChange={e => setProbForm({ ...probForm, statement: e.target.value })} />
          <Textarea label="JS Starter Code" rows={3} value={probForm.starterJs} onChange={e => setProbForm({ ...probForm, starterJs: e.target.value })} />
          <Textarea label="Test Cases (JSON Array)" required rows={3} value={probForm.testCasesJson} onChange={e => setProbForm({ ...probForm, testCasesJson: e.target.value })} />
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Create Problem'}</Button>
        </form>
      </Modal>

      <Modal open={showContestModal} onClose={() => { if (!busy) setShowContestModal(false); }} title="Schedule Coding Contest">
        <form onSubmit={handleCreateContest} className="space-y-3">
          <Input label="Contest Title" required value={contestForm.title} onChange={e => {
            const title = e.target.value;
            const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
            setContestForm({ ...contestForm, title, slug: contestForm.slug || slug });
          }} />
          <Input label="Slug" required value={contestForm.slug} onChange={e => setContestForm({ ...contestForm, slug: e.target.value })} />
          <Textarea label="Description" rows={2} value={contestForm.description} onChange={e => setContestForm({ ...contestForm, description: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <Input label="Start Time" type="datetime-local" required value={contestForm.startAt} onChange={e => setContestForm({ ...contestForm, startAt: e.target.value })} />
            <Input label="End Time" type="datetime-local" required value={contestForm.endAt} onChange={e => setContestForm({ ...contestForm, endAt: e.target.value })} />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-700">Select Problems</p>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              {problems.map(p => (
                <label key={p.id} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={contestForm.problemSlugs.includes(p.slug)}
                    onChange={() => setContestForm({
                      ...contestForm,
                      problemSlugs: contestForm.problemSlugs.includes(p.slug)
                        ? contestForm.problemSlugs.filter(s => s !== p.slug)
                        : [...contestForm.problemSlugs, p.slug],
                    })}
                  />
                  <span>{p.title}</span>
                </label>
              ))}
            </div>
          </div>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Scheduling…' : 'Create Contest'}</Button>
        </form>
      </Modal>
    </div>
  );
}
