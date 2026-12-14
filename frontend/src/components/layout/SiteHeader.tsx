'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Search,
  ChevronDown,
  Menu,
  X,
  GraduationCap,
  Briefcase,
  Shield,
  LayoutDashboard,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';

export type AudienceKey = 'individuals' | 'professionals' | 'universities' | 'businesses';

interface SiteHeaderProps {
  activeAudience?: AudienceKey;
  onAudienceChange?: (audience: AudienceKey) => void;
}

const audienceItems: { key: AudienceKey; label: string; href: string }[] = [
  { key: 'individuals', label: 'For Individuals', href: '/?audience=individuals' },
  { key: 'professionals', label: 'For Working Professionals', href: '/?audience=professionals' },
  { key: 'universities', label: 'For Universities', href: '/?audience=universities' },
  { key: 'businesses', label: 'For Businesses', href: '/?audience=businesses' },
];

const exploreCategories = [
  { label: 'Career & Skills', desc: 'Upskill for working pros', href: '/courses?type=course', icon: Briefcase },
  { label: 'Competitive Exams', desc: 'JEE, NEET, GATE, UPSC', href: '/courses?type=exam', icon: GraduationCap },
  { label: 'Test Series', desc: 'AI-proctored mock tests', href: '/courses?type=test_series', icon: Shield },
];

const navLinks = [
  { label: 'Courses', href: '/courses' },
  { label: 'Exams', href: '/exams' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'Blog', href: '/blog' },
  { label: 'About', href: '/about' },
];

export default function SiteHeader({ activeAudience = 'individuals', onAudienceChange }: SiteHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAuthenticated, initAuth } = useAuthStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [exploreOpen, setExploreOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  useEffect(() => {
    setMobileMenuOpen(false);
    setExploreOpen(false);
  }, [pathname]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q) {
      router.push(`/courses?q=${encodeURIComponent(q)}`);
    } else {
      router.push('/courses');
    }
    setMobileMenuOpen(false);
  };

  const dashboardHref = user?.role === 'admin' ? '/admin/dashboard' : '/student/dashboard';
  const showHeaderSearch = pathname !== '/courses' && pathname !== '/blog';

  return (
    <div className="sticky top-0 z-50 bg-white border-b border-slate-200 shadow-xs">
      {/* Coursera-style Audience Switcher Bar */}
      <div className="bg-slate-950 text-white hidden md:block">
        <div className="max-w-7xl mx-auto px-6 flex items-center justify-between h-10">
          <div className="flex items-center gap-1">
            {audienceItems.map((item) => {
              const isActive = activeAudience === item.key;
              if (onAudienceChange && pathname === '/') {
                return (
                  <button
                    key={item.key}
                    onClick={() => onAudienceChange(item.key)}
                    className={`px-3 h-10 text-xs font-medium transition-colors border-b-2 ${
                      isActive
                        ? 'text-white border-blue-400 font-semibold'
                        : 'text-slate-300 hover:text-white border-transparent'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              }
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className={`px-3 h-10 inline-flex items-center text-xs font-medium transition-colors border-b-2 ${
                    isActive
                      ? 'text-white border-blue-400 font-semibold'
                      : 'text-slate-300 hover:text-white border-transparent'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Header */}
      <header className="bg-white/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-4">
          {/* Logo */}
          <Link href="/" className="flex items-center gap-2.5 flex-shrink-0 no-underline">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white font-black text-sm shadow-sm">
              NG
            </div>
            <div className="hidden sm:block">
              <span className="font-heading font-extrabold text-lg text-slate-900 tracking-tight block leading-none">
                NG-LMS
              </span>
              <span className="text-[10px] font-semibold text-blue-600 uppercase tracking-wider block leading-tight">
                Learn • Certify • Grow
              </span>
            </div>
          </Link>

          {/* Explore Dropdown (Desktop) */}
          <div className="relative hidden lg:block">
            <button
              onClick={() => setExploreOpen((prev) => !prev)}
              onBlur={() => setTimeout(() => setExploreOpen(false), 180)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors"
              aria-expanded={exploreOpen}
            >
              Explore
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${exploreOpen ? 'rotate-180' : ''}`} />
            </button>
            {exploreOpen && (
              <div className="absolute left-0 mt-2 w-72 bg-white rounded-2xl border border-slate-200 shadow-xl p-2 z-50">
                {exploreCategories.map((cat) => {
                  const Icon = cat.icon;
                  return (
                    <Link
                      key={cat.label}
                      href={cat.href}
                      className="flex items-start gap-3 p-2.5 rounded-xl hover:bg-slate-50 transition-colors"
                    >
                      <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-900">{cat.label}</p>
                        <p className="text-[11px] text-slate-500">{cat.desc}</p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          {/* Search Bar (Desktop) */}
          {showHeaderSearch && (
            <form onSubmit={handleSearch} className="hidden md:flex flex-1 max-w-md">
              <div className="relative w-full">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="What do you want to learn?"
                  className="w-full pl-9 pr-4 py-2 rounded-full border border-slate-300 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-slate-50 focus:bg-white transition-colors"
                />
              </div>
            </form>
          )}

          {/* Desktop Nav Links */}
          <nav className="hidden xl:flex items-center gap-5 ml-auto">
            {navLinks.map((link) => {
              const isActive = pathname === link.href || (link.href !== '/' && pathname.startsWith(link.href));
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`text-xs font-medium transition-colors ${
                    isActive ? 'text-blue-600 font-semibold' : 'text-slate-600 hover:text-blue-600'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          {/* Auth Actions */}
          <div className="flex items-center gap-2.5 ml-auto xl:ml-2">
            {isAuthenticated && user ? (
              <Link
                href={dashboardHref}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-xs"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                Dashboard
              </Link>
            ) : (
              <>
                <Link
                  href="/auth/login"
                  className="hidden sm:inline-flex items-center px-4 py-2 rounded-full text-xs font-semibold text-blue-700 hover:bg-blue-50 transition-colors"
                >
                  Log In
                </Link>
                <Link
                  href="/auth/register"
                  className="inline-flex items-center px-4 py-2 rounded-full text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-xs"
                >
                  Join for Free
                </Link>
              </>
            )}

            {/* Mobile Menu Toggle */}
            <button
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="xl:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="xl:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-4 shadow-lg">
            {showHeaderSearch && (
              <form onSubmit={handleSearch} className="md:hidden">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="What do you want to learn?"
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </form>
            )}

            <div className="flex flex-wrap gap-1.5 md:hidden">
              {audienceItems.map((item) => (
                <Link
                  key={item.key}
                  href={item.href}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                    activeAudience === item.key
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </div>

            <nav className="grid grid-cols-2 gap-2">
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`px-3 py-2 rounded-lg text-sm font-medium ${
                    pathname === link.href
                      ? 'bg-blue-50 text-blue-700 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {link.label}
                </Link>
              ))}
              <Link
                href="/admin"
                className="px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Admin Portal
              </Link>
            </nav>

            {!isAuthenticated && (
              <div className="flex gap-2 pt-2 border-t border-slate-100 sm:hidden">
                <Link
                  href="/auth/login"
                  className="flex-1 text-center py-2.5 rounded-xl text-sm font-semibold border border-blue-600 text-blue-600"
                >
                  Log In
                </Link>
                <Link
                  href="/auth/register"
                  className="flex-1 text-center py-2.5 rounded-xl text-sm font-bold bg-blue-600 text-white"
                >
                  Join for Free
                </Link>
              </div>
            )}
          </div>
        )}
      </header>
    </div>
  );
}
