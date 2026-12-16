'use client';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/stores/authStore';
import { lmsApi } from '@/services/api';

const studentNavItems = [
  { key: 'dashboard', label: 'Dashboard', href: '/student/dashboard', icon: 'dashboard' },
  { key: 'courses', label: 'My Courses', href: '/student/dashboard', icon: 'courses' },
  { key: 'exams', label: 'My Exams', href: '/student/exams', icon: 'exams' },
  { key: 'live', label: 'Live Classes', href: '/student/live-classes', icon: 'live' },
  { key: 'profile', label: 'Profile', href: '/student/profile', icon: 'profile' },
];

// Inline SVG icons for student navigation
const navIcons = {
  dashboard: (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2-2zm0 5h14M8 7h8M8 11h8M8 15h8" />
    </svg>
  ),
  courses: (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.283a2.25 2.25 0 012.25 2.25v10.217c0 .548-.358.974-.825 1.111-.403.125-.825.187-1.27.187-.403 0-.87-.062-1.27-.187-.467-.137-.825-.563-.825-1.111V8.535a2.25 2.25 0 012.25-2.25zM6 8.535V20.25a2 2 0 002 2h8a2 2 0 002-2V8.535M4 6.535V4a2 2 0 012-2h12a2 2 0 012 2v2.535" />
    </svg>
  ),
  exams: (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6M9 8h6M5 12h14a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2z" />
    </svg>
  ),
  live: (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
    </svg>
  ),
  profile: (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.128 17.804A10 10 0 1115.872 6.196M4.128 17.804A10 10 0 1015.872 6.196" />
    </svg>
  ),
};

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, isLoading, isAuthenticated, initAuth, logout, clearAuth } = useAuthStore();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Initialize auth synchronously on first render
  useEffect(() => {
    initAuth();
    setMounted(true);
  }, [initAuth]);

  useEffect(() => {
    // Wait for initAuth to complete (isLoading becomes false)
    if (!mounted) return;
    if (isLoading) return;

    const checkAuth = async () => {
      if (!token || !isAuthenticated) {
        router.push('/auth/login');
        return;
      }
      try {
        const res = await lmsApi.getProfile();
        if (!res.success || res.data?.role !== 'student') {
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
  }, [mounted, token, isLoading, isAuthenticated, router, clearAuth]);

  if (!mounted) {
    // Render skeleton for SSR
    return (
      <div className="min-h-screen bg-white flex">
        <aside className="fixed inset-y-0 left-0 z-50 w-56 bg-white border-r border-neutral-200 lg:translate-x-0" aria-label="Student navigation">
          <div className="flex flex-col h-full">
            <div className="p-4 border-b border-neutral-200">
              <div className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.283a2.25 2.25 0 012.25 2.25v10.217c0 .548-.358.974-.825 1.111-.403.125-.825.187-1.27.187-.403 0-.87-.062-1.27-.187-.467-.137-.825-.563-.825-1.111V8.535a2.25 2.25 0 012.25-2.25zM4 8.535V20.25a2 2 0 002 2h12a2 2 0 002-2V8.535M4 6.535V4a2 2 0 012-2h12a2 2 0 012 2v2.535" />
                </svg>
                <span className="font-bold text-lg text-black">Twelve Edu</span>
              </div>
              <p className="text-xs text-black/50 mt-1">Student Portal</p>
            </div>
          </div>
        </aside>
        <main className="flex-1 lg:ml-56 min-h-screen">
          <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-neutral-200 shadow-sm">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="h-14 flex items-center justify-between">
                <h1 className="text-lg font-bold text-black">Loading...</h1>
              </div>
            </div>
          </header>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            {children}
          </div>
        </main>
      </div>
    );
  }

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

  const currentNav = studentNavItems.find(item => pathname.startsWith(item.href)) || studentNavItems[0];

  return (
    <div className="min-h-screen bg-white flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-56 bg-white border-r border-neutral-200 transform transition-transform duration-300 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Student navigation">
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className="p-4 border-b border-neutral-200">
            <Link href="/student/dashboard" className="flex items-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.283a2.25 2.25 0 012.25 2.25v10.217c0 .548-.358.974-.825 1.111-.403.125-.825.187-1.27.187-.403 0-.87-.062-1.27-.187-.467-.137-.825-.563-.825-1.111V8.535a2.25 2.25 0 012.25-2.25zM4 8.535V20.25a2 2 0 002 2h12a2 2 0 002-2V8.535M4 6.535V4a2 2 0 012-2h12a2 2 0 012 2v2.535" />
              </svg>
              <span className="font-bold text-lg text-black">Twelve Edu</span>
            </Link>
            <p className="text-xs text-black/50 mt-1">Student Portal</p>
          </div>

          {/* Navigation */}
          <nav className="flex-1 p-2 space-y-1 overflow-y-auto" role="navigation" aria-label="Student sidebar">
            {studentNavItems.map((item) => {
              const isActive = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-primary-50 text-primary-700 shadow-sm'
                      : 'text-black/70 hover:bg-neutral-100 hover:text-black'
                  }`}
                  aria-current={isActive ? 'page' : undefined}
                >
                  {navIcons[item.key as keyof typeof navIcons]}
                  <span>{item.label}</span>
                  {isActive && <span className="ml-auto w-1 h-1 rounded-full bg-primary-500" />}
                </Link>
              );
            })}
          </nav>

          {/* User Menu */}
          <div className="p-3 border-t border-neutral-200">
            <div className="flex items-center gap-2 p-2 rounded-lg hover:bg-neutral-100 cursor-pointer">
              <div className="h-8 w-8 rounded-full bg-primary-100 flex items-center justify-center text-primary-600 font-bold text-sm">
                {user?.fullName?.charAt(0).toUpperCase() || 'S'}
              </div>
              <div className="flex-1 min-w-0 text-left">
                <p className="text-xs font-semibold text-black truncate">{user?.fullName || 'Student'}</p>
                <p className="text-xs text-black/50 truncate">{user?.email}</p>
              </div>
              <button
                onClick={handleLogout}
                className="p-1.5 rounded-lg hover:bg-neutral-100 text-black/50 hover:text-rose-600 transition-colors"
                title="Sign Out"
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
              </button>
            </div>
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
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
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
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Online
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          {children}
        </div>
      </main>
    </div>
  );
}