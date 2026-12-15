'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ChevronRight,
  BookOpen,
  GraduationCap,
  Briefcase,
  Building2,
  ShieldCheck,
  Award,
  Video,
  BarChart3,
  Clock,
  CheckCircle2,
  ArrowRight,
  Users,
  Sparkles,
} from 'lucide-react';
import SiteHeader, { AudienceKey } from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import { HeroMotion } from '@/components/ui/MotionPrimitives';
import GradientASCII from '@/components/GradientASCII';
import { lmsApi, adminApi } from '@/services/api';

interface CourseItem {
  id: string;
  title: string;
  description?: string;
  type: string;
  duration?: string;
  price?: number;
  discountedPrice?: number | null;
  thumbnailUrl?: string | null;
  badge?: string | null;
}

const AUDIENCE_CONTENT: Record<
  AudienceKey,
  {
    eyebrow: string;
    headline: string;
    highlight: string;
    subtext: string;
    primaryCta: string;
    primaryHref: string;
    secondaryCta: string;
    secondaryHref: string;
    bullets: string[];
    cardTitle: string;
    cardSubtitle: string;
    cardBadge: string;
    cardStats: { value: string; label: string }[];
    cardCta: string;
    cardHref: string;
  }
> = {
  individuals: {
    eyebrow: 'For Students & Exam Aspirants',
    headline: 'Master Exams & Build Skills',
    highlight: 'Without Limits',
    subtext:
      'Prepare for JEE, NEET, GATE, CAT, UPSC or learn job-ready skills with live classes, AI-proctored mock exams, and verified certificates.',
    primaryCta: 'Join for Free',
    primaryHref: '/auth/register/individual',
    secondaryCta: 'Explore Courses',
    secondaryHref: '/courses',
    bullets: ['Live & recorded classes', 'AI-proctored mock tests', 'Verified certificates'],
    cardTitle: 'Student Progress Snapshot',
    cardSubtitle: 'JEE & Competitive Prep Track',
    cardBadge: 'Live Cohort',
    cardStats: [
      { value: '94.2', label: 'Percentile' },
      { value: 'Top 6%', label: 'Rank Band' },
      { value: '+14%', label: 'This Month' },
    ],
    cardCta: 'Open Student Portal',
    cardHref: '/student/dashboard',
  },
  professionals: {
    eyebrow: 'For Working Professionals',
    headline: 'Upskill Around Your Job &',
    highlight: 'Advance Your Career',
    subtext:
      'Flexible self-paced programs, weekend live workshops, and industry-recognized certificates designed for busy schedules.',
    primaryCta: 'Start Upskilling',
    primaryHref: '/auth/register/individual',
    secondaryCta: 'Browse Career Programs',
    secondaryHref: '/courses?type=course',
    bullets: ['Weekend & self-paced learning', 'Shareable career certificates', 'Practical projects & assessments'],
    cardTitle: 'Career Growth Track',
    cardSubtitle: 'Self-Paced Professional Learning',
    cardBadge: 'Flexible',
    cardStats: [
      { value: '4 hrs', label: 'Weekly Pace' },
      { value: '12+', label: 'Skill Modules' },
      { value: '100%', label: 'Online' },
    ],
    cardCta: 'Explore Career Courses',
    cardHref: '/courses?type=course',
  },
  universities: {
    eyebrow: 'For Universities & Colleges',
    headline: 'Deliver Modern Learning &',
    highlight: 'Secure Online Exams',
    subtext:
      'Onboard cohorts at scale, empower faculty with structured CMS tools, and run tamper-proof exams with Safe Exam Browser & AI proctoring.',
    primaryCta: 'Partner With Us',
    primaryHref: '/auth/register/university',
    secondaryCta: 'View Institution Plans',
    secondaryHref: '/pricing?tab=business',
    bullets: ['Bulk student & faculty management', 'SEB & encrypted question papers', 'Real-time invigilator console'],
    cardTitle: 'Campus Assessment Suite',
    cardSubtitle: 'Institution Control Center',
    cardBadge: 'Verified',
    cardStats: [
      { value: '50+', label: 'Exam Centers' },
      { value: '25K+', label: 'Candidates' },
      { value: '99.9%', label: 'Uptime' },
    ],
    cardCta: 'Explore Admin Console',
    cardHref: '/admin',
  },
  businesses: {
    eyebrow: 'For Businesses & L&D Teams',
    headline: 'Train Your Workforce &',
    highlight: 'Measure Real ROI',
    subtext:
      'Upskill employees with curated learning paths, role-based assignments, completion analytics, and verified internal certifications.',
    primaryCta: 'Request Team Access',
    primaryHref: '/auth/register/business',
    secondaryCta: 'Compare Business Plans',
    secondaryHref: '/pricing?tab=business',
    bullets: ['Role-based team dashboards', 'Custom courses & assessments', 'Detailed skill analytics'],
    cardTitle: 'Team Learning Dashboard',
    cardSubtitle: 'Enterprise Upskilling',
    cardBadge: 'Enterprise',
    cardStats: [
      { value: '88%', label: 'Completion' },
      { value: '3.2×', label: 'Faster Ramp' },
      { value: 'SSO', label: 'Ready' },
    ],
    cardCta: 'View Enterprise Plans',
    cardHref: '/pricing?tab=business',
  },
};

const PERSONA_CARDS = [
  {
    key: 'individuals' as AudienceKey,
    title: 'Students & Aspirants',
    desc: 'Structured exam prep, live lectures, daily mock tests, and detailed rank analytics.',
    href: '/auth/register/individual',
    icon: GraduationCap,
    bg: 'bg-blue-50 text-blue-600',
    cta: 'Start Learning',
  },
  {
    key: 'professionals' as AudienceKey,
    title: 'Working Professionals',
    desc: 'Learn new skills on your schedule with flexible modules and career-boosting certificates.',
    href: '/courses?type=course',
    icon: Briefcase,
    bg: 'bg-indigo-50 text-indigo-600',
    cta: 'Explore Skills',
  },
  {
    key: 'universities' as AudienceKey,
    title: 'Universities & Colleges',
    desc: 'Conduct secure online exams, manage faculty & centers, and track cohort outcomes.',
    href: '/auth/register/university',
    icon: Building2,
    bg: 'bg-emerald-50 text-emerald-600',
    cta: 'For Campuses',
  },
  {
    key: 'businesses' as AudienceKey,
    title: 'Businesses & Teams',
    desc: 'Upskill employees with custom curricula, progress tracking, and team certification.',
    href: '/auth/register/business',
    icon: BarChart3,
    bg: 'bg-amber-50 text-amber-600',
    cta: 'For Enterprises',
  },
];

const POPULAR_EXAMS = [
  { name: 'JEE Main', field: 'Engineering' },
  { name: 'JEE Advanced', field: 'Engineering' },
  { name: 'NEET', field: 'Medical' },
  { name: 'GATE', field: 'Post Graduate' },
  { name: 'CAT', field: 'Management' },
  { name: 'CLAT', field: 'Law' },
  { name: 'UPSC', field: 'Civil Services' },
  { name: 'SSC & Banking', field: 'Govt Jobs' },
];

const TYPE_LABELS: Record<string, string> = {
  course: 'Course',
  exam: 'Exam',
  entrance_exam: 'Entrance Exam',
  test_series: 'Test Series',
};

function HomePageInner() {
  const searchParams = useSearchParams();
  const [audience, setAudience] = useState<AudienceKey>('individuals');
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [courseTab, setCourseTab] = useState<'all' | 'course' | 'exam' | 'test_series'>('all');
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [cmsHome, setCmsHome] = useState<any>(null);

  useEffect(() => {
    const param = searchParams.get('audience') as AudienceKey | null;
    if (param && param in AUDIENCE_CONTENT) {
      setAudience(param);
    }
  }, [searchParams]);

  useEffect(() => {
    const load = async () => {
      try {
        const [coursesRes, cmsRes] = await Promise.all([
          lmsApi.getCourses(false),
          adminApi.getWebsiteCms().catch(() => null),
        ]);
        if (coursesRes?.success && Array.isArray(coursesRes.data)) {
          setCourses(coursesRes.data);
        }
        if (cmsRes?.success && cmsRes.data?.home) {
          setCmsHome(cmsRes.data.home);
        }
      } catch {
        setCourses([]);
      } finally {
        setLoadingCourses(false);
      }
    };
    load();
  }, []);

  const content = AUDIENCE_CONTENT[audience];

  const displayedCourses = courses
    .filter((c) => (courseTab === 'all' ? true : c.type === courseTab))
    .slice(0, 6);

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      <SiteHeader activeAudience={audience} onAudienceChange={setAudience} dark />

      <main className="flex-1">
        {/* Hero Section */}
        <HeroMotion>
        <section className="relative overflow-hidden bg-slate-950 border-b border-slate-800 h-[85vh] min-h-[540px]">
          <div className="absolute inset-0">
            <GradientASCII
              colors={['#1e3fd8', '#f6f8ff', '#a5d8ff', '#38bdf8']}
              shape="horizon"
              characters=" =+xX0S8#@"
              cellSize={18}
              density={0.8}
            />
          </div>
          <div className="relative z-10 h-full max-w-7xl mx-auto px-6 pb-12 flex flex-col justify-end">
            <div className="max-w-2xl">
              <h1 className="font-heading text-3xl sm:text-5xl font-extrabold text-white tracking-tight leading-[1.1] mb-3">
                {audience === 'individuals' && cmsHome?.heroHeadline ? cmsHome.heroHeadline : content.headline}{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-300 to-blue-400">
                  {audience === 'individuals' && cmsHome?.heroHighlight ? cmsHome.heroHighlight : content.highlight}
                </span>
              </h1>
              <p className="text-slate-300 text-sm sm:text-base leading-relaxed mb-6">
                {audience === 'individuals' && cmsHome?.heroSubtext ? cmsHome.heroSubtext : content.subtext}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={content.primaryHref}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold shadow-lg shadow-blue-600/25 transition-all"
                >
                  {content.primaryCta}
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href={content.secondaryHref}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 backdrop-blur-md text-sm font-bold transition-all"
                >
                  {content.secondaryCta}
                </Link>
              </div>
            </div>
          </div>
          {false && (
          <div className="relative z-10 max-w-7xl mx-auto px-6 py-14 lg:py-20 grid lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 border border-blue-400/30 text-blue-200 text-xs font-semibold mb-5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{content.eyebrow}</span>
              </div>

              <h1 className="font-heading text-4xl sm:text-5xl lg:text-[54px] font-extrabold text-white tracking-tight leading-[1.08] mb-5">
                {audience === 'individuals' && cmsHome?.heroHeadline ? cmsHome.heroHeadline : content.headline}{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-400">
                  {audience === 'individuals' && cmsHome?.heroHighlight ? cmsHome.heroHighlight : content.highlight}
                </span>
              </h1>

              <p className="text-slate-300 text-base sm:text-lg leading-relaxed max-w-xl mb-7">
                {audience === 'individuals' && cmsHome?.heroSubtext ? cmsHome.heroSubtext : content.subtext}
              </p>

              {/* CTAs */}
              <div className="flex flex-wrap items-center gap-3 mb-6">
                <Link
                  href={content.primaryHref}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-md shadow-blue-600/20 transition-all"
                >
                  {content.primaryCta}
                  <ChevronRight className="w-4 h-4" />
                </Link>
                <Link
                  href={content.secondaryHref}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white hover:bg-blue-50 text-blue-700 border border-blue-600 text-sm font-bold transition-all"
                >
                  {content.secondaryCta}
                </Link>
              </div>

              <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-600">
                {content.bullets.map((b) => (
                  <span key={b} className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                    {b}
                  </span>
                ))}
              </div>
            </div>

            {/* Right Product Preview Card */}
            <div className="lg:col-span-5">
              <div className="bg-white rounded-3xl shadow-xl border border-slate-200 p-7 max-w-md mx-auto">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white font-black text-sm">
                      NG
                    </div>
                    <div>
                      <h3 className="font-heading font-bold text-slate-900 text-sm">{content.cardTitle}</h3>
                      <p className="text-xs text-slate-500">{content.cardSubtitle}</p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                    {content.cardBadge}
                  </span>
                </div>

                <div className="bg-slate-900 rounded-2xl p-6 mb-5 text-white">
                  <div className="flex items-baseline justify-between mb-3">
                    <span className="text-xs text-slate-400">Overall Readiness</span>
                    <span className="text-2xl font-extrabold text-white">85%</span>
                  </div>
                  <div className="w-full bg-slate-700 rounded-full h-2 mb-6 overflow-hidden">
                    <div className="bg-gradient-to-r from-blue-400 to-indigo-400 h-2 rounded-full w-[85%]" />
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-center">
                    {content.cardStats.map((stat) => (
                      <div key={stat.label} className="bg-slate-800/80 rounded-xl py-3 px-2">
                        <div className="font-bold text-white text-base">{stat.value}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{stat.label}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <Link
                  href={content.cardHref}
                  className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition-colors flex items-center justify-center gap-1.5"
                >
                  {content.cardCta}
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
          )}
        </section>
        </HeroMotion>

        {/* Trust Strip */}
        <section className="bg-slate-50 border-b border-slate-200 py-8 px-6">
          <div className="max-w-7xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
            {[
              { value: cmsHome?.statLearners || '25,000+', label: 'Active Learners' },
              { value: cmsHome?.statCourses || '120+', label: 'Courses & Exam Tracks' },
              { value: cmsHome?.statCenters || '50+', label: 'Partner Exam Centers' },
              { value: cmsHome?.statUptime || '99.9%', label: 'Proctored Exam Uptime' },
            ].map((s) => (
              <div key={s.label}>
                <p className="font-heading text-2xl sm:text-3xl font-extrabold text-slate-900">{s.value}</p>
                <p className="text-xs text-slate-500 mt-1">{s.label}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Choose Your Path (4 Personas) */}
        <section className="max-w-7xl mx-auto px-6 py-16">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="font-heading text-3xl font-extrabold text-slate-900">Built for every learner &amp; organization</h2>
              <p className="text-sm text-slate-600 mt-2">
                Whether you&apos;re a student, working professional, university, or enterprise team — NG-LMS adapts to you.
              </p>
            </div>
            <Link href="/auth/register" className="text-xs font-bold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1">
              Compare all paths <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {PERSONA_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.key}
                  href={card.href}
                  className="group bg-white rounded-2xl border border-slate-200 p-6 hover:border-blue-300 hover:shadow-lg transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className={`w-11 h-11 rounded-xl flex items-center justify-center mb-4 ${card.bg}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="font-heading font-bold text-slate-900 text-base mb-2 group-hover:text-blue-600 transition-colors">
                      {card.title}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed mb-5">{card.desc}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-600">
                    {card.cta} <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Live CMS Course Catalog Preview */}
        <section className="bg-slate-50 border-y border-slate-200 py-16 px-6">
          <div className="max-w-7xl mx-auto">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
              <div>
                <h2 className="font-heading text-3xl font-extrabold text-slate-900">Explore Programs &amp; Courses</h2>
                <p className="text-sm text-slate-600 mt-1">Live catalog published directly from the NG-LMS CMS.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'course', label: 'Courses' },
                    { key: 'exam', label: 'Exams' },
                    { key: 'test_series', label: 'Test Series' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => setCourseTab(tab.key)}
                    className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                      courseTab === tab.key
                        ? 'bg-blue-600 text-white'
                        : 'bg-white text-slate-600 border border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {loadingCourses ? (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-56 bg-white rounded-2xl border border-slate-200 animate-pulse p-6" />
                ))}
              </div>
            ) : displayedCourses.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
                <BookOpen className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="font-semibold text-slate-700 text-sm mb-1">No published courses in this category yet</p>
                <p className="text-xs text-slate-500 mb-5">Publish a course in the Admin CMS to see it live here.</p>
                <Link
                  href="/courses"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
                >
                  Open Full Catalog <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {displayedCourses.map((course) => (
                  <Link
                    key={course.id}
                    href={`/courses/${course.id}`}
                    className="group bg-white rounded-2xl border border-slate-200 overflow-hidden hover:border-blue-300 hover:shadow-lg transition-all flex flex-col justify-between"
                  >
                    <div>
                      <div className="h-36 bg-gradient-to-br from-blue-600/10 to-indigo-600/10 relative flex items-center justify-center overflow-hidden">
                        {course.thumbnailUrl ? (
                          <img src={course.thumbnailUrl} alt={course.title} className="w-full h-full object-cover" />
                        ) : (
                          <BookOpen className="w-10 h-10 text-blue-600/60" />
                        )}
                        <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full bg-white/95 text-slate-800 text-[10px] font-bold shadow-xs">
                          {course.badge || TYPE_LABELS[course.type] || course.type}
                        </span>
                      </div>
                      <div className="p-5">
                        <h3 className="font-heading font-bold text-slate-900 text-base mb-1.5 line-clamp-2 group-hover:text-blue-600 transition-colors">
                          {course.title}
                        </h3>
                        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                          {course.description || 'Structured learning program with verified certification.'}
                        </p>
                      </div>
                    </div>
                    <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Clock className="w-3.5 h-3.5" />
                        {course.duration || 'Self-paced'}
                      </span>
                      <span className="font-bold text-slate-900">
                        {course.price && course.price > 0 ? (
                          course.discountedPrice && course.discountedPrice < course.price ? (
                            <>
                              ₹{course.discountedPrice.toLocaleString()}{' '}
                              <span className="text-slate-400 line-through font-normal">
                                ₹{course.price.toLocaleString()}
                              </span>
                            </>
                          ) : (
                            `₹${course.price.toLocaleString()}`
                          )
                        ) : (
                          <span className="text-emerald-600">Free</span>
                        )}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}

            <div className="text-center mt-10">
              <Link
                href="/courses"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white border border-slate-300 hover:border-blue-500 text-slate-800 hover:text-blue-600 text-xs font-bold transition-colors"
              >
                Browse All Courses <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </section>

        {/* Popular Exams */}
        <section className="max-w-7xl mx-auto px-6 py-16">
          <div className="text-center mb-10">
            <h2 className="font-heading text-3xl font-extrabold text-slate-900">Popular Exam Tracks</h2>
            <p className="text-sm text-slate-600 mt-2">Dedicated prep &amp; AI-proctored mock exams across India&apos;s top tests</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {POPULAR_EXAMS.map((exam) => (
              <Link
                key={exam.name}
                href={`/courses?q=${encodeURIComponent(exam.name)}`}
                className="p-5 bg-white rounded-2xl border border-slate-200 hover:border-blue-300 hover:shadow-md transition-all text-center"
              >
                <h3 className="font-heading font-bold text-slate-900 text-sm">{exam.name}</h3>
                <p className="text-xs text-slate-500 mt-1">{exam.field}</p>
              </Link>
            ))}
          </div>
        </section>

        {/* Platform Capabilities */}
        <section className="bg-slate-50 border-t border-slate-200 py-16 px-6">
          <div className="max-w-7xl mx-auto">
            <div className="text-center mb-10">
              <h2 className="font-heading text-3xl font-extrabold text-slate-900">Everything you need in one platform</h2>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {[
                { icon: Video, title: 'Live & Recorded Classes', desc: 'HD streaming, OBS live classrooms, and downloadable resources.' },
                { icon: ShieldCheck, title: 'AI-Proctored Exams', desc: 'Camera checks, session binding, VPN blocking & Safe Exam Browser.' },
                { icon: Award, title: 'Verified Certificates', desc: 'Shareable proof of completion for colleges and employers.' },
                { icon: Users, title: 'Role-Based Portals', desc: 'Dedicated dashboards for students, invigilators, and admins.' },
              ].map((f) => (
                <div key={f.title} className="bg-white rounded-2xl border border-slate-200 p-6">
                  <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                    <f.icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-heading font-bold text-slate-900 text-sm mb-1.5">{f.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{f.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA Banner */}
        <section className="bg-gradient-to-r from-blue-600 to-indigo-700 text-white py-16 px-6">
          <div className="max-w-4xl mx-auto text-center">
            <h2 className="font-heading text-3xl sm:text-4xl font-extrabold text-white mb-4">
              Ready to start learning or launch exams for your organization?
            </h2>
            <p className="text-blue-100 text-sm sm:text-base mb-8 max-w-2xl mx-auto">
              Join thousands of students, working professionals, and institutions on NG-LMS today.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                href="/auth/register"
                className="px-7 py-3.5 rounded-xl bg-white text-blue-700 hover:bg-blue-50 text-sm font-bold shadow-lg transition-colors"
              >
                Create Free Account
              </Link>
              <Link
                href="/pricing"
                className="px-7 py-3.5 rounded-xl bg-blue-500/30 border border-white/40 text-white hover:bg-blue-500/50 text-sm font-bold transition-colors"
              >
                View Plans &amp; Pricing
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <HomePageInner />
    </Suspense>
  );
}
