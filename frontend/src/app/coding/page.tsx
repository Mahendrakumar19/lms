'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Code2, Search, Trophy, Zap } from 'lucide-react';
import { codingApi } from '@/services/api';

type Problem = {
  id: string;
  slug: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  category: string;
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
  const [contests, setContests] = useState<any[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderRow[]>([]);
  const [difficulty, setDifficulty] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      codingApi.getProblems({ difficulty: difficulty || undefined, search: search || undefined }),
      codingApi.getLeaderboard(),
      codingApi.getContests(),
    ])
      .then(([p, l, c]) => {
        setProblems(p?.data || []);
        setLeaderboard(l?.data || []);
        setContests(c?.data || []);
      })
      .finally(() => setLoading(false));
  }, [difficulty, search]);

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-[#0B1120]/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white">
              <Code2 className="size-5" />
            </div>
            <div>
              <p className="text-sm font-extrabold text-white leading-tight">NG-LMS Code Arena</p>
              <p className="text-[11px] text-sky-300 font-medium">Local Preview · DSA &amp; Practice Judge</p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <Link href="/student/dashboard" className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300 hover:bg-slate-800">
              Student Dashboard
            </Link>
            <Link href="/" className="rounded-lg bg-blue-600 px-3 py-1.5 text-white hover:bg-blue-500">
              Home
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 space-y-8">
        {/* Hero */}
        <section className="rounded-2xl border border-slate-800 bg-gradient-to-r from-slate-900 via-indigo-950/60 to-slate-900 p-7 sm:p-9">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 text-xs font-semibold text-sky-300">
            <Zap className="size-3.5" /> Interactive Problem Solving &amp; Live Judge
          </span>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Master Coding, Algorithms &amp; Technical Interviews
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-300">
            Solve curated problems right inside your browser with instant JavaScript test-case judging, hidden test suites, runtime tracking, and live leaderboard rankings.
          </p>
        </section>

        {/* Contests Banner */}
        {contests.length > 0 && (
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-300">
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
          {/* Problem List */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search problems..."
                  className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
              {['', 'easy', 'medium', 'hard'].map((lvl) => (
                <button
                  key={lvl || 'all'}
                  type="button"
                  onClick={() => setDifficulty(lvl)}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-semibold capitalize transition ${
                    difficulty === lvl
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {lvl || 'All Levels'}
                </button>
              ))}
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 bg-slate-900 text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-5 py-3">Problem</th>
                    <th className="px-5 py-3">Category</th>
                    <th className="px-5 py-3">Difficulty</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {loading && (
                    <tr><td colSpan={4} className="px-5 py-8 text-center text-slate-400">Loading problems…</td></tr>
                  )}
                  {!loading && problems.length === 0 && (
                    <tr><td colSpan={4} className="px-5 py-8 text-center text-slate-400">No problems match your filter.</td></tr>
                  )}
                  {problems.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-800/40 transition">
                      <td className="px-5 py-4 font-semibold text-white">{p.title}</td>
                      <td className="px-5 py-4 text-xs text-slate-400">{p.category}</td>
                      <td className="px-5 py-4">
                        <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold capitalize ${DIFF_STYLE[p.difficulty] || DIFF_STYLE.easy}`}>
                          {p.difficulty}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <Link
                          href={`/coding/${encodeURIComponent(p.slug)}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-500"
                        >
                          Solve <ArrowRight className="size-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Leaderboard */}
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
