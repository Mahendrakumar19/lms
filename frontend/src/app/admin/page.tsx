'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AuthPanel from '@/components/layout/AuthPanel';
import { useAuthStore } from '@/stores/authStore';
import { lmsApi } from '@/services/api';

export default function AdminLoginPage() {
  const router = useRouter();
  const setAuth = useAuthStore((s) => s.setAuth);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await lmsApi.login({ email, password });
      if (res.success && res.data) {
        if (res.data.user.role === 'admin' || res.data.user.role === 'super_admin') {
          setAuth({ ...res.data.user, role: 'admin' }, res.data.accessToken);
          router.push('/admin/dashboard');
        } else {
          setError('This account does not have administrator privileges.');
        }
      } else {
        setError(res.error || 'Invalid admin credentials.');
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred during admin login.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="admin-typography grid min-h-screen place-items-center bg-[#eef0f8] px-4 py-10">
      <AuthPanel admin>
        {error && (
          <div role="alert" className="mb-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleAdminLogin} className="space-y-5">
          <div>
            <label htmlFor="login-email" className="mb-2 block text-slate-700">
              Admin Email
            </label>
            <input
              type="email" id="login-email" autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@ng-lms.in"
              className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all text-sm font-medium"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="mb-2 block text-slate-700">
              Secure Password
            </label>
            <input
              type="password"
              required
              id="login-password" autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all text-sm font-medium"
            />
          </div>

          <button
            data-ui-button="primary"
            type="submit"
            disabled={loading}
            className="w-full py-3.5 px-4 rounded-xl font-bold text-white bg-indigo-700 hover:bg-indigo-800 focus:ring-4 focus:ring-indigo-500/20 transition-all duration-200 disabled:opacity-50 shadow-sm text-sm cursor-pointer"
          >
            {loading ? 'Authenticating Admin...' : 'Sign In to Admin Dashboard'}
          </button>
        </form>

        <div className="mt-8 pt-6 border-t border-slate-100 text-center text-sm text-slate-600">
          Student? <Link href="/auth/login" className="font-bold text-indigo-700 hover:text-indigo-900">Go to Student Login</Link>
        </div>
      </AuthPanel>
    </main>
  );
}
