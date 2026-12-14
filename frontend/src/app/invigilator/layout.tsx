'use client';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/stores/authStore';
import { lmsApi } from '@/services/api';
import {
  Container,
  Avatar,
  DropdownMenu,
  Badge,
} from '@/components/ui/design-system';

const invigilatorNavItems = [
  { key: 'dashboard', label: 'Live Dashboard', href: '/invigilator/dashboard', icon: 'dashboard' },
  { key: 'attendance', label: 'Attendance', href: '/invigilator/attendance', icon: 'attendance' },
  { key: 'violations', label: 'Violations', href: '/invigilator/violations', icon: 'violations' },
];

// Inline SVG icons for invigilator navigation
const navIcons = {
  dashboard: (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V5l12 14V5M5 19h14M3 19h18" />
    </svg>
  ),
  attendance: (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 11v4a2 2 0 002 2h10a2 2 0 002-2v-4M5 11l4 4 4-4" />
    </svg>
  ),
  violations: (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M12 6a6 6 0 110 12 6 6 0 0112-6 6 6 0 01-12 12z" />
    </svg>
  ),
};

export default function InvigilatorLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, isLoading, isAuthenticated, initAuth, logout, clearAuth } = useAuthStore();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);

  // Initialize auth synchronously on first render
  useEffect(() => {
    initAuth();
  }, [initAuth]);

  useEffect(() => {
    // Wait for initAuth to complete (isLoading becomes false)
    if (isLoading) return;

    const checkAuth = async () => {
      if (!token || !isAuthenticated) {
        router.push('/auth/login');
        return;
      }
      try {
        const res = await lmsApi.getProfile();
        if (!res.success || (res.data?.role !== 'invigilator' && res.data?.role !== 'admin')) {
          clearAuth();
          router.push('/auth/login');
        }
      } catch {
        clearAuth();
        router.push('/auth/login');
      } finally {
        setAuthChecked(true);
      }
    };
    checkAuth();
  }, [token, isLoading, isAuthenticated, router, clearAuth]);

  if (isLoading || !authChecked) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-blue-600"></div>
      </div>
    );
  }

  const handleLogout = () => {
    logout();
    router.push('/auth/login');
  };

  const currentNav = invigilatorNavItems.find(item => pathname.startsWith(item.href)) || invigilatorNavItems[0];

  return (
    <div className="min-h-screen bg-white flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-56 bg-white border-r border-neutral-200 transform transition-transform duration-300 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Invigilator navigation">
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className="p-4 border-b border-neutral-200">
            <Link href="/invigilator/dashboard" className="flex items-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2-2 4 4-4 4-2-2m6-6v8" />
              </svg>
              <span className="font-bold text-lg text-black">Invigilator</span>
            </Link>
            <p className="text-xs text-black/50 mt-1">Center Staff Panel</p>
          </div>

          {/* Navigation */}
          <nav className="flex-1 p-2 space-y-1 overflow-y-auto" role="navigation" aria-label="Invigilator sidebar">
            {invigilatorNavItems.map((item) => {
              const isActive = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-green-50 text-green-700 shadow-sm'
                      : 'text-black/70 hover:bg-neutral-100 hover:text-black'
                  }`}
                  aria-current={isActive ? 'page' : undefined}
                >
                  {navIcons[item.key as keyof typeof navIcons]}
                  <span>{item.label}</span>
                  {isActive && <span className="ml-auto w-1 h-1 rounded-full bg-green-500" />}
                </Link>
              );
            })}
          </nav>

          {/* User Menu */}
          <div className="p-3 border-t border-neutral-200">
            <DropdownMenu
              trigger={
                <div className="flex items-center gap-2 p-2 rounded-lg hover:bg-neutral-100 cursor-pointer">
                  <Avatar name={user?.fullName || 'Invigilator'} size="sm" />
                  <div className="flex-1 min-w-0 text-left">
                    <p className="text-xs font-semibold text-black truncate">{user?.fullName || 'Invigilator'}</p>
                    <p className="text-xs text-black/50 truncate">{user?.email}</p>
                  </div>
                  <svg className="h-4 w-4 text-black/50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              }
              items={[
                { label: 'Profile', icon: <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.128 17.804A10 10 0 1115.872 6.196M4.128 17.804A10 10 0 1015.872 6.196" /></svg>, onClick: () => router.push('/invigilator/profile') },
                { divider: true },
                { label: 'Sign Out', icon: <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>, danger: true, onClick: handleLogout },
              ]}
              align="right"
            />
          </div>
        </div>
      </aside>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Main Content */}
      <main className="flex-1 lg:ml-56 min-h-screen">
        {/* Top Bar */}
        <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-neutral-200 shadow-sm">
          <Container>
            <div className="h-14 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setSidebarOpen(true)}
                  className="lg:hidden p-2 rounded-lg hover:bg-neutral-100"
                  aria-label="Open menu"
                >
                  <svg className="h-5 w-5 text-black" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                </button>
                <h1 className="text-lg font-bold text-black hidden sm:block">
                  {currentNav.label}
                </h1>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="success" size="sm" dot className="hidden sm:inline-flex">
                  Live Monitoring
                </Badge>
              </div>
            </div>
          </Container>
        </header>

        {/* Page Content */}
        <Container className="py-4">
          {children}
        </Container>
      </main>
    </div>
  );
}