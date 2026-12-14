'use client';

import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { User, Briefcase, GraduationCap, Building, ArrowRight, Users, CheckCircle2 } from 'lucide-react';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';

const COLOR_MAP: Record<string, string> = {
  blue: 'bg-blue-50 text-blue-600 border-blue-200',
  indigo: 'bg-indigo-50 text-indigo-600 border-indigo-200',
  emerald: 'bg-emerald-50 text-emerald-600 border-emerald-200',
  amber: 'bg-amber-50 text-amber-600 border-amber-200',
};

function RegisterChoiceInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const highlighted = searchParams.get('option');

  const options = [
    {
      id: 'individual',
      title: 'Students & Exam Aspirants',
      description: 'Prepare for competitive exams with live classes, mock tests, and certificates.',
      icon: User,
      color: 'blue',
      path: '/auth/register/individual',
      features: ['Self-paced & live courses', 'AI-proctored mock exams', 'Rank & score analytics', 'Verified certificates'],
    },
    {
      id: 'professional',
      title: 'Working Professionals',
      description: 'Upskill around your job with flexible modules and career-focused programs.',
      icon: Briefcase,
      color: 'indigo',
      path: '/auth/register/individual',
      features: ['Flexible weekend learning', 'Industry-aligned modules', 'Shareable certificates', 'Practical assessments'],
    },
    {
      id: 'institution',
      title: 'Universities & Colleges',
      description: 'Integrate NG-LMS into your campus and run secure online examinations.',
      icon: GraduationCap,
      color: 'emerald',
      path: '/auth/register/university',
      features: ['Bulk student onboarding', 'Safe Exam Browser (SEB)', 'Faculty & invigilator tools', 'Encrypted question papers'],
    },
    {
      id: 'enterprise',
      title: 'Businesses & Teams',
      description: 'Upskill employees with role-based tracks and real-time completion analytics.',
      icon: Building,
      color: 'amber',
      path: '/auth/register/business',
      features: ['Team & cohort management', 'Role-based access control', 'Progress & ROI tracking', 'Custom content & exams'],
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <SiteHeader />

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-14">
        <div className="text-center mb-12">
          <h1 className="font-heading text-4xl font-extrabold text-slate-900 mb-3">
            Join NG-LMS
          </h1>
          <p className="text-slate-600 text-sm max-w-2xl mx-auto">
            Choose the learning or assessment experience tailored to your goals.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6 mb-10">
          {options.map((option) => {
            const Icon = option.icon;
            const isHighlighted = highlighted === option.id;
            return (
              <div
                key={option.id}
                onClick={() => router.push(option.path)}
                className={`bg-white rounded-2xl border p-6 shadow-xs hover:shadow-lg transition-all cursor-pointer group flex flex-col justify-between ${
                  isHighlighted ? 'border-blue-500 ring-2 ring-blue-100' : 'border-slate-200 hover:border-blue-300'
                }`}
              >
                <div>
                  <div className="flex items-start gap-4 mb-4">
                    <div className={`w-12 h-12 rounded-xl border flex items-center justify-center flex-shrink-0 ${COLOR_MAP[option.color]}`}>
                      <Icon className="w-6 h-6" />
                    </div>
                    <div>
                      <h2 className="font-heading font-bold text-slate-900 text-lg group-hover:text-blue-600 transition-colors">
                        {option.title}
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">{option.description}</p>
                    </div>
                  </div>
                  <ul className="grid sm:grid-cols-2 gap-2 mb-5">
                    {option.features.map((f) => (
                      <li key={f} className="flex items-center gap-2 text-xs text-slate-600">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-600 inline-flex items-center gap-1">
                    Get Started <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="text-center">
          <Link
            href="/auth/login"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 transition-colors text-xs font-semibold"
          >
            <Users className="w-4 h-4" />
            Already have an account? Sign In
          </Link>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}

export default function RegisterChoicePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <RegisterChoiceInner />
    </Suspense>
  );
}
