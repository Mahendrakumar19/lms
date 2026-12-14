'use client';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  BookOpen,
  Layers,
  PlayCircle,
  ShieldCheck,
  Building2,
  UserCheck,
  Settings,
  ToggleLeft,
  AlertTriangle,
  ClipboardList,
  Globe,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  ExternalLink,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { lmsApi } from '@/services/api';
import {
  Badge,
  Avatar,
  DropdownMenu,
} from '@/components/ui/design-system';

interface NavItem {
  key: string;
  label: string;
  href: string;
  icon: React.ReactNode;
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
      { key: 'plans', label: 'Plans & Access', href: '/admin/plans', icon: <ShieldCheck className="w-4 h-4" /> },
      { key: 'enrollments', label: 'Enrollments', href: '/admin/enrollments', icon: <GraduationCap className="w-4 h-4" /> },
    ],
  },
  {
    label: 'CMS Content',
    items: [
      { key: 'courses', label: 'Courses', href: '/admin/courses', icon: <BookOpen className="w-4 h-4" /> },
      { key: 'website', label: 'Website CMS', href: '/admin/website', icon: <Globe className="w-4 h-4" /> },
    ],
  },
  {
    label: 'Exams & Security',
    items: [
      { key: 'exams', label: 'Exams', href: '/admin/exams', icon: <ShieldCheck className="w-4 h-4" /> },
      { key: 'exam-security', label: 'Exam Security', href: '/admin/exam-security', icon: <ShieldCheck className="w-4 h-4" /> },
      { key: 'test-centers', label: 'Test Centers', href: '/admin/test-centers', icon: <Building2 className="w-4 h-4" /> },
      { key: 'invigilators', label: 'Invigilators', href: '/admin/invigilators', icon: <UserCheck className="w-4 h-4" /> },
    ],
  },
  {
    label: 'System',
    items: [
      { key: 'settings', label: 'Settings', href: '/admin/settings', icon: <Settings className="w-4 h-4" /> },
      { key: 'toggles', label: 'Feature Toggles', href: '/admin/toggles', icon: <ToggleLeft className="w-4 h-4" /> },
      { key: 'errors', label: 'Error Logs', href: '/admin/errors', icon: <AlertTriangle className="w-4 h-4" /> },
      { key: 'audit', label: 'Audit Trail', href: '/admin/audit', icon: <ClipboardList className="w-4 h-4" /> },
    ],
  },
];

const allNavItems = navGroups.flatMap((g) => g.items);

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, isLoading, isAuthenticated, initAuth, logout, clearAuth } = useAuthStore();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [mounted, setMounted] = useState(false);

  const isLoginPage = pathname === '/admin';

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
        }
      } catch {
        clearAuth();
        router.push('/admin');
      } finally {
        setAuthChecked(true);
      }
    };
    checkAuth();
  }, [mounted, token, isLoading, isAuthenticated, router, clearAuth, isLoginPage]);

  // Close mobile sidebar on route change
  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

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

  const currentNav = allNavItems.find((item) => pathname.startsWith(item.href)) || allNavItems[0];

  return (
    <div className="min-h-screen bg-slate-50 flex">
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
        } bg-slate-900 text-white border-r border-slate-800 transform transition-all duration-200 ease-in-out flex flex-col ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } lg:translate-x-0`}
        aria-label="Admin navigation"
      >
        {/* Brand Header */}
        <div className="h-16 px-4 border-b border-slate-800 flex items-center justify-between flex-shrink-0">
          <Link href="/admin/dashboard" className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-slate-950 font-black text-sm flex-shrink-0 shadow-sm">
              NG
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span className="font-bold text-sm text-white block leading-tight truncate">NG-LMS</span>
                <span className="text-[10px] text-amber-400 uppercase tracking-widest font-semibold block">Admin Console</span>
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
          {navGroups.map((group) => (
            <div key={group.label}>
              {!sidebarCollapsed && (
                <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                  {group.label}
                </p>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.key}
                      href={item.href}
                      className={`flex items-center ${
                        sidebarCollapsed ? 'justify-center px-2' : 'gap-2.5 px-2.5'
                      } py-2 rounded-lg text-xs font-medium transition-colors ${
                        isActive
                          ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                          : 'text-slate-300 hover:bg-slate-800/80 hover:text-white border border-transparent'
                      }`}
                      aria-current={isActive ? 'page' : undefined}
                      title={item.label}
                    >
                      <span className="flex-shrink-0">{item.icon}</span>
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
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
                <p className="text-[10px] text-slate-400 truncate">{user?.email}</p>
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
        className={`flex-1 min-w-0 min-h-screen transition-all duration-200 ${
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
              <span className="font-semibold text-slate-900 truncate">{currentNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/"
              target="_blank"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors"
            >
              View Website
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
            <Badge variant="success" size="sm" dot className="hidden sm:inline-flex">
              Live
            </Badge>
          </div>
        </header>

        {/* Page Content */}
        <div className="py-6">{children}</div>
      </main>
    </div>
  );
}
