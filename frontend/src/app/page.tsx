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
  const [demoTheme, setDemoTheme] = useState<'midnight' | 'aurora' | 'sunset'>('sunset');

  const DEMO_THEMES = {
    midnight: { name: 'Midnight Slate', accent: '#2563EB', sidebar: '#131835', bg: '#f8fafc', slug: 'apex-academy', initials: 'AA' },
    aurora:   { name: 'Aurora Emerald', accent: '#059669', sidebar: '#062c28', bg: '#f0fdf9', slug: 'greenfield-edu', initials: 'GE' },
    sunset:   { name: 'Sunset Executive', accent: '#EA580C', sidebar: '#271713', bg: '#fff7ed', slug: 'orange-edu', initials: 'OE' },
  } as const;
  const activeDemo = DEMO_THEMES[demoTheme];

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
        <section className="relative overflow-hidden bg-slate-950 min-h-[76vh] pt-28 pb-16 flex items-center">
          <div className="absolute inset-0">
            <GradientASCII
              colors={['#1e3fd8', '#f6f8ff', '#a5d8ff', '#38bdf8']}
              shape="horizon"
              characters=" =+xX0S8#@"
              cellSize={18}
              density={0.8}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-slate-950/20" />
          </div>

          <div className="relative z-10 w-full max-w-[1400px] mx-auto px-6 lg:px-12 grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 border border-blue-300/30 text-sky-200 text-xs font-semibold mb-5 backdrop-blur-sm">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{content.eyebrow}</span>
              </div>

              <h1 className="font-heading text-4xl sm:text-5xl lg:text-[56px] font-extrabold text-white tracking-tight leading-[1.08] mb-4">
                {audience === 'individuals' && cmsHome?.heroHeadline ? cmsHome.heroHeadline : content.headline}{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-300 to-blue-400">
                  {audience === 'individuals' && cmsHome?.heroHighlight ? cmsHome.heroHighlight : content.highlight}
                </span>
              </h1>

              <p className="text-slate-200 text-base sm:text-lg leading-relaxed max-w-2xl mb-7">
                {audience === 'individuals' && cmsHome?.heroSubtext ? cmsHome.heroSubtext : content.subtext}
              </p>

              <div className="flex flex-wrap items-center gap-3 mb-6">
                <Link
                  href={content.primaryHref}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold shadow-lg shadow-blue-600/25 transition-all"
                >
                  {content.primaryCta}
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href={content.secondaryHref}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/25 backdrop-blur-md text-sm font-bold transition-all"
                >
                  {content.secondaryCta}
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300">
                {content.bullets.map((b) => (
                  <span key={b} className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-sky-300" />
                    {b}
                  </span>
                ))}
              </div>
            </div>

            {/* Right Glassmorphic Preview Card */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-white/20 bg-slate-900/65 p-6 backdrop-blur-xl shadow-2xl">
                <div className="flex items-start justify-between gap-3 mb-5">
                  <div>
                    <p className="text-xs font-semibold text-sky-300 uppercase tracking-wider">{content.cardBadge}</p>
                    <h2 className="text-lg font-extrabold text-white mt-0.5">{content.cardTitle}</h2>
                    <p className="text-xs text-slate-300">{content.cardSubtitle}</p>
                  </div>
                  <div className="size-10 rounded-xl bg-blue-600/30 border border-blue-400/30 flex items-center justify-center text-sky-200">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5 mb-5">
                  {content.cardStats.map((st) => (
                    <div key={st.label} className="rounded-xl bg-white/10 border border-white/10 p-3 text-center">
                      <p className="text-base font-extrabold text-white tabular-nums">{st.value}</p>
                      <p className="text-[10px] text-slate-300 mt-0.5">{st.label}</p>
                    </div>
                  ))}
                </div>

                <Link
                  href={content.cardHref}
                  className="w-full py-3 rounded-xl bg-white hover:bg-slate-100 text-slate-950 font-bold text-xs transition-colors flex items-center justify-center gap-1.5"
                >
                  {content.cardCta}
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </section>
        </HeroMotion>

        {/* Smooth Dark-to-Light Capability Strip */}
        <section className="bg-gradient-to-b from-slate-950 via-slate-900 to-slate-900 border-b border-slate-800 py-6 px-6">
          <div className="max-w-[1400px] mx-auto grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
            {[
              { icon: Building2, title: 'Multi-Tenant Ready', desc: 'Isolated /org/[slug] portals' },
              { icon: ShieldCheck, title: 'Exam Security', desc: 'AI Proctoring & SEB ready' },
              { icon: Award, title: 'Verified Certificates', desc: 'Instant public /verify/[id]' },
              { icon: Sparkles, title: 'BYOK Integrations', desc: 'Custom Storage, Email & APIs' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-center justify-center gap-3 rounded-xl bg-white/5 border border-white/10 px-4 py-3 text-left">
                  <Icon className="w-5 h-5 text-sky-300 flex-shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-white">{item.title}</p>
                    <p className="text-[11px] text-slate-400">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Interactive Multi-Tenant Academy Showcase */}
        <section className="bg-slate-50 border-b border-slate-200 py-14 px-6 lg:px-12">
          <div className="max-w-[1400px] mx-auto grid lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-4">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-semibold text-blue-700">
                <Building2 className="w-3.5 h-3.5" /> Multi-Tenant SaaS Platform
              </span>
              <h2 className="font-heading text-3xl font-extrabold text-slate-900 tracking-tight">
                Launch Your Own Branded Academy in Minutes
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Every institute gets an isolated portal (<code className="font-mono text-xs bg-slate-200/70 px-1.5 py-0.5 rounded">/org/your-name</code>),
                custom logo, live dashboard themes, student join codes, Tenant CMS, and bring-your-own API keys.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {(Object.keys(DEMO_THEMES) as ('midnight' | 'aurora' | 'sunset')[]).map((key) => {
                  const t = DEMO_THEMES[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setDemoTheme(key)}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        demoTheme === key ? 'border-slate-900 bg-white shadow-sm' : 'border-slate-200 bg-white/70 hover:bg-white'
                      }`}
                    >
                      <span className="size-3.5 rounded-full" style={{ backgroundColor: t.accent }} />
                      {t.name}
                    </button>
                  );
                })}
              </div>
              <div className="pt-2">
                <Link
                  href="/auth/register/university"
                  className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:opacity-90"
                  style={{ backgroundColor: activeDemo.accent }}
                >
                  Create Your Organization <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-4 py-2 text-[11px] text-slate-500">
                  <span className="font-mono">twelvelms.vercel.app/org/{activeDemo.slug}</span>
                  <span className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ backgroundColor: activeDemo.accent }}>
                    Live Preview
                  </span>
                </div>
                <div className="grid grid-cols-[120px_1fr] min-h-[240px]">
                  <div className="p-3 text-white space-y-2 transition-colors duration-300" style={{ backgroundColor: activeDemo.sidebar }}>
                    <div className="flex items-center gap-2 pb-2 border-b border-white/10">
                      <span className="size-6 rounded-lg flex items-center justify-center text-[10px] font-black text-white" style={{ backgroundColor: activeDemo.accent }}>
                        {activeDemo.initials}
                      </span>
                      <span className="text-[11px] font-bold truncate">{activeDemo.name.split(' ')[0]}</span>
                    </div>
                    {['Dashboard', 'Courses', 'Exams', 'Branding'].map((item, idx) => (
                      <div
                        key={item}
                        className="rounded-md px-2 py-1 text-[10px] font-medium"
                        style={idx === 0 ? { backgroundColor: `${activeDemo.accent}44`, color: '#fff' } : { color: 'rgba(255,255,255,0.65)' }}
                      >
                        {item}
                      </div>
                    ))}
                  </div>
                  <div className="p-5 transition-colors duration-300" style={{ backgroundColor: activeDemo.bg }}>
                    <div className="rounded-xl p-4 text-white mb-4 transition-colors duration-300" style={{ background: `linear-gradient(135deg, ${activeDemo.sidebar}, ${activeDemo.accent})` }}>
                      <p className="text-[10px] uppercase tracking-wider opacity-80">Official Portal</p>
                      <p className="text-lg font-extrabold mt-0.5">Learn with {activeDemo.name}</p>
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                      {['Courses', 'Mock Exams', 'Certificates'].map((c) => (
                        <div key={c} className="rounded-lg bg-white border border-slate-200 p-3">
                          <div className="h-1.5 w-8 rounded mb-2" style={{ backgroundColor: activeDemo.accent }} />
                          <p className="text-xs font-bold text-slate-800">{c}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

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
