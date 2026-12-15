'use client';

import Link from 'next/link';
import { useAuthStore } from '@/stores/authStore';
import { useEffect } from 'react';
import CardNav from '@/components/CardNav';

export type AudienceKey = 'individuals' | 'professionals' | 'universities' | 'businesses';

interface SiteHeaderProps {
  activeAudience?: AudienceKey;
  onAudienceChange?: (audience: AudienceKey) => void;
  dark?: boolean;
}

export default function SiteHeader({ dark = false }: SiteHeaderProps) {
  const { user, isAuthenticated, initAuth } = useAuthStore();

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  const role = (user?.role || '').toUpperCase();
  const dashboardHref =
    role === 'ADMIN'
      ? '/admin/dashboard'
      : role === 'INVIGILATOR'
      ? '/invigilator/dashboard'
      : role === 'INSTRUCTOR' || role === 'FACULTY'
      ? '/faculty/dashboard'
      : '/student/dashboard';

  return (
    <>
      <div className="fixed top-4 left-0 right-0 z-50 px-4 pointer-events-none">
        <div className="pointer-events-auto">
          <CardNav
            logo={<span className="font-heading font-extrabold tracking-tight text-white text-base">NG-LMS</span>}
            logoAlt="NG-LMS"
            logoHref="/"
            linkComponent={Link as any}
            cta={
              isAuthenticated
                ? { label: 'Dashboard', href: dashboardHref }
                : { label: 'Join for Free', href: '/auth/register' }
            }
            theme="dark"
            surface="glass"
            cardEffect="rise"
            openOn="click"
          />
        </div>
      </div>
      {!dark && <div className="h-20" />}
    </>
  );
}
