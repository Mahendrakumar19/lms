'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useSystemStore } from '@/stores/systemStore';

/**
 * Gates the student portal on admin-controlled settings:
 *  - maintenance.mode ON → full-screen maintenance banner, portal blocked
 *  - Loads public flags once so pages can check exam.enabled / registration.enabled
 * Auth pages stay reachable so admins/students can always sign in.
 */
export default function SystemGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { loadFlags, flags, loaded } = useSystemStore();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    loadFlags().finally(() => setChecked(true));
  }, [loadFlags]);

  // Auth routes are never blocked by maintenance mode
  const isAuthRoute = pathname?.startsWith('/auth');

  if (loaded && checked && !isAuthRoute && flags['maintenance.mode'] === true) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="max-w-md w-full text-center p-8 rounded-2xl border border-black/20 bg-white shadow-sm">
          <div className="w-14 h-14 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto mb-4 text-2xl">
            🛠
          </div>
          <h1 className="text-xl font-bold text-black mb-2">Scheduled Maintenance</h1>
          <p className="text-sm text-black/60 mb-1">
            The portal is temporarily unavailable while we perform maintenance.
          </p>
          <p className="text-xs text-black/50">
            Please try again shortly. For assistance:{' '}
            <span className="text-blue-600 font-semibold">{flags['support.contact_email'] || 'support@twelveedu.com'}</span>
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
