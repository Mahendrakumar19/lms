'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Check, X, Shield, Award, Zap, GraduationCap, Briefcase, Building2 } from 'lucide-react';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import { plansApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';

type PricingTab = 'individuals' | 'professionals' | 'business';

const PLANS: Record<
  PricingTab,
  {
    name: string;
    price: string;
    period: string;
    badge?: string;
    desc: string;
    cta: string;
    href: string;
    features: { text: string; included: boolean }[];
  }[]
> = {
  individuals: [
    {
      name: 'Single Mock Exam',
      price: '₹999',
      period: 'per exam',
      desc: 'Ideal for trying one full AI-proctored mock test.',
      cta: 'Get Started',
      href: '/auth/register/individual',
      features: [
        { text: '1 AI-Proctored Mock Test', included: true },
        { text: 'Detailed Score Analysis', included: true },
        { text: 'PDF Admit Card', included: true },
        { text: 'Unlimited Retakes', included: false },
        { text: '1-on-1 Mentorship', included: false },
      ],
    },
    {
      name: 'Comprehensive Pack',
      price: '₹2,499',
      period: 'for 5 exams',
      badge: 'Most Popular',
      desc: 'Best for serious JEE, NEET, GATE & UPSC aspirants.',
      cta: 'Start Preparing',
      href: '/auth/register/individual',
      features: [
        { text: '5 AI-Proctored Mock Tests', included: true },
        { text: 'Detailed Score & Rank Analysis', included: true },
        { text: 'PDF Admit Card', included: true },
        { text: 'Unlimited Retakes', included: true },
        { text: 'Exam Strategy Sessions', included: true },
      ],
    },
    {
      name: 'Premium Pack',
      price: '₹4,999',
      period: 'for 10 exams',
      desc: 'Complete exam prep with personal mentorship.',
      cta: 'Go Premium',
      href: '/auth/register/individual',
      features: [
        { text: '10 AI-Proctored Mock Tests', included: true },
        { text: 'Detailed Score & Rank Analysis', included: true },
        { text: 'Unlimited Retakes', included: true },
        { text: '1-on-1 Faculty Mentorship', included: true },
        { text: 'Priority Support', included: true },
      ],
    },
  ],
  professionals: [
    {
      name: 'Starter Track',
      price: '₹1,499',
      period: 'per course',
      desc: 'Self-paced skill building with a verified certificate.',
      cta: 'Enroll Now',
      href: '/courses?type=course',
      features: [
        { text: 'Full Video & PDF Access', included: true },
        { text: 'Self-Paced Quizzes', included: true },
        { text: 'Verified Certificate', included: true },
        { text: 'Weekend Live Workshops', included: false },
        { text: 'Career Coaching', included: false },
      ],
    },
    {
      name: 'Pro Annual Pass',
      price: '₹9,999',
      period: 'per year',
      badge: 'Best Value',
      desc: 'Unlimited access to all career courses & certificates.',
      cta: 'Start Pro Pass',
      href: '/auth/register/individual',
      features: [
        { text: 'Unlimited Course Access', included: true },
        { text: 'Verified Certificates', included: true },
        { text: 'Weekend Live Workshops', included: true },
        { text: 'Hands-On Projects', included: true },
        { text: 'Dedicated Mentor Support', included: true },
      ],
    },
    {
      name: 'Executive Cohort',
      price: '₹19,999',
      period: 'per cohort',
      desc: 'Live instructor-led cohorts for working leaders.',
      cta: 'Join Cohort',
      href: '/auth/register/individual',
      features: [
        { text: 'Live Interactive Sessions', included: true },
        { text: 'Capstone Evaluation', included: true },
        { text: '1-on-1 Career Coaching', included: true },
        { text: 'Alumni & Peer Network', included: true },
        { text: 'Lifetime Recordings', included: true },
      ],
    },
  ],
  business: [
    {
      name: 'Team Starter',
      price: '₹2,999',
      period: 'per seat / yr',
      desc: 'For growing teams up to 50 learners.',
      cta: 'Register Team',
      href: '/auth/register/business',
      features: [
        { text: 'Up to 50 Active Seats', included: true },
        { text: 'Role-Based Access Control', included: true },
        { text: 'Team Progress Analytics', included: true },
        { text: 'Verified Certificates', included: true },
        { text: 'Custom Question Papers', included: false },
      ],
    },
    {
      name: 'University Campus',
      price: 'Custom',
      period: 'per semester',
      badge: 'Popular for Campuses',
      desc: 'Full LMS + secure AI-proctored online exams.',
      cta: 'Partner With Us',
      href: '/auth/register/university',
      features: [
        { text: 'Bulk Student & Faculty Onboarding', included: true },
        { text: 'Safe Exam Browser (SEB)', included: true },
        { text: 'Encrypted Question Papers', included: true },
        { text: 'Live Invigilator Console', included: true },
        { text: 'Center & Admit Card Management', included: true },
      ],
    },
    {
      name: 'Enterprise Suite',
      price: 'Custom',
      period: 'annual contract',
      desc: 'Tailored deployment for large organizations.',
      cta: 'Request Demo',
      href: '/auth/register/business',
      features: [
        { text: 'Unlimited Seats & Cohorts', included: true },
        { text: 'Custom Branded Portal', included: true },
        { text: 'Dedicated Account Manager', included: true },
        { text: 'API & SSO Integration', included: true },
        { text: 'SLA-Backed Uptime', included: true },
      ],
    },
  ],
};

function PricingInner() {
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<PricingTab>('individuals');
  const [dynamicPlans, setDynamicPlans] = useState<Record<PricingTab, any[]> | null>(null);
  const [selectedNotice, setSelectedNotice] = useState<string | null>(null);
  const [billingBusy, setBillingBusy] = useState(false);
  const [subscription, setSubscription] = useState<{ status: string; paidUntil?: string; hasProvider: boolean; cancelRequested: boolean }>();
  const authenticated = useAuthStore(state => state.isAuthenticated);

  useEffect(() => {
    if (!authenticated) return;
    plansApi.getMyAccess().then(({ data }) => setSubscription(data.subscription ?? undefined)).catch(() => {});
  }, [authenticated]);

  async function subscribe(planId: string) {
    setBillingBusy(true);
    setSelectedNotice(null);
    try {
      const { data } = await plansApi.startRecurringCheckout(planId);
      window.location.assign(data.checkoutUrl);
    } catch (error) {
      setSelectedNotice(error instanceof Error ? error.message : 'Could not open recurring checkout.');
    } finally { setBillingBusy(false); }
  }

  async function cancelSubscription() {
    setBillingBusy(true);
    setSelectedNotice(null);
    try {
      await plansApi.cancelRecurringSubscription();
      setSubscription(previous => previous && { ...previous, cancelRequested: true });
      setSelectedNotice('Cancellation confirmed. Any paid access remains available until the paid period ends.');
    } catch (error) {
      setSelectedNotice(error instanceof Error ? error.message : 'Could not cancel subscription.');
    } finally { setBillingBusy(false); }
  }

  useEffect(() => {
    const tab = searchParams.get('tab') as PricingTab | null;
    if (tab && tab in PLANS) {
      setActiveTab(tab);
    }
  }, [searchParams]);

  useEffect(() => {
    plansApi
      .getPublicPlans()
      .then((res) => {
        if (res?.success && res?.data?.plans?.length) {
          const catalog: { key: string; label: string }[] = res.data.featureCatalog || [];
          const grouped: Record<PricingTab, any[]> = {
            individuals: [],
            professionals: [],
            business: [],
          };
          for (const p of res.data.plans) {
            const cat = (p.category as PricingTab) in grouped ? (p.category as PricingTab) : 'individuals';
            const planFeatures: string[] = Array.isArray(p.features) ? p.features : [];
            grouped[cat].push({
              id: p.id,
              slug: p.slug,
              recurring: p.recurring,
              name: p.name,
              price: p.price,
              period: p.period,
              badge: p.badge || undefined,
              desc: p.description || '',
              cta: 'Select Plan',
              href: cat === 'business' ? '/auth/register/business' : '/auth/register/individual',
              features: catalog.slice(0, 6).map((c) => ({
                text: c.label,
                included: planFeatures.includes(c.key),
              })),
            });
          }
          setDynamicPlans(grouped);
        }
      })
      .catch(() => {});
  }, []);

  const displayedPlans = dynamicPlans && dynamicPlans[activeTab]?.length ? dynamicPlans[activeTab] : PLANS[activeTab];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <SiteHeader />

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-14">
        {subscription && (
          <section aria-label="Your subscription" className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <p>
              Subscription status <strong>{subscription.cancelRequested ? 'Cancellation scheduled' : subscription.status}</strong>
              {subscription.paidUntil && <> · Paid through {new Date(subscription.paidUntil).toLocaleDateString()}</>}
            </p>
            {subscription.hasProvider && !subscription.cancelRequested && ['created', 'authenticated', 'active', 'pending', 'halted', 'paused'].includes(subscription.status) &&
              <button type="button" disabled={billingBusy} onClick={cancelSubscription} className="rounded-lg border px-3 py-2 font-semibold">
                Cancel at period end
              </button>}
          </section>
        )}
        <div className="text-center mb-10">
          <h1 className="font-heading text-4xl font-extrabold text-slate-900 mb-3">
            Simple, Transparent Plans
          </h1>
          <p className="text-slate-600 text-sm max-w-2xl mx-auto">
            Choose the right plan for exam preparation, career upskilling, university campuses, or enterprise training.
          </p>
        </div>

        {/* Audience Tabs */}
        <div className="flex justify-center mb-10">
          <div className="inline-flex flex-wrap justify-center gap-1 p-1.5 rounded-2xl bg-slate-200/70">
            {[
              { key: 'individuals' as const, label: 'Students & Exams', icon: GraduationCap },
              { key: 'professionals' as const, label: 'Working Professionals', icon: Briefcase },
              { key: 'business' as const, label: 'Universities & Business', icon: Building2 },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold transition-all ${
                    activeTab === tab.key
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Plans Grid */}
        {selectedNotice && (
          <div className="mb-6 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium text-center">
            {selectedNotice}
          </div>
        )}
        <div className="grid lg:grid-cols-3 gap-6 mb-14">
          {displayedPlans.map((plan) => (
            <div
              key={plan.name}
              className={`bg-white rounded-2xl border p-7 flex flex-col justify-between transition-all ${
                plan.badge
                  ? 'border-blue-500 ring-2 ring-blue-100 shadow-lg'
                  : 'border-slate-200 shadow-xs hover:shadow-md'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h2 className="font-heading font-bold text-slate-900 text-lg">{plan.name}</h2>
                  {plan.badge && (
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                      {plan.badge}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mb-5">{plan.desc}</p>
                <div className="mb-6">
                  <span className="text-3xl font-extrabold text-slate-900">{plan.price}</span>
                  <span className="text-xs text-slate-500 ml-1.5">/ {plan.period}</span>
                </div>
                <ul className="space-y-3 mb-7">
                  {plan.features.map((f: { text: string; included: boolean }) => (
                    <li key={f.text} className="flex items-center gap-2.5 text-xs">
                      {f.included ? (
                        <Check className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                      ) : (
                        <X className="w-4 h-4 text-slate-300 flex-shrink-0" />
                      )}
                      <span className={f.included ? 'text-slate-700' : 'text-slate-400'}>{f.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {plan.recurring && authenticated ? (
                <button type="button" disabled={billingBusy} onClick={() => subscribe(plan.id)}
                  className="rounded-xl bg-blue-600 py-3 text-center text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60">
                  Subscribe with Razorpay
                </button>
              ) : <Link
                href={plan.recurring ? '/auth/login' : plan.href}
                className={`block text-center py-3 rounded-xl text-xs font-bold transition-colors ${
                  plan.badge
                    ? 'bg-blue-600 text-white hover:bg-blue-700'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {plan.recurring ? 'Sign in to subscribe' : plan.cta}
              </Link>}
            </div>
          ))}
        </div>

        {/* Highlights */}
        <div className="grid md:grid-cols-3 gap-6">
          <div className="text-center p-6 bg-white rounded-2xl border border-slate-200">
            <Zap className="w-7 h-7 text-amber-500 mx-auto mb-3" />
            <h3 className="font-heading font-bold text-slate-900 text-sm mb-1">Flexible Billing</h3>
            <p className="text-xs text-slate-500">Pay per exam, per course, or annual org plans.</p>
          </div>
          <div className="text-center p-6 bg-white rounded-2xl border border-slate-200">
            <Shield className="w-7 h-7 text-emerald-500 mx-auto mb-3" />
            <h3 className="font-heading font-bold text-slate-900 text-sm mb-1">AI Proctored &amp; Secure</h3>
            <p className="text-xs text-slate-500">SEB support, VPN blocking &amp; encrypted papers.</p>
          </div>
          <div className="text-center p-6 bg-white rounded-2xl border border-slate-200">
            <Award className="w-7 h-7 text-blue-500 mx-auto mb-3" />
            <h3 className="font-heading font-bold text-slate-900 text-sm mb-1">Verified Certificates</h3>
            <p className="text-xs text-slate-500">Shareable credentials for employers &amp; colleges.</p>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}

export default function PricingPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <PricingInner />
    </Suspense>
  );
}
