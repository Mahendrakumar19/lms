'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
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
        setAuth(res.data.user, res.data.accessToken);
        if (res.data.user.role === 'admin') {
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
    <div className="min-h-screen flex flex-col justify-center bg-slate-900 px-4 py-12 text-white">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center mb-8">
        <div className="inline-flex h-12 w-12 rounded-xl bg-gradient-to-tr from-amber-500 to-rose-600 items-center justify-center text-white font-black text-xl shadow-lg mb-4">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
        </div>
        <h2 className="text-2xl font-extrabold tracking-tight">Admin & Proctor Control Center</h2>
        <p className="mt-1 text-sm text-slate-400">Restricted access for authorized examination administrators only</p>
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-slate-800 py-8 px-8 shadow-xl border border-slate-700 rounded-2xl">
          {error && (
            <div className="mb-6 p-4 rounded-xl bg-rose-950 border border-rose-800 text-rose-200 text-sm font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleAdminLogin} className="space-y-5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
                Admin Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@ng-lms.in"
                className="w-full px-4 py-3 rounded-xl bg-slate-900 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500 transition-all text-sm font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
                Secure Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-3 rounded-xl bg-slate-900 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500 transition-all text-sm font-medium"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-4 rounded-xl font-bold text-slate-900 bg-amber-400 hover:bg-amber-300 focus:ring-4 focus:ring-amber-400/20 transition-all duration-200 disabled:opacity-50 shadow-sm text-sm cursor-pointer"
            >
              {loading ? 'Authenticating Admin...' : 'Sign In to Admin Dashboard'}
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-slate-700 text-center text-xs text-slate-400">
            Student? <Link href="/auth/login" className="font-bold text-amber-400 hover:text-amber-300">Go to Student Login</Link>
          </div>
        </div>
      </div>
    </div>
  );
}