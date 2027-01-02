'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, ChevronDown, ChevronRight, Code2, Layers, List, Search, Star, Trophy, Zap } from 'lucide-react';
import { codingApi } from '@/services/api';
import { ThemeToggle } from '@/components/ThemeProvider';

type Problem = {
  id: string;
  slug: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  category: string;
  timeComplexity?: string;
  spaceComplexity?: string;
  timeLimitMs: number;
};

type LeaderRow = { fullName: string; solved: number; submissions: number };

const DIFF_STYLE: Record<string, string> = {
  easy: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  medium: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  hard: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

export default function CodingArenaPage() {
  const [problems, setProblems] = useState<Problem[]>([]);
  const [solvedSet, setSolvedSet] = useState<Set<string>>(new Set());
  const [bookmarkedSet, setBookmarkedSet] = useState<Set<string>>(new Set());
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);
  const [contests, setContests] = useState<any[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderRow[]>([]);
  const [difficulty, setDifficulty] = useState('');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'sheet' | 'table'>('sheet');
  const [collapsedTopics, setCollapsedTopics] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      codingApi.getProblems({ difficulty: difficulty || undefined, search: search || undefined }),
      codingApi.getLeaderboard(),
      codingApi.getContests(),
      codingApi.getMyMeta().catch(() => null),
    ])
      .then(([p, l, c, m]) => {
        setProblems(p?.data || []);
        setSolvedSet(new Set(Array.isArray(p?.solvedSlugs) ? p.solvedSlugs : []));
        setLeaderboard(l?.data || []);
        setContests(c?.data || []);
        if (Array.isArray(m?.data)) {
          setBookmarkedSet(new Set(m.data.filter((r: any) => r.isBookmarked).map((r: any) => r.slug)));
        }
      })
      .finally(() => setLoading(false));
  }, [difficulty, search]);

  const totalCount = problems.length;
  const totalSolved = problems.filter((p) => solvedSet.has(p.slug)).length;
  const pct = totalCount ? Math.round((totalSolved / totalCount) * 100) : 0;

  const byDiff = (d: 'easy' | 'medium' | 'hard') => {
    const list = problems.filter((p) => p.difficulty === d);
    const done = list.filter((p) => solvedSet.has(p.slug)).length;
    return { done, total: list.length };
  };
  const easy = byDiff('easy');
  const med = byDiff('medium');
  const hard = byDiff('hard');

  const visibleProblems = onlyBookmarked ? problems.filter((p) => bookmarkedSet.has(p.slug)) : problems;

  const grouped = visibleProblems.reduce<Record<string, Problem[]>>((acc, p) => {
    const key = p.category || 'General';
    if (!acc[key]) acc[key] = [];
    acc[key].push(p);
    return acc;
  }, {});

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-[#0B1120]/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white">
              <Code2 className="size-5" />
            </div>
            <div>
              <p className="text-sm font-extrabold text-white leading-tight">NG-LMS Code Arena</p>
              <p className="text-[11px] text-sky-300 font-medium">LeetCode &amp; A2Z DSA Sheet Experience</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold">
            <ThemeToggle />
            <Link href="/student/dashboard" className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300 hover:bg-slate-800">
              Dashboard
            </Link>
            <Link href="/" className="rounded-lg bg-blue-600 px-3 py-1.5 text-white hover:bg-blue-500">
              Home
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 space-y-7">
        {/* TUF-Style Progress Hero */}
        <section className="grid gap-5 rounded-2xl border border-slate-800 bg-gradient-to-r from-slate-900 via-indigo-950/60 to-slate-900 p-6 sm:p-8 lg:grid-cols-[1.3fr_0.7fr] items-center">
          <div className="space-y-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 text-xs font-semibold text-sky-300">
              <Zap className="size-3.5" /> Curated DSA Sheet + Live Judge
            </span>
            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Master DSA Step by Step
            </h1>
            <p className="max-w-xl text-sm text-slate-300">
              Topic-wise sheets, instant test-case judging, complexity-analyzed editorials, and timed weekly contests.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-700/80 bg-slate-950/70 p-5 space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Your Sheet Progress</span>
              <span className="text-lg font-black text-white tabular-nums">{totalSolved} / {totalCount} <span className="text-xs font-semibold text-sky-400">({pct}%)</span></span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-sky-400 to-blue-500 transition-all duration-300" style={{ width: `${pct}%` }} />
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1 text-center text-[11px]">
              <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 py-1.5">
                <p className="font-bold text-emerald-300 tabular-nums">{easy.done}/{easy.total}</p>
                <p className="text-slate-400">Easy</p>
              </div>
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 py-1.5">
                <p className="font-bold text-amber-300 tabular-nums">{med.done}/{med.total}</p>
                <p className="text-slate-400">Medium</p>
              </div>
              <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 py-1.5">
                <p className="font-bold text-rose-300 tabular-nums">{hard.done}/{hard.total}</p>
                <p className="text-slate-400">Hard</p>
              </div>
            </div>
          </div>
        </section>

        {/* Contests Banner */}
        {contests.length > 0 && (
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
              <Trophy className="size-4 text-amber-400" /> Live &amp; Upcoming Contests
            </h2>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {contests.map((c) => (
                <div key={c.id} className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white text-sm">{c.title}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      c.status === 'live' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-slate-800 text-slate-300'
                    }`}>
                      {c.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 line-clamp-2">{c.description}</p>
                  <div className="flex items-center justify-between pt-1 text-xs">
                    <span className="text-slate-500">{(c.problemSlugs || []).length} problems</span>
                    {c.problemSlugs?.[0] && (
                      <Link href={`/coding/${encodeURIComponent(c.problemSlugs[0])}`} className="font-bold text-sky-400 hover:underline">
                        Enter Contest →
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <section className="space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search problems..."
                  className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
              {['', 'easy', 'medium', 'hard'].map((lvl) => (
                <button
                  key={lvl || 'all'}
                  type="button"
                  onClick={() => setDifficulty(lvl)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold capitalize transition ${
                    difficulty === lvl ? 'border-blue-500 bg-blue-600 text-white' : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {lvl || 'All'}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setOnlyBookmarked((prev) => !prev)}
                className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  onlyBookmarked ? 'border-amber-500/60 bg-amber-500/15 text-amber-300' : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Star className={`size-3.5 ${onlyBookmarked ? 'fill-amber-400 text-amber-400' : ''}`} /> Saved ({bookmarkedSet.size})
              </button>
              <div className="flex rounded-xl border border-slate-800 bg-slate-900 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('sheet')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${viewMode === 'sheet' ? 'bg-slate-800 text-white' : 'text-slate-400'}`}
                >
                  <Layers className="size-3.5" /> Sheet
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${viewMode === 'table' ? 'bg-slate-800 text-white' : 'text-slate-400'}`}
                >
                  <List className="size-3.5" /> List
                </button>
              </div>
            </div>

            {loading ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-8 text-center text-sm text-slate-400">Loading problems…</div>
            ) : problems.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-8 text-center text-sm text-slate-400">No problems match your filter.</div>
            ) : viewMode === 'sheet' ? (
              <div className="space-y-3">
                {Object.entries(grouped).map(([topic, items]) => {
                  const topicSolved = items.filter((i) => solvedSet.has(i.slug)).length;
                  const collapsed = Boolean(collapsedTopics[topic]);
                  return (
                    <div key={topic} className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
                      <button
                        type="button"
                        onClick={() => setCollapsedTopics((prev) => ({ ...prev, [topic]: !prev[topic] }))}
                        className="flex w-full items-center justify-between px-5 py-3.5 text-left hover:bg-slate-800/40"
                      >
                        <div className="flex items-center gap-2">
                          {collapsed ? <ChevronRight className="size-4 text-slate-400" /> : <ChevronDown className="size-4 text-slate-400" />}
                          <span className="font-bold text-white text-sm">{topic}</span>
                        </div>
                        <span className="text-xs font-semibold text-emerald-400 tabular-nums">{topicSolved} / {items.length} solved</span>
                      </button>
                      {!collapsed && (
                        <div className="divide-y divide-slate-800/70 border-t border-slate-800">
                          {items.map((p) => {
                            const done = solvedSet.has(p.slug);
                            return (
                              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-slate-800/30">
                                <div className="flex items-center gap-3 min-w-0">
                                  <CheckCircle2 className={`size-4 flex-shrink-0 ${done ? 'text-emerald-400' : 'text-slate-700'}`} />
                                  {bookmarkedSet.has(p.slug) && <Star className="size-3.5 flex-shrink-0 fill-amber-400 text-amber-400" />}
                                  <span className="font-semibold text-sm text-white truncate">{p.title}</span>
                                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold capitalize ${DIFF_STYLE[p.difficulty] || DIFF_STYLE.easy}`}>
                                    {p.difficulty}
                                  </span>
                                  {p.timeComplexity && (
                                    <span className="hidden sm:inline font-mono text-[10px] text-slate-500">{p.timeComplexity}</span>
                                  )}
                                </div>
                                <Link
                                  href={`/coding/${encodeURIComponent(p.slug)}`}
                                  className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-500"
                                >
                                  {done ? 'Review' : 'Solve'} <ArrowRight className="size-3.5" />
                                </Link>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 bg-slate-900 text-[11px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Problem</th>
                      <th className="px-4 py-3">Topic</th>
                      <th className="px-4 py-3">Difficulty</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {problems.map((p) => {
                      const done = solvedSet.has(p.slug);
                      return (
                        <tr key={p.id} className="hover:bg-slate-800/40">
                          <td className="px-4 py-3"><CheckCircle2 className={`size-4 ${done ? 'text-emerald-400' : 'text-slate-700'}`} /></td>
                          <td className="px-4 py-3 font-semibold text-white">{p.title}</td>
                          <td className="px-4 py-3 text-xs text-slate-400">{p.category}</td>
                          <td className="px-4 py-3">
                            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold capitalize ${DIFF_STYLE[p.difficulty] || DIFF_STYLE.easy}`}>
                              {p.difficulty}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Link href={`/coding/${encodeURIComponent(p.slug)}`} className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-500">
                              {done ? 'Review' : 'Solve'} <ArrowRight className="size-3.5" />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <aside className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 h-fit space-y-4">
            <div className="flex items-center gap-2">
              <Trophy className="size-4 text-amber-400" />
              <h2 className="text-sm font-bold text-white">Top Coders Leaderboard</h2>
            </div>
            {leaderboard.length === 0 ? (
              <p className="text-xs text-slate-400">Submit your first accepted solution to claim #1!</p>
            ) : (
              <ul className="divide-y divide-slate-800 text-xs">
                {leaderboard.map((row, idx) => (
                  <li key={`${row.fullName}-${idx}`} className="flex items-center justify-between py-2.5">
                    <span className="font-medium text-slate-200">#{idx + 1} {row.fullName}</span>
                    <span className="font-bold text-emerald-400 tabular-nums">{row.solved} solved</span>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
