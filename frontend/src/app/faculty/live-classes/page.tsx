'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import LiveClassManager from '@/components/live-classes/LiveClassManager';
import { useAuthStore } from '@/stores/authStore';

export default function FacultyLiveClassesPage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading, initAuth } = useAuthStore();
  const allowed = isAuthenticated && (user?.role === 'faculty' || user?.role === 'admin');

  useEffect(() => { initAuth(); }, [initAuth]);
  useEffect(() => {
    if (!isLoading && !allowed) router.push('/auth/login');
  }, [isLoading, allowed, router]);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <SiteHeader />
      <main className="w-full flex-1 py-8">
        <div className="mx-auto mb-4 max-w-5xl px-4 sm:px-6 lg:px-8">
          <Link href="/faculty/dashboard" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900">
            <ArrowLeft className="h-4 w-4" aria-hidden /> Dashboard
          </Link>
        </div>
        {!isLoading && allowed && <LiveClassManager />}
      </main>
      <SiteFooter />
    </div>
  );
}
