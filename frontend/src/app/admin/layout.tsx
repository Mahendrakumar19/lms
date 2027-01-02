'use client';

import './typography.css';
import './components.css';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  BookOpen,
  ShieldCheck,
  Building2,
  Settings,
  ToggleLeft,
  AlertTriangle,
  ClipboardList,
  Globe,
  Video,
  Plug,
  Code2,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  ExternalLink,
  Search,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { lmsApi, organizationsApi } from '@/services/api';
import {
  Avatar,
  Modal,
} from '@/components/ui/design-system';
import { ThemeToggle } from '@/components/ThemeProvider';

interface NavItem {
  key: string;
  label: string;
  href: string;
  icon: React.ReactNode;
  platformOnly?: boolean;
  alternatePaths?: string[];
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const navGroups: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { key: 'dashboard', label: 'Dashboard', href: '/admin/dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    ],
  },
  {
    label: 'Users & Access',
    items: [
      { key: 'users', label: 'Users', href: '/admin/users', icon: <Users className="w-4 h-4" /> },
      { key: 'plans', label: 'Plans & Access', href: '/admin/plans', platformOnly: true, icon: <ShieldCheck className="w-4 h-4" /> },
      { key: 'enrollments', label: 'Enrollments', href: '/admin/enrollments', icon: <GraduationCap className="w-4 h-4" /> },
    ],
  },
  {
    label: 'Learning Content',
    items: [
      { key: 'courses', label: 'Courses', href: '/admin/courses', alternatePaths: ['/admin/sections', '/admin/lessons'], icon: <BookOpen className="w-4 h-4" /> },
      { key: 'live-classes', label: 'Live Classes', href: '/admin/live-classes', icon: <Video className="w-4 h-4" /> },
    ],
  },
  {
    label: 'Exam Operations',
    items: [
      { key: 'exams', label: 'Exams', href: '/admin/exams', icon: <ShieldCheck className="w-4 h-4" /> },
      { key: 'exam-security', label: 'Exam Security', href: '/admin/exam-security', icon: <ShieldCheck className="w-4 h-4" /> },
      { key: 'coding-admin', label: 'Code Arena', href: '/admin/coding', icon: <Code2 className="w-4 h-4" /> },
    ],
  },
  {
    label: 'Administration',
    items: [
      { key: 'organizations', label: 'Organizations', href: '/admin/organizations', icon: <Building2 className="w-4 h-4" /> },
      { key: 'integrations', label: 'Integrations & API', href: '/admin/integrations', icon: <Plug className="w-4 h-4" /> },
      { key: 'audit', label: 'Audit Trail', href: '/admin/audit', icon: <ClipboardList className="w-4 h-4" /> },
    ],
  },
  {
    label: 'Platform',
    items: [
      { key: 'website', label: 'Website CMS', href: '/admin/website', platformOnly: true, icon: <Globe className="w-4 h-4" /> },
      { key: 'toggles', label: 'System Toggles', href: '/admin/toggles', platformOnly: true, icon: <ToggleLeft className="w-4 h-4" /> },
      { key: 'settings', label: 'Settings', href: '/admin/settings', platformOnly: true, icon: <Settings className="w-4 h-4" /> },
      { key: 'errors', label: 'Error Logs', href: '/admin/errors', platformOnly: true, icon: <AlertTriangle className="w-4 h-4" /> },
    ],
  },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const reduceMotion = useReducedMotion();
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, isLoading, isAuthenticated, initAuth, setUser, logout, clearAuth } = useAuthStore();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpSearch, setJumpSearch] = useState('');
  const isLoginPage = pathname === '/admin';
  const [orgBrand, setOrgBrand] = useState<{ name: string; slug: string; logoUrl?: string | null; primaryColor?: string; themePreset?: 'midnight' | 'aurora' | 'sunset' }>({
    name: 'NG-LMS',
    slug: 'default-org',
    primaryColor: '#2563EB',
    themePreset: 'midnight',
  });

  const THEME_STYLES: Record<'midnight' | 'aurora' | 'sunset', { sidebarBg: string; sidebarBorder: string; pageBg: string }> = {
    midnight: { sidebarBg: '#131835', sidebarBorder: '#1e1b4b', pageBg: '#f8fafc' },
    aurora:   { sidebarBg: '#062c28', sidebarBorder: '#0f4c45', pageBg: '#f0fdf9' },
    sunset:   { sidebarBg: '#271713', sidebarBorder: '#432018', pageBg: '#fff7ed' },
  };
  const activeTheme = THEME_STYLES[orgBrand.themePreset || 'midnight'] || THEME_STYLES.midnight;

  useEffect(() => {
    const applyColor = (hex?: string) => {
      if (hex && /^#[0-9a-fA-F]{6}$/.test(hex)) {
        document.documentElement.style.setProperty('--brand-primary', hex);
      }
    };
    const handler = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail) {
        setOrgBrand((prev) => ({ ...prev, ...detail }));
        applyColor(detail.primaryColor);
      }
    };
    window.addEventListener('org-branding-updated', handler);
    return () => window.removeEventListener('org-branding-updated', handler);
  }, []);

  useEffect(() => {
    if (!authChecked || !token || isLoginPage) return;
    void organizationsApi.getMyOrg().then((res) => {
      if (res?.data) {
        setOrgBrand({
          name: res.data.name || 'NG-LMS',
          slug: res.data.slug || 'default-org',
          logoUrl: res.data.logoUrl || null,
          primaryColor: res.data.primaryColor || '#2563EB',
          themePreset: res.data.themePreset || 'midnight',
        });
        if (res.data.primaryColor) {
          document.documentElement.style.setProperty('--brand-primary', res.data.primaryColor);
        }
      }
    }).catch(() => {});
  }, [authChecked, token, isLoginPage]);

  useEffect(() => {
    initAuth();
    setMounted(true);
  }, [initAuth]);

  useEffect(() => {
    if (!mounted || isLoginPage) return;
    if (isLoading) return;

    const checkAuth = async () => {
      if (!token || !isAuthenticated) {
        router.push('/admin');
        return;
      }
      try {
        const res = await lmsApi.getProfile();
        if (!res.success || res.data?.role !== 'admin') {
          clearAuth();
          router.push('/admin');
        } else setUser(res.data);
      } catch {
        clearAuth();
        router.push('/admin');
      } finally {
        setAuthChecked(true);
      }
    };
    checkAuth();
  }, [mounted, token, isLoading, isAuthenticated, router, clearAuth, setUser, isLoginPage]);

  // Close mobile sidebar on route change
  useEffect(() => {
    setSidebarOpen(false);
    setJumpOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (isLoginPage || !authChecked) return;
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setJumpSearch('');
        setJumpOpen(open => !open);
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [authChecked, isLoginPage]);

  if (isLoginPage) {
    return <>{children}</>;
  }

  if (!mounted || isLoading || !authChecked) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-amber-400" />
      </div>
    );
  }

  const handleLogout = () => {
    logout();
    router.push('/admin');
  };

  const visibleGroups = navGroups.map(group => ({
    ...group, items: group.items.filter(item => !item.platformOnly || user?.isSuperAdmin),
  })).filter(group => group.items.length > 0);
  const allNavItems = visibleGroups.flatMap(group => group.items);
  const currentNav = allNavItems.find(item => [item.href, ...(item.alternatePaths ?? [])]
    .some(path => pathname === path || pathname.startsWith(`${path}/`)));
  const jumpResults = allNavItems.filter(item => item.label.toLowerCase().includes(jumpSearch.trim().toLowerCase()));

  return (
    <div className="admin-typography min-h-screen flex" style={{ backgroundColor: activeTheme.pageBg }}>
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        } text-white border-r transform motion-safe:transition-[width,transform,translate] motion-safe:duration-200 ease-in-out flex flex-col ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } lg:translate-x-0`}
        style={{ backgroundColor: activeTheme.sidebarBg, borderColor: activeTheme.sidebarBorder }}
        aria-label="Admin navigation"
      >
        {/* Brand Header */}
        <div className="h-16 px-4 border-b border-slate-800 flex items-center justify-between flex-shrink-0">
          <Link href="/admin/dashboard" className="flex items-center gap-2.5 min-w-0">
            {orgBrand.logoUrl ? (
              <img
                src={orgBrand.logoUrl}
                alt={orgBrand.name}
                className="h-9 w-9 rounded-xl object-cover flex-shrink-0 bg-white/10"
              />
            ) : (
              <div
                className="h-9 w-9 rounded-xl flex items-center justify-center text-white font-black text-sm flex-shrink-0 shadow-sm"
                style={{ backgroundColor: orgBrand.primaryColor || '#2563EB' }}
              >
                {(orgBrand.name || 'NG').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
              </div>
            )}
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span className="font-bold text-sm text-white block leading-tight truncate">{orgBrand.name || 'NG-LMS'}</span>
                <span
                  className="admin-caption uppercase tracking-wide font-semibold block truncate"
                  style={{ color: orgBrand.primaryColor || '#FBBF24' }}
                >
                  {orgBrand.slug === 'default-org' ? 'Admin Console' : `/${orgBrand.slug}`}
                </span>
              </div>
            )}
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto" role="navigation" aria-label="Admin sidebar">
          <LayoutGroup id="admin-navigation">
          {visibleGroups.map((group) => (
            <div key={group.label}>
              {!sidebarCollapsed && (
                <p className="admin-caption px-2.5 mb-1.5 font-semibold uppercase tracking-wide text-slate-400">
                  {group.label}
                </p>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = currentNav?.key === item.key;
                  return (
                    <Link
                      key={item.key}
                      href={item.href}
                      className={`relative isolate flex items-center ${
                        sidebarCollapsed ? 'justify-center px-2' : 'gap-2.5 px-2.5'
                      } py-2 rounded-lg text-sm font-medium transition-colors ${
                        isActive
                          ? 'text-indigo-100'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                      aria-current={isActive ? 'page' : undefined}
                      title={item.label}
                    >
                      {isActive && <motion.span aria-hidden layoutId={reduceMotion ? undefined : 'active-page'}
                        className="absolute inset-0 -z-10 rounded-lg border"
                        style={{
                          backgroundColor: `${orgBrand.primaryColor || '#2563EB'}33`,
                          borderColor: `${orgBrand.primaryColor || '#2563EB'}88`,
                        }}
                        transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
                      <span className="flex-shrink-0">{item.icon}</span>
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
          </LayoutGroup>
        </nav>

        {/* User Footer */}
        <div className="p-3 border-t border-slate-800 flex-shrink-0 relative">
          <button
            type="button"
            onClick={() => setUserMenuOpen((prev) => !prev)}
            className={`flex items-center ${
              sidebarCollapsed ? 'justify-center' : 'gap-2.5'
            } p-2 rounded-lg hover:bg-slate-800 cursor-pointer transition-colors w-full`}
          >
            <Avatar name={user?.fullName || 'Admin'} size="sm" />
            {!sidebarCollapsed && (
              <div className="flex-1 min-w-0 text-left">
                <p className="text-xs font-semibold text-white truncate">{user?.fullName || 'Administrator'}</p>
                <p className="admin-caption text-slate-400 truncate">{user?.email}</p>
              </div>
            )}
          </button>
          {userMenuOpen && (
            <div className="absolute bottom-full left-3 right-3 mb-1.5 bg-slate-800 border border-slate-700 rounded-xl shadow-xl py-1.5 z-50">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-red-400 hover:bg-slate-700/70 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main
        className={`flex-1 min-w-0 min-h-screen motion-safe:transition-[margin] motion-safe:duration-200 ${
          sidebarCollapsed ? 'lg:ml-[72px]' : 'lg:ml-64'
        }`}
      >
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-slate-100 text-slate-700"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
              <span className="font-medium text-slate-400 hidden sm:inline">Admin</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate">{currentNav?.label ?? 'Administration'}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/"
              target="_blank"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors"
            >
              View Website
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
            <button type="button" onClick={() => { setJumpSearch(''); setJumpOpen(true); }}
              aria-label="Find an admin page" aria-keyshortcuts="Control+k Meta+k"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 motion-safe:transition-colors">
              <Search className="size-4" /><span className="hidden sm:inline">Find a page</span>
            </button>
          </div>
        </header>

        {/* Page Content */}
        <div className="admin-content">{children}</div>
      </main>
      <Modal open={jumpOpen} onClose={() => setJumpOpen(false)} title="Find an admin page">
        <input data-dialog-initial-focus aria-label="Search admin pages" value={jumpSearch} onChange={event => setJumpSearch(event.target.value)}
          placeholder="Search pages" className="mb-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-blue-600" />
        <ul className="max-h-72 space-y-1 overflow-auto" aria-label="Matching pages">
          {jumpResults.map(item => (
            <li key={item.key}><Link href={item.href} onClick={() => setJumpOpen(false)}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600">
              {item.icon}{item.label}
            </Link></li>
          ))}
        </ul>
        {jumpResults.length === 0 && <p className="text-sm text-slate-600">No matching pages.</p>}
      </Modal>
    </div>
  );
}
