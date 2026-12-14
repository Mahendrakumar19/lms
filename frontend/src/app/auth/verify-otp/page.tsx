'use client';

import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { lmsApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';

function VerifyOtpInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const emailParam = searchParams.get('email') || '';

  const [identifier, setIdentifier] = useState(emailParam);
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const setUser = useAuthStore((s) => s.setUser);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);

    try {
      const res = await lmsApi.verifyOtp({
        identifier,
        type: 'email',
        otp,
        purpose: 'verify'
      });

      if (res.success) {
        if (res.data?.user) {
          setUser(res.data.user);
        }
        setMessage('Email verified successfully! Redirecting...');
        setTimeout(() => {
          router.push('/student/dashboard');
        }, 1500);
      } else {
        setError(res.error || 'Verification failed. Please check the code.');
      }
    } catch (err: any) {
      setError(err.message || 'Error occurred while verifying OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setError(null);
    setMessage(null);
    setResending(true);
    try {
      const res = await lmsApi.sendOtp({
        identifier,
        type: 'email',
        purpose: 'verify'
      });
      if (res.success) {
        setMessage('A fresh verification code has been dispatched to your email.');
      } else {
        setError(res.error || 'Failed to resend code.');
      }
    } catch (err: any) {
      setError(err.message || 'Error resending OTP.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <SiteHeader />
      <main className="flex-1 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-white border border-slate-200 p-8 rounded-2xl shadow-sm">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold text-black">Enter OTP Code</h1>
          <p className="text-black/60 mt-2 text-sm">
            We sent a 6-digit confirmation code to{' '}
            <span className="font-semibold text-black">{identifier || 'your email'}</span>
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
            {error}
          </div>
        )}

        {message && (
          <div className="mb-4 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">
            {message}
          </div>
        )}

        <form onSubmit={handleVerify} className="space-y-4">
          {!emailParam && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-black/50 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-white border border-black/30 text-black text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-black/50 mb-1.5">
              6-Digit Code
            </label>
            <input
              type="text"
              required
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
              placeholder="123456"
              className="w-full text-center tracking-[0.4em] font-mono text-2xl px-4 py-3 rounded-xl bg-white border border-black/30 text-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading || otp.length !== 6}
            className="w-full py-3 px-4 rounded-xl font-semibold text-white bg-blue-600 hover:bg-blue-500 transition-all disabled:opacity-50 text-sm mt-2"
          >
            {loading ? 'Verifying...' : 'Verify OTP'}
          </button>
        </form>

        <div className="mt-6 text-center text-sm text-black/60">
          Didn't get the code?{' '}
          <button
            onClick={handleResend}
            disabled={resending}
            className="font-semibold text-blue-600 hover:text-blue-500 transition-colors disabled:opacity-50"
          >
            {resending ? 'Sending...' : 'Resend'}
          </button>
        </div>
      </div>
      </main>
      <SiteFooter />
    </div>
  );
}

export default function VerifyOtpPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white flex items-center justify-center text-black/60">Loading...</div>}>
      <VerifyOtpInner />
    </Suspense>
  );
}
