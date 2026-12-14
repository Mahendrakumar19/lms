'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Users,
  BookOpen,
  GraduationCap,
  Activity,
  RefreshCw,
  ArrowRight,
  Database,
} from 'lucide-react';
import {
  Container,
  Card,
  Badge,
  Section,
  PageHeader,
  Alert,
  LoadingState,
  ErrorState,
  Button,
} from '@/components/ui/design-system';
import { adminApi } from '@/services/api';

interface HealthData {
  database: string;
  errors: {
    unresolved: number;
    unresolved_critical: number;
    unresolved_last_24h: number;
    total: number;
    total_occurrences: number;
  };
  activeExamSessions: number;
  activeUsers24h: number;
  flags: Record<string, any>;
  checkedAt: string;
}

interface CourseStats {
  totalCourses: number;
  activeCourses: number;
  totalUsers: number;
  activeUsers24h: number;
  enrollments: number;
}

export default function AdminDashboardPage() {
  const [health, setHealth] = useState<HealthData | null>(null);
  const [stats, setStats] = useState<CourseStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadData();
    const interval = setInterval(() => loadData(true), 30000);
    return () => clearInterval(interval);
  }, []);

  const loadData = async (silent = false) => {
    if (!silent) setRefreshing(true);
    setError(null);
    try {
      const [healthRes, statsRes] = await Promise.all([
        adminApi.getHealth(),
        adminApi.getCoursesStats().catch(() => null),
      ]);
      if (healthRes?.success) {
        setHealth(healthRes.data);
      } else {
        setError(healthRes?.error || 'Unable to load system health');
      }
      if (statsRes?.success) {
        setStats(statsRes.data);
      }
    } catch (e: any) {
      setError(e.message || 'Unable to load dashboard');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  if (loading) {
    return (
      <Container>
        <LoadingState message="Loading admin overview..." size="lg" />
      </Container>
    );
  }

  if (error || !health) {
    return (
      <Container>
        <ErrorState
          message={error || 'Unable to load system health'}
          action={
            <Button variant="primary" onClick={() => loadData()}>
              Retry
            </Button>
          }
        />
      </Container>
    );
  }

  const criticalFlags = [
    { key: 'exam.proctoring.enabled', label: 'AI Proctoring' },
    { key: 'exam.proctoring.force_camera', label: 'Force Camera' },
    { key: 'exam.security.session_binding.enabled', label: 'Session Binding' },
    { key: 'exam.security.block_vpn', label: 'VPN Blocking' },
    { key: 'exam.security.question_encryption.enabled', label: 'Question Encryption' },
    { key: 'exam.seb.enabled', label: 'Safe Exam Browser' },
    { key: 'exam.result.immediate', label: 'Immediate Results' },
    { key: 'maintenance.mode', label: 'Maintenance Mode' },
  ];

  return (
    <Container size="xl" className="space-y-8">
      <PageHeader
        title="Admin Dashboard"
        description="Live overview of users, courses, CMS content, and platform health"
        action={
          <Button variant="secondary" size="sm" onClick={() => loadData()} loading={refreshing}>
            <RefreshCw className="w-4 h-4 mr-1.5" />
            Refresh
          </Button>
        }
      />

      {/* Primary KPI Cards */}
      <Section>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Total Users</p>
                <p className="text-3xl font-bold text-slate-900 mt-1">{stats?.totalUsers ?? health.activeUsers24h}</p>
                <p className="text-xs text-slate-500 mt-1">{health.activeUsers24h} active (24h)</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Courses (CMS)</p>
                <p className="text-3xl font-bold text-slate-900 mt-1">{stats?.totalCourses ?? '—'}</p>
                <p className="text-xs text-emerald-600 mt-1">{stats?.activeCourses ?? 0} published</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <BookOpen className="w-5 h-5" />
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Enrollments</p>
                <p className="text-3xl font-bold text-slate-900 mt-1">{stats?.enrollments ?? '—'}</p>
                <p className="text-xs text-slate-500 mt-1">{health.activeExamSessions} live exam sessions</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <GraduationCap className="w-5 h-5" />
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">System Health</p>
                <div className="flex items-center gap-2 mt-2">
                  <span className={`w-2.5 h-2.5 rounded-full ${health.database === 'online' ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                  <p className="text-lg font-bold text-slate-900 capitalize">{health.database}</p>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {health.errors.unresolved} open errors ({health.errors.unresolved_critical} critical)
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                {health.database === 'online' ? <Activity className="w-5 h-5" /> : <Database className="w-5 h-5" />}
              </div>
            </div>
          </Card>
        </div>
      </Section>

      {/* Unresolved Errors Alert */}
      {health.errors.unresolved > 0 && (
        <Alert variant="warning" title="Unresolved System Errors Detected">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-sm mt-1">
            <span>
              <strong>{health.errors.unresolved}</strong> unresolved ({health.errors.unresolved_critical} critical,{' '}
              {health.errors.unresolved_last_24h} in last 24h)
            </span>
            <Link href="/admin/errors" className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-500">
              Review Error Logs <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </Alert>
      )}

      {/* Feature Flag Snapshot */}
      <Section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-slate-900">Security & Feature Flags</h2>
          <Link href="/admin/toggles" className="text-xs font-semibold text-blue-600 hover:text-blue-500 inline-flex items-center gap-1">
            Manage All <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {criticalFlags.map((flag) => {
            const value = health.flags?.[flag.key];
            const isEnabled = value === true || value === 'true';
            return (
              <Card key={flag.key} className="p-3.5 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-800 truncate">{flag.label}</p>
                <Badge variant={isEnabled ? 'success' : 'danger'} size="xs" dot>
                  {isEnabled ? 'On' : 'Off'}
                </Badge>
              </Card>
            );
          })}
        </div>
      </Section>

      <div className="text-center text-xs text-slate-400 pt-4 border-t border-slate-200">
        Last checked: {new Date(health.checkedAt).toLocaleString()}
      </div>
    </Container>
  );
}
