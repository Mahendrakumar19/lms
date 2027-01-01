'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  FileText,
  GraduationCap,
  KeyRound,
  Trophy,
  Video,
  Zap,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { fetchWithAuth, lmsApi } from '@/services/api';

type CourseCard = {
  id: string;
  title: string;
  type?: string;
  duration?: string;
  thumbnailUrl?: string | null;
};

type ExamModule = {
  course_id?: string;
  courseId?: string;
  title?: string;
  course_title?: string;
  quizCount?: number;
  attemptsCount?: number;
  bestScore?: number;
};

export default function StudentDashboard() {
  const user = useAuthStore((s) => s.user);
  const [courses, setCourses] = useState<CourseCard[]>([]);
  const [examModules, setExamModules] = useState<ExamModule[]>([]);
  const [certCount, setCertCount] = useState(0);
  const [orgBrand, setOrgBrand] = useState<{ name: string; primaryColor: string }>({
    name: 'Twelve LMS',
    primaryColor: '#2563EB',
  });
  const [loading, setLoading] = useState(true);

  // Enroll with Access Code
  const [courseIdInput, setCourseIdInput] = useState('');
  const [accessCodeInput, setAccessCodeInput] = useState('');
  const [enrollBusy, setEnrollBusy] = useState(false);
  const [enrollMsg, setEnrollMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [coursesRes, examsRes, certsRes, orgRes] = await Promise.all([
          lmsApi.getCourses(false).catch(() => null),
          lmsApi.getStudentExamModules().catch(() => null),
          fetchWithAuth('/lms/certificates/me').catch(() => null),
          fetchWithAuth('/auth/my-organization').catch(() => null),
        ]);
        if (!active) return;
        setCourses(Array.isArray(coursesRes?.data) ? coursesRes.data : []);
        setExamModules(Array.isArray(examsRes?.data) ? examsRes.data : []);
        setCertCount(Array.isArray(certsRes?.data) ? certsRes.data.length : 0);
        if (orgRes?.data) {
          setOrgBrand({
            name: orgRes.data.name || 'Twelve LMS',
            primaryColor: orgRes.data.primaryColor || '#2563EB',
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  async function handleJoinByCode(e: FormEvent) {
    e.preventDefault();
    if (!courseIdInput.trim() || !accessCodeInput.trim()) return;
    setEnrollBusy(true);
    setEnrollMsg(null);
    try {
      await lmsApi.enrollWithCode(courseIdInput.trim(), accessCodeInput.trim());
      setEnrollMsg({ type: 'ok', text: 'Successfully enrolled! Refreshing your modules…' });
      setCourseIdInput('');
      setAccessCodeInput('');
      const examsRes = await lmsApi.getStudentExamModules().catch(() => null);
      if (Array.isArray(examsRes?.data)) setExamModules(examsRes.data);
    } catch (err: any) {
      setEnrollMsg({ type: 'err', text: err?.message || 'Invalid course ID or access code.' });
    } finally {
      setEnrollBusy(false);
    }
  }

  const accent = orgBrand.primaryColor || '#2563EB';
  const scoredModules = examModules.filter((m) => (m.bestScore || 0) > 0);
  const avgScore = scoredModules.length
    ? Math.round(scoredModules.reduce((acc, m) => acc + Number(m.bestScore || 0), 0) / scoredModules.length)
    : 0;

  const quickActions = [
    { href: '/student/exams', icon: BookOpen, title: 'My Exams', desc: 'Attempt scheduled & mock tests' },
    { href: '/student/exam/results', icon: BarChart3, title: 'Exam Scorecards', desc: 'View scores, attempts & analytics' },
    { href: '/student/live-classes', icon: Video, title: 'Live Classes', desc: 'Join interactive live sessions' },
    { href: '/student/admit-card', icon: FileText, title: 'Admit Card', desc: 'Download hall ticket & center info' },
    { href: '/student/certificates', icon: Award, title: 'Certificates', desc: 'View & share verified certificates' },
    { href: '/courses', icon: GraduationCap, title: 'Browse Courses', desc: 'Explore courses in your organization' },
  ];

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Welcome Banner */}
      <section
        className="rounded-2xl p-6 sm:p-8 text-white shadow-lg"
        style={{ background: `linear-gradient(135deg, #0F172A 0%, ${accent} 100%)` }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <span className="inline-block rounded-full bg-white/15 border border-white/25 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider">
              {orgBrand.name}
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight" style={{ color: '#FFFFFF' }}>
              Welcome back, {user?.fullName || 'Student'}!
            </h1>
            <p className="text-sm" style={{ color: 'rgba(255,255,255,0.86)' }}>
              Track your enrolled courses, attempt live proctored exams, and download verified certificates from one place.
            </p>
          </div>
          <Link
            href="/student/exams"
            className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-slate-900 shadow-sm hover:bg-slate-100"
          >
            Go to Exams <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>

      {/* Real KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Available Courses', value: loading ? '…' : courses.length, icon: GraduationCap },
          { label: 'Exam Modules', value: loading ? '…' : examModules.length, icon: BookOpen },
          { label: 'Avg Best Score', value: loading ? '…' : `${avgScore}%`, icon: Trophy },
          { label: 'Certificates', value: loading ? '…' : certCount, icon: Award },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{stat.label}</span>
                <Icon className="size-4" style={{ color: accent }} />
              </div>
              <p className="mt-2 text-2xl font-black tabular-nums text-slate-900">{stat.value}</p>
            </div>
          );
        })}
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left 2 cols: Courses + Exams */}
        <div className="space-y-6 lg:col-span-2">
          {/* Courses */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Published Courses in {orgBrand.name}</h2>
              <Link href="/courses" className="text-xs font-semibold hover:underline" style={{ color: accent }}>View all →</Link>
            </div>
            {loading ? (
              <p className="text-sm text-slate-500">Loading courses…</p>
            ) : courses.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
                No courses published in your organization yet.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {courses.slice(0, 4).map((c) => (
                  <Link
                    key={c.id}
                    href={`/courses/${encodeURIComponent(c.id)}`}
                    className="group rounded-xl border border-slate-200 p-4 transition hover:border-slate-300 hover:shadow-sm"
                  >
                    <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: accent }}>
                      {c.type || 'course'} {c.duration ? `· ${c.duration}` : ''}
                    </span>
                    <h3 className="mt-1 font-semibold text-sm text-slate-900 line-clamp-2">{c.title}</h3>
                    <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-slate-600 group-hover:text-slate-900">
                      Open course <ArrowRight className="size-3" />
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Exam Modules */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Your Exam Modules</h2>
              <Link href="/student/exams" className="text-xs font-semibold hover:underline" style={{ color: accent }}>Open Exams →</Link>
            </div>
            {loading ? (
              <p className="text-sm text-slate-500">Loading exams…</p>
            ) : examModules.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
                You are not enrolled in any exam modules yet. Use a Course Access Code on the right to join a batch.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {examModules.map((m, idx) => {
                  const id = m.course_id || m.courseId || String(idx);
                  return (
                    <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{m.title || m.course_title || 'Exam Module'}</p>
                        <p className="text-xs text-slate-500">
                          {m.quizCount || 0} quiz(zes) · {m.attemptsCount || 0} attempt(s) · Best: {m.bestScore || 0}%
                        </p>
                      </div>
                      <Link
                        href={`/student/exams/${encodeURIComponent(id)}`}
                        className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
                        style={{ backgroundColor: accent }}
                      >
                        Start / View
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* Right col: Join with Access Code + Quick Actions */}
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <KeyRound className="size-4" style={{ color: accent }} />
              <h2 className="text-sm font-bold text-slate-900">Join Course with Access Code</h2>
            </div>
            <p className="text-xs text-slate-500">Enter the Course ID and batch access code provided by your institute.</p>
            {enrollMsg && (
              <p className={`rounded-lg px-3 py-2 text-xs font-medium ${enrollMsg.type === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                {enrollMsg.text}
              </p>
            )}
            <form onSubmit={handleJoinByCode} className="space-y-2.5">
              <input
                type="text"
                required
                placeholder="Course / Batch ID"
                value={courseIdInput}
                onChange={(e) => setCourseIdInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-mono"
              />
              <input
                type="text"
                required
                placeholder="Access Code (e.g. BATCH2027)"
                value={accessCodeInput}
                onChange={(e) => setAccessCodeInput(e.target.value.toUpperCase())}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-mono uppercase"
              />
              <button
                type="submit"
                disabled={enrollBusy}
                className="w-full rounded-xl py-2.5 text-xs font-bold text-white transition hover:opacity-90 disabled:opacity-50"
                style={{ backgroundColor: accent }}
              >
                {enrollBusy ? 'Enrolling…' : 'Enroll Now'}
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Zap className="size-4" style={{ color: accent }} /> Quick Actions
            </h2>
            <div className="space-y-2">
              {quickActions.map((a) => {
                const Icon = a.icon;
                return (
                  <Link
                    key={a.href}
                    href={a.href}
                    className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3 transition hover:border-slate-200 hover:bg-slate-100"
                  >
                    <Icon className="size-4 flex-shrink-0" style={{ color: accent }} />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900">{a.title}</p>
                      <p className="truncate text-[11px] text-slate-500">{a.desc}</p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
