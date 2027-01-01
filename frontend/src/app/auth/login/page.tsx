'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import AuthPanel from '@/components/layout/AuthPanel';
import { Eye, EyeOff } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { lmsApi, organizationsApi } from '@/services/api';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';

function LoginPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const orgSlug = searchParams.get('org') || '';
  const setAuth = useAuthStore((s) => s.setAuth);
  const [orgBrand, setOrgBrand] = useState<{ name: string; slug: string; logoUrl?: string | null; primaryColor: string } | null>(null);

  useEffect(() => {
    if (!orgSlug) return;
    organizationsApi.getPublicBySlug(orgSlug)
      .then((res) => {
        if (res?.data?.organization) {
          setOrgBrand({
            name: res.data.organization.name,
            slug: res.data.organization.slug,
            logoUrl: res.data.organization.logoUrl,
            primaryColor: res.data.organization.primaryColor || '#2563EB',
          });
        }
      })
      .catch(() => {});
  }, [orgSlug]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await lmsApi.login({ email, password });
      if (res.success && res.data) {
        setAuth(res.data.user, res.data.accessToken);
        const role = (res.data.user.role || '').toUpperCase();
        if (role === 'ADMIN') {
          router.push('/admin/dashboard');
        } else if (role === 'INVIGILATOR') {
          router.push('/invigilator/dashboard');
        } else if (role === 'INSTRUCTOR' || role === 'FACULTY') {
          router.push('/faculty/dashboard');
        } else {
          router.push('/student/dashboard');
        }
      } else {
        setError(res.error || 'Login failed. Please check your credentials.');
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred during login.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#eef0f8]">
      <SiteHeader />
      <main className="grid flex-1 place-items-center px-4 py-10">
        <AuthPanel>
          {orgBrand && (
            <div className="mb-6 flex items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              {orgBrand.logoUrl ? (
                <img src={orgBrand.logoUrl} alt={orgBrand.name} className="size-7 rounded-lg object-cover" />
              ) : (
                <span className="size-7 rounded-lg text-xs font-black text-white flex items-center justify-center" style={{ backgroundColor: orgBrand.primaryColor }}>
                  {orgBrand.name.slice(0, 2).toUpperCase()}
                </span>
              )}
              <div className="text-left">
                <p className="text-xs font-bold text-slate-900 leading-tight">{orgBrand.name}</p>
                <p className="text-[10px] font-mono text-slate-500">/{orgBrand.slug}</p>
              </div>
            </div>
          )}
          {error && (
            <div role="alert" className="mb-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="login-email" className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                Email Address
              </label>
              <input
                type="email" id="login-email" autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@example.com"
                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition-all text-sm font-medium"
              />
            </div>

            <div>
              <div className="flex justify-between items-center mb-2">
                <label htmlFor="login-password" className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                  Password
                </label>
                <Link href="/auth/forgot-password" className="text-xs font-semibold text-blue-600 hover:text-blue-700 transition-colors">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  id="login-password" autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-3 pr-11 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition-all text-sm font-medium"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-4 rounded-xl font-bold text-white bg-blue-600 hover:opacity-90 focus:ring-4 focus:ring-blue-500/20 transition-all duration-200 disabled:opacity-50 shadow-sm text-sm cursor-pointer"
              style={orgBrand ? { backgroundColor: orgBrand.primaryColor } : undefined}
            >
              {loading ? 'Authenticating...' : orgBrand ? `Sign In to ${orgBrand.name}` : 'Sign In to Portal'}
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-slate-100 text-center text-sm text-slate-600">
            Don't have an account?{' '}
            <Link
              href={orgBrand ? `/auth/register/individual?org=${encodeURIComponent(orgBrand.slug)}` : '/auth/register'}
              className="font-bold text-blue-600 hover:opacity-80 transition-colors"
              style={orgBrand ? { color: orgBrand.primaryColor } : undefined}
            >
              Create an Account
            </Link>
          </div>
        </AuthPanel>
      </main>
      <SiteFooter />
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-[#eef0f8] text-slate-500 text-sm">Loading…</div>}>
      <LoginPageInner />
    </Suspense>
  );
}
