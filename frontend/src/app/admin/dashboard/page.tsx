'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, BookOpen, ClipboardCheck, RefreshCw, Settings, ShieldCheck, Users } from 'lucide-react';
import { adminApi } from '@/services/api';
import SystemControls from '@/components/layout/SystemControls';
import { useAuthStore } from '@/stores/authStore';

const groups = [
  { title: 'Exam operations', icon: ClipboardCheck, links: [['Exams & scheduling', '/admin/exams'], ['Exam security', '/admin/exam-security']] },
  { title: 'People & access', icon: Users, links: [['Users', '/admin/users'], ['Enrollments', '/admin/enrollments'], ['Plans & access', '/admin/plans']] },
  { title: 'Learning content', icon: BookOpen, links: [['Courses & curriculum', '/admin/courses'], ['Live classes', '/admin/live-classes']] },
  { title: 'Administration', icon: Settings, links: [['Audit trail', '/admin/audit'], ['Integrations & API', '/admin/integrations']] },
];
const platformLinks = [['Organizations', '/admin/organizations'], ['Website CMS', '/admin/website'], ['Settings', '/admin/settings'], ['Error logs', '/admin/errors']];

type Stats = { totalUsers: number; totalCourses: number; enrollments: number; activeUsers24h: number };
type Health = { database: string; activeExamSessions: number; errors: { unresolved: number }; checkedAt: string };

export default function AdminDashboardPage() {
  const platformAdmin = useAuthStore(state => state.user?.isSuperAdmin === true);
  const [stats, setStats] = useState<Stats>();
  const [health, setHealth] = useState<Health>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [organization, setOrganization] = useState<{ name: string; slug: string }>();
  const [name, setName] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState('');
  const [nameNotice, setNameNotice] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    const [counts, system] = await Promise.allSettled([adminApi.getCoursesStats(), adminApi.getHealth()]);
    if (counts.status === 'fulfilled' && counts.value.success) {
      setStats(counts.value.data);
      setError('');
    } else setError('Could not refresh organization totals.');
    if (system.status === 'fulfilled' && system.value.success) setHealth(system.value.data);
    else setHealth(undefined);
    setBusy(false);
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    let active = true;
    adminApi.getOrganization().then(({ data }) => {
      if (active) { setOrganization(data); setName(data.name); }
    }).catch(err => { if (active) setNameError(err.message); });
    return () => { active = false; };
  }, []);

  return <div className="admin-page space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-[#131835] px-6 py-7 text-white sm:px-8">
      <div><h1 className="text-white">Operations dashboard</h1>
      <p className="mt-2 text-sm text-indigo-100">Manage exams, users, content and platform controls.</p></div>
      <button onClick={() => void load()} disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-white/30 px-3 py-2 text-sm hover:bg-white/10 disabled:opacity-60">
        <RefreshCw className={busy ? 'size-4 motion-safe:animate-spin' : 'size-4'} /> {busy ? 'Refreshing…' : 'Refresh overview'}
      </button>
    </header>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {([['Users', stats?.totalUsers], ['Courses', stats?.totalCourses], ['Enrollments', stats?.enrollments], ['Active users · 24h', stats?.activeUsers24h]] as const).map(([label, value]) =>
        <div key={label} className="admin-panel border p-4"><dt className="text-sm text-slate-600">{label}</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums text-slate-950">{value?.toLocaleString() ?? '—'}</dd></div>)}
    </dl>
    {health && <section className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-sm text-indigo-950">
      <h2 className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-4" /> Platform health</h2>
      <span>Database {health.database}</span><span>{health.activeExamSessions} active exam sessions</span>
      <Link href="/admin/errors" className="underline">{health.errors.unresolved} unresolved errors</Link>
      <time className="ml-auto text-xs" dateTime={health.checkedAt}>{new Date(health.checkedAt).toLocaleString()}</time>
    </section>}
    <div className="grid items-start gap-5 xl:grid-cols-[1.15fr_1fr]">
      <section aria-label="Admin workspaces" className="grid gap-4 sm:grid-cols-2">
        {groups.map(({ title, icon: Icon, links }) => <article key={title} className="admin-panel admin-panel-padded border">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-900"><Icon className="size-4 text-indigo-700" />{title}</h2>
          <ul className="space-y-1">{(platformAdmin && title === 'Administration' ? [...links, ...platformLinks] : links).map(([label, url]) => <li key={url}><Link href={url}
            className="group flex items-center justify-between rounded-lg px-2 py-2 text-sm text-slate-700 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-indigo-600">
            {label}<ArrowUpRight className="size-4 text-indigo-700 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" /></Link></li>)}</ul>
        </article>)}
      </section>
      <div className="space-y-4">
        <SystemControls />
        <section className="admin-panel admin-panel-padded border">
          <h2 className="text-slate-900">Organization profile</h2>
          {!organization && !nameError && <p role="status" className="text-sm text-slate-600">Loading organization…</p>}
          {nameError && <p role="alert" className="my-2 text-sm text-red-700">{nameError}</p>}
          {nameNotice && <p role="status" className="my-2 text-sm text-emerald-700">{nameNotice}</p>}
          {organization && <form className="mt-3 space-y-2" onSubmit={async event => {
            event.preventDefault();
            setSavingName(true);
            setNameError('');
            setNameNotice('');
            try {
              const { data } = await adminApi.renameOrganization(name.trim());
              setOrganization(data);
              setName(data.name);
              setNameNotice('Organization name saved.');
            } catch (err) { setNameError(err instanceof Error ? err.message : 'Could not save the name.'); }
            finally { setSavingName(false); }
          }}>
            <label htmlFor="organization-name" className="text-sm text-slate-600">Display name</label>
            <div className="flex flex-wrap gap-2">
              <input id="organization-name" value={name} onChange={event => setName(event.target.value)} required minLength={2} maxLength={160}
                disabled={savingName} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <button type="submit" data-ui-button="primary" disabled={savingName || name.trim().length < 2 || name.trim() === organization.name}
                className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{savingName ? 'Saving…' : 'Save name'}</button>
            </div>
          </form>}
        </section>
      </div>
    </div>
  </div>;
}
