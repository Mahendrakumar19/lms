'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { User, Mail, Phone, GraduationCap, KeyRound } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { lmsApi, organizationsApi } from '@/services/api';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';

function IndividualSignUpInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const setAuth = useAuthStore((s) => s.setAuth);
  const orgSlugParam = searchParams.get('org') || '';
  const codeParam = searchParams.get('code') || '';
  const [orgBrand, setOrgBrand] = useState<{ name: string; logoUrl?: string | null; primaryColor: string } | null>(null);

  useEffect(() => {
    if (!orgSlugParam) return;
    organizationsApi.getPublicBySlug(orgSlugParam)
      .then((res) => {
        if (res?.data?.organization) {
          setOrgBrand({
            name: res.data.organization.name,
            logoUrl: res.data.organization.logoUrl,
            primaryColor: res.data.organization.primaryColor || '#2563EB',
          });
        }
      })
      .catch(() => {});
  }, [orgSlugParam]);

  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    mobile: '',
    password: '',
    targetCourse: '',
    joinCode: codeParam,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await lmsApi.register({
        ...formData,
        joinCode: formData.joinCode.trim() || undefined,
        orgSlug: orgSlugParam || undefined,
        userType: 'individual',
      });
      if (res.success && res.data) {
        setAuth(res.data.user, res.data.accessToken);
        router.push(`/auth/verify-otp?email=${encodeURIComponent(formData.email)}`);
      } else {
        setError(res.error || 'Registration failed. Please verify your details.');
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred during registration.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <SiteHeader />
      <main className="flex-1 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          {orgBrand && (
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 shadow-sm">
              {orgBrand.logoUrl ? (
                <img src={orgBrand.logoUrl} alt={orgBrand.name} className="size-6 rounded-md object-cover" />
              ) : (
                <span className="size-6 rounded-md text-[10px] font-black text-white flex items-center justify-center" style={{ backgroundColor: orgBrand.primaryColor }}>
                  {orgBrand.name.slice(0, 2).toUpperCase()}
                </span>
              )}
              <span className="text-xs font-bold text-slate-800">{orgBrand.name}</span>
            </div>
          )}
          <h1 className="font-heading text-3xl font-extrabold text-slate-900 mb-2">
            {orgBrand ? `Join ${orgBrand.name}` : 'Create Your Account'}
          </h1>
          <p className="text-slate-600 text-sm">Join thousands of learners mastering their exams &amp; skills</p>
        </div>

        {/* Form Card */}
        <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-8">
          {(orgSlugParam || formData.joinCode) && (
            <div className="mb-4 rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2.5 text-xs text-blue-800">
              Joining organization: <strong className="font-mono">{orgSlugParam || 'via Join Code'}</strong>
            </div>
          )}
          {error && (
            <div className="mb-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
                <User className="w-4 h-4" />
                Full Name
              </label>
              <input
                type="text"
                required
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                placeholder="John Doe"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
                <Mail className="w-4 h-4" />
                Email Address
              </label>
              <input
                type="email"
                required
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="you@example.com"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
                <Phone className="w-4 h-4" />
                Mobile Number
              </label>
              <input
                type="tel"
                required
                pattern="[6-9][0-9]{9}"
                value={formData.mobile}
                onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
                placeholder="9876543210"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
                <GraduationCap className="w-4 h-4" />
                Target Course / Exam
              </label>
              <input
                type="text"
                required
                value={formData.targetCourse}
                onChange={(e) => setFormData({ ...formData, targetCourse: e.target.value })}
                placeholder="e.g. B.Tech CSE, AI/ML, Data Science"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
                <KeyRound className="w-4 h-4" />
                Organization Join Code <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                type="text"
                value={formData.joinCode}
                onChange={(e) => setFormData({ ...formData, joinCode: e.target.value.toUpperCase() })}
                placeholder="e.g. ORANGE-4K9M"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm font-mono uppercase"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password (min 8 characters)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                placeholder="••••••••"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
              <p className="text-xs text-slate-400 mt-1">Minimum 8 characters</p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3.5 px-4 rounded-xl font-semibold text-white bg-blue-600 hover:opacity-90 transition-all duration-200 disabled:opacity-50 shadow-lg text-sm"
              style={orgBrand ? { backgroundColor: orgBrand.primaryColor } : undefined}
            >
              {loading ? 'Creating Your Account...' : 'Get Started & Verify OTP'}
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-slate-200 text-center text-xs text-slate-500">
            By signing up, you agree to our{' '}
            <Link href="/terms" className="font-semibold text-blue-600 hover:text-blue-500">Terms</Link>
            {' '}and{' '}
            <Link href="/privacy" className="font-semibold text-blue-600 hover:text-blue-500">Privacy Policy</Link>
          </div>

          <div className="mt-4 text-center">
            <Link href="/auth/register" className="text-xs text-blue-600 hover:text-blue-500 font-medium">
              Need help? Contact support
            </Link>
          </div>
        </div>
      </div>
      </main>
      <SiteFooter />
    </div>
  );
}

export default function IndividualSignUp() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-slate-500 text-sm">Loading…</div>}>
      <IndividualSignUpInner />
    </Suspense>
  );
}