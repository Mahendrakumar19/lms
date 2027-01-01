'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowRight, BookOpen, Mail, ShieldCheck } from 'lucide-react';
import { organizationsApi } from '@/services/api';

type OrgPortalData = {
  organization: {
    id: string;
    name: string;
    slug: string;
    logoUrl?: string | null;
    primaryColor: string;
    supportEmail?: string | null;
  };
  courses: {
    id: string;
    title: string;
    slug: string;
    description?: string;
    type?: string;
    duration?: string;
    price?: number;
    thumbnailUrl?: string | null;
  }[];
};

export default function TenantPortalPage() {
  const params = useParams();
  const slug = typeof params?.slug === 'string' ? params.slug : Array.isArray(params?.slug) ? params.slug[0] : '';
  const [data, setData] = useState<OrgPortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    setError('');
    organizationsApi.getPublicBySlug(slug)
      .then((res) => setData(res.data))
      .catch((err) => setError(err?.message || 'Organization portal not found.'))
      .finally(() => setLoading(false));
  }, [slug]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
        Loading organization portal…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-6 text-center text-white">
        <h1 className="text-2xl font-bold">Organization Not Found</h1>
        <p className="max-w-md text-sm text-slate-400">{error || 'This portal is unavailable or has been suspended.'}</p>
        <Link href="/" className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white">
          Go to Home
        </Link>
      </div>
    );
  }

  const { organization: org, courses } = data;
  const accent = org.primaryColor || '#2563EB';
  const initials = org.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Branded Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            {org.logoUrl ? (
              <img src={org.logoUrl} alt={org.name} className="size-9 rounded-xl object-cover" />
            ) : (
              <div className="flex size-9 items-center justify-center rounded-xl text-sm font-black text-white" style={{ backgroundColor: accent }}>
                {initials}
              </div>
            )}
            <div>
              <p className="text-sm font-bold leading-tight text-slate-900">{org.name}</p>
              <p className="text-[11px] font-medium text-slate-500">/{org.slug}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/auth/login" className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              Sign in
            </Link>
            <Link href="/auth/register" className="rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm" style={{ backgroundColor: accent }}>
              Join now
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="px-4 py-14 text-white sm:px-6" style={{ background: `linear-gradient(135deg, #0F172A 0%, ${accent} 100%)` }}>
        <div className="mx-auto max-w-6xl space-y-4">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
            <ShieldCheck className="size-3.5" /> Official Learning &amp; Exam Portal
          </span>
          <h1 className="max-w-2xl text-3xl font-extrabold tracking-tight sm:text-5xl">{org.name}</h1>
          <p className="max-w-xl text-sm text-white/85 sm:text-base">
            Access courses, assessments, and certificates exclusively curated for {org.name}.
          </p>
        </div>
      </section>

      {/* Courses Catalog (ONLY this org's published courses) */}
      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="mb-6 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <BookOpen className="size-5" style={{ color: accent }} /> Published Courses &amp; Exams ({courses.length})
          </h2>
        </div>

        {courses.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            No published courses or exams are available yet for {org.name}.
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((course) => (
              <Link
                key={course.id}
                href={`/courses/${encodeURIComponent(course.id)}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="h-36 w-full bg-slate-100" style={course.thumbnailUrl ? undefined : { background: `linear-gradient(135deg, ${accent}22, ${accent}55)` }}>
                  {course.thumbnailUrl && (
                    <img src={course.thumbnailUrl} alt={course.title} className="h-full w-full object-cover" />
                  )}
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: accent }}>
                    {course.type || 'course'} {course.duration ? `· ${course.duration}` : ''}
                  </span>
                  <h3 className="mt-1 text-base font-bold text-slate-900">{course.title}</h3>
                  {course.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600">{course.description}</p>
                  )}
                  <div className="mt-auto flex items-center justify-between pt-4 text-xs font-semibold">
                    <span className="text-slate-900">{course.price ? `₹${course.price}` : 'Free'}</span>
                    <span className="inline-flex items-center gap-1" style={{ color: accent }}>
                      View details <ArrowRight className="size-3.5" />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
        <p className="font-semibold text-slate-700">&copy; {new Date().getFullYear()} {org.name}</p>
        {org.supportEmail && (
          <p className="mt-1 inline-flex items-center gap-1">
            <Mail className="size-3" /> {org.supportEmail}
          </p>
        )}
      </footer>
    </div>
  );
}
