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
    portalCms?: {
      announcement?: string;
      heroBadge?: string;
      heroTitle?: string;
      heroSubtitle?: string;
      ctaText?: string;
      aboutTitle?: string;
      aboutText?: string;
      headerLinks?: { label: string; href: string }[];
      footerTagline?: string;
      contactPhone?: string;
      socialLinks?: { instagram?: string; youtube?: string; linkedin?: string; website?: string };
    };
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
  const cms = org.portalCms || {};
  const initials = org.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Optional Announcement Banner */}
      {cms.announcement && (
        <div className="px-4 py-2 text-center text-xs font-semibold text-white" style={{ backgroundColor: accent }}>
          {cms.announcement}
        </div>
      )}

      {/* Branded Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center justify-between gap-4 px-5 sm:px-8 lg:px-12">
          <Link href={`/org/${encodeURIComponent(org.slug)}`} className="flex items-center gap-3 min-w-0">
            {org.logoUrl ? (
              <img src={org.logoUrl} alt={org.name} className="size-9 rounded-xl object-cover flex-shrink-0" />
            ) : (
              <div className="flex size-9 items-center justify-center rounded-xl text-sm font-black text-white flex-shrink-0" style={{ backgroundColor: accent }}>
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-bold leading-tight text-slate-900">{org.name}</p>
              <p className="truncate text-[11px] font-medium text-slate-500">/{org.slug}</p>
            </div>
          </Link>

          <nav className="hidden items-center gap-6 md:flex" aria-label="Organization navigation">
            {(cms.headerLinks && cms.headerLinks.length > 0
              ? cms.headerLinks
              : [
                  { label: 'Courses', href: '#courses' },
                  { label: 'Exams', href: '/exams' },
                  { label: 'About', href: '#about' },
                ]
            ).map((link, idx) => (
              <a
                key={`${link.label}-${idx}`}
                href={link.href}
                className="text-sm font-medium text-slate-600 transition hover:text-slate-950"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 flex-shrink-0">
            <Link href={`/auth/login?org=${encodeURIComponent(org.slug)}`} className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              Sign in
            </Link>
            <Link href={`/auth/register/individual?org=${encodeURIComponent(org.slug)}`} className="rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm" style={{ backgroundColor: accent }}>
              {cms.ctaText || 'Join now'}
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="px-5 py-16 sm:px-8 lg:px-12 lg:py-20" style={{ background: `linear-gradient(135deg, #0F172A 0%, ${accent} 100%)` }}>
        <div className="mx-auto grid w-full max-w-[1440px] items-center gap-10 lg:grid-cols-[1.25fr_0.75fr]">
          <div className="space-y-5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold" style={{ color: '#FFFFFF' }}>
              <ShieldCheck className="size-3.5" /> {cms.heroBadge || 'Official Learning & Exam Portal'}
            </span>
            <h1 className="max-w-3xl text-3xl font-extrabold tracking-tight sm:text-5xl lg:text-[3.25rem] lg:leading-[1.1]" style={{ color: '#FFFFFF' }}>
              {cms.heroTitle || org.name}
            </h1>
            <p className="max-w-2xl text-sm sm:text-base lg:text-lg" style={{ color: 'rgba(255,255,255,0.88)' }}>
              {cms.heroSubtitle || `Access courses, assessments, and certificates exclusively curated for ${org.name}.`}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href="#courses"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold shadow-sm transition hover:bg-slate-100"
                style={{ color: '#0F172A' }}
              >
                Explore Courses <ArrowRight className="size-4" />
              </a>
              <Link
                href={`/auth/login?org=${encodeURIComponent(org.slug)}`}
                className="inline-flex items-center rounded-xl border border-white/35 bg-white/10 px-5 py-2.5 text-sm font-semibold backdrop-blur transition hover:bg-white/20"
                style={{ color: '#FFFFFF' }}
              >
                Student Sign In
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/20 bg-white/10 p-5 backdrop-blur-md">
            <div className="rounded-xl bg-white/10 p-4">
              <p className="text-2xl font-extrabold" style={{ color: '#FFFFFF' }}>{courses.length}</p>
              <p className="mt-0.5 text-xs" style={{ color: 'rgba(255,255,255,0.8)' }}>Published Courses</p>
            </div>
            <div className="rounded-xl bg-white/10 p-4">
              <p className="text-2xl font-extrabold" style={{ color: '#FFFFFF' }}>24/7</p>
              <p className="mt-0.5 text-xs" style={{ color: 'rgba(255,255,255,0.8)' }}>Portal Access</p>
            </div>
            <div className="rounded-xl bg-white/10 p-4">
              <p className="text-2xl font-extrabold" style={{ color: '#FFFFFF' }}>Live</p>
              <p className="mt-0.5 text-xs" style={{ color: 'rgba(255,255,255,0.8)' }}>Classes &amp; Exams</p>
            </div>
            <div className="rounded-xl bg-white/10 p-4">
              <p className="text-2xl font-extrabold" style={{ color: '#FFFFFF' }}>QR</p>
              <p className="mt-0.5 text-xs" style={{ color: 'rgba(255,255,255,0.8)' }}>Verified Certificates</p>
            </div>
          </div>
        </div>
      </section>

      {/* Courses Catalog (ONLY this org's published courses) */}
      <main id="courses" className="mx-auto w-full max-w-[1440px] px-5 py-12 sm:px-8 lg:px-12">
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
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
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

      {/* Optional About Section */}
      {(cms.aboutTitle || cms.aboutText) && (
        <section id="about" className="border-t border-slate-200 bg-white px-5 py-12 sm:px-8 lg:px-12">
          <div className="mx-auto grid w-full max-w-[1440px] gap-8 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="space-y-3">
              <h2 className="text-xl font-bold text-slate-900">{cms.aboutTitle || `About ${org.name}`}</h2>
              {cms.aboutText && <p className="max-w-3xl text-sm leading-relaxed text-slate-600">{cms.aboutText}</p>}
            </div>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-bold uppercase tracking-wide" style={{ color: accent }}>Structured</p>
                <p className="mt-1 text-xs text-slate-600">Guided modules, lessons &amp; quizzes.</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-bold uppercase tracking-wide" style={{ color: accent }}>Exam Ready</p>
                <p className="mt-1 text-xs text-slate-600">Timed mock tests &amp; instant analytics.</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-bold uppercase tracking-wide" style={{ color: accent }}>Certified</p>
                <p className="mt-1 text-xs text-slate-600">Verifiable digital certificates.</p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 2-Layer Persistent Footer */}
      <footer className="border-t border-slate-200 bg-white">
        {/* Layer 1: Tenant Footer */}
        <div className="mx-auto grid w-full max-w-[1440px] gap-8 px-5 py-10 sm:grid-cols-3 sm:px-8 lg:px-12">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              {org.logoUrl ? (
                <img src={org.logoUrl} alt={org.name} className="size-8 rounded-lg object-cover" />
              ) : (
                <div className="flex size-8 items-center justify-center rounded-lg text-xs font-black text-white" style={{ backgroundColor: accent }}>
                  {initials}
                </div>
              )}
              <span className="text-sm font-bold text-slate-900">{org.name}</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              {cms.footerTagline || `Official learning and examination portal for ${org.name}.`}
            </p>
          </div>

          <div className="space-y-2 text-xs">
            <p className="font-semibold uppercase tracking-wide text-slate-500">Quick Links</p>
            <ul className="space-y-1.5 text-slate-600">
              <li><a href="#courses" className="hover:text-slate-900">Courses &amp; Exams</a></li>
              <li><Link href="/exams" className="hover:text-slate-900">Exam Portal</Link></li>
              <li><Link href={`/auth/login?org=${encodeURIComponent(org.slug)}`} className="hover:text-slate-900">Student Sign In</Link></li>
              <li><Link href={`/auth/register/individual?org=${encodeURIComponent(org.slug)}`} className="hover:text-slate-900">Create Account</Link></li>
            </ul>
          </div>

          <div className="space-y-2 text-xs">
            <p className="font-semibold uppercase tracking-wide text-slate-500">Contact &amp; Social</p>
            <div className="space-y-1.5 text-slate-600">
              {org.supportEmail && (
                <p className="flex items-center gap-1.5">
                  <Mail className="size-3.5" />
                  <a href={`mailto:${org.supportEmail}`} className="hover:text-slate-900">{org.supportEmail}</a>
                </p>
              )}
              {cms.contactPhone && <p>Phone: {cms.contactPhone}</p>}
              <div className="flex flex-wrap gap-3 pt-1 font-medium" style={{ color: accent }}>
                {cms.socialLinks?.instagram && <a href={cms.socialLinks.instagram} target="_blank" rel="noreferrer" className="hover:underline">Instagram</a>}
                {cms.socialLinks?.youtube && <a href={cms.socialLinks.youtube} target="_blank" rel="noreferrer" className="hover:underline">YouTube</a>}
                {cms.socialLinks?.linkedin && <a href={cms.socialLinks.linkedin} target="_blank" rel="noreferrer" className="hover:underline">LinkedIn</a>}
                {cms.socialLinks?.website && <a href={cms.socialLinks.website} target="_blank" rel="noreferrer" className="hover:underline">Website</a>}
              </div>
            </div>
          </div>
        </div>

        {/* Layer 2: Persistent Platform Brand Strip */}
        <div className="border-t border-slate-100 bg-slate-950 px-5 py-3 text-slate-300 sm:px-8 lg:px-12">
          <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2 text-[11px]">
            <span>&copy; {new Date().getFullYear()} {org.name}. All rights reserved.</span>
            <Link href="/" className="font-semibold text-white hover:underline">
              Powered by Twelve LMS
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
