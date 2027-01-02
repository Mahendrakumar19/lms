'use client';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  Award,
  BarChart3,
  BookOpen,
  Compass,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  User,
  Video,
  X,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { fetchWithAuth, lmsApi } from '@/services/api';
import { ThemeToggle } from '@/components/ThemeProvider';

type OrgBrand = {
  name: string;
  slug: string;
  logoUrl?: string | null;
  primaryColor: string;
  themePreset: 'midnight' | 'aurora' | 'sunset';
};

const THEME_STYLES: Record<'midnight' | 'aurora' | 'sunset', { sidebarBg: string; sidebarBorder: string; pageBg: string }> = {
  midnight: { sidebarBg: '#131835', sidebarBorder: '#1e1b4b', pageBg: '#f8fafc' },
  aurora:   { sidebarBg: '#062c28', sidebarBorder: '#0f4c45', pageBg: '#f0fdf9' },
  sunset:   { sidebarBg: '#271713', sidebarBorder: '#432018', pageBg: '#fff7ed' },
};

const navGroups = [
  {
    label: 'Learning',
    items: [
      { key: 'dashboard', label: 'Dashboard', href: '/student/dashboard', icon: LayoutDashboard },
      { key: 'courses', label: 'Browse Courses', href: '/courses', icon: Compass },
      { key: 'live', label: 'Live Classes', href: '/student/live-classes', icon: Video },
    ],
  },
  {
    label: 'Examinations',
    items: [
      { key: 'exams', label: 'My Exams', href: '/student/exams', icon: BookOpen },
      { key: 'results', label: 'Results & Scorecards', href: '/student/exam/results', icon: BarChart3 },
      { key: 'admit', label: 'Admit Card', href: '/student/admit-card', icon: FileText },
    ],
  },
  {
    label: 'Account',
    items: [
      { key: 'certificates', label: 'Certificates', href: '/student/certificates', icon: Award },
      { key: 'profile', label: 'Profile', href: '/student/profile', icon: User },
    ],
  },
];

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, isLoading, isAuthenticated, initAuth, setUser, logout, clearAuth } = useAuthStore();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [orgBrand, setOrgBrand] = useState<OrgBrand>({
    name: 'Twelve LMS',
    slug: 'default-org',
    primaryColor: '#2563EB',
    themePreset: 'midnight',
  });

  useEffect(() => {
    initAuth();
    setMounted(true);
  }, [initAuth]);

  useEffect(() => {
    if (!mounted || isLoading) return;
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
          return;
        }
        setUser(res.data);
        const orgRes = await fetchWithAuth('/auth/my-organization').catch(() => null);
        if (orgRes?.data) {
          setOrgBrand({
            name: orgRes.data.name || 'Twelve LMS',
            slug: orgRes.data.slug || 'default-org',
            logoUrl: orgRes.data.logoUrl || null,
            primaryColor: orgRes.data.primaryColor || '#2563EB',
            themePreset: orgRes.data.themePreset || 'midnight',
          });
        }
      } catch {
        clearAuth();
        router.push('/auth/login');
      } finally {
        setAuthChecked(true);
      }
    };
    void checkAuth();
  }, [mounted, token, isLoading, isAuthenticated, router, clearAuth, setUser]);

  const activeTheme = THEME_STYLES[orgBrand.themePreset] || THEME_STYLES.midnight;
  const accent = orgBrand.primaryColor || '#2563EB';
  const initials = orgBrand.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

  if (!mounted || isLoading || !authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-300 text-sm">
        Loading your learning portal…
      </div>
    );
  }

  return (
    <div className="min-h-screen flex" style={{ backgroundColor: activeTheme.pageBg }}>
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Branded Tenant Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 text-white border-r transform transition-transform duration-200 flex flex-col ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } lg:translate-x-0`}
        style={{ backgroundColor: activeTheme.sidebarBg, borderColor: activeTheme.sidebarBorder }}
        aria-label="Student navigation"
      >
        <div className="h-16 px-4 border-b border-white/10 flex items-center justify-between flex-shrink-0">
          <Link href="/student/dashboard" className="flex items-center gap-2.5 min-w-0">
            {orgBrand.logoUrl ? (
              <img src={orgBrand.logoUrl} alt={orgBrand.name} className="size-9 rounded-xl object-cover bg-white/10 flex-shrink-0" />
            ) : (
              <div className="size-9 rounded-xl flex items-center justify-center text-white font-black text-sm flex-shrink-0" style={{ backgroundColor: accent }}>
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <span className="font-bold text-sm text-white block leading-tight truncate">{orgBrand.name}</span>
              <span className="text-[10px] uppercase tracking-wider font-semibold block truncate" style={{ color: accent }}>
                {orgBrand.slug === 'default-org' ? 'Student Portal' : `/${orgBrand.slug}`}
              </span>
            </div>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:bg-white/10"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          {navGroups.map((group) => (
            <div key={group.label}>
              <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname === item.href || (item.href !== '/student/dashboard' && pathname.startsWith(`${item.href}/`));
                  return (
                    <Link
                      key={item.key}
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                      className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                        isActive ? 'text-white border' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                      style={isActive ? { backgroundColor: `${accent}33`, borderColor: `${accent}88` } : undefined}
                    >
                      <Icon className="w-4 h-4 flex-shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-white/10">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-white/5 p-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">{user?.fullName || 'Student'}</p>
              <p className="truncate text-[11px] text-slate-400">{user?.email || ''}</p>
            </div>
            <button
              type="button"
              onClick={() => { logout(); router.push('/auth/login'); }}
              className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 lg:ml-64 min-h-screen flex flex-col">
        <header className="sticky top-0 z-30 h-14 bg-white/90 backdrop-blur border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-semibold text-slate-700">{orgBrand.name} · Student Portal</span>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            {orgBrand.slug !== 'default-org' && (
              <Link href={`/org/${encodeURIComponent(orgBrand.slug)}`} className="text-xs font-semibold hover:underline" style={{ color: accent }}>
                View Portal →
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
