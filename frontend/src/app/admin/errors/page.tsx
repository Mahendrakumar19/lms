'use client';

import { useState, useEffect } from 'react';
import { lmsApi, adminApi } from '@/services/api';
import {
  Container,
  Card,
  Button,
  Badge,
  Input,
  Alert,
  Modal,
  Table,
  Section,
  PageHeader,
  LoadingState,
  EmptyState,
  Divider,
} from '@/components/ui/design-system';

interface ErrorLog {
  id: string;
  level: string;
  source: string;
  context: string | null;
  message: string;
  stack: string | null;
  metadata: any;
  user_id: string | null;
  occurrence_count: number;
  resolved: boolean;
  resolved_by: string | null;
  resolved_at: string | null;
  resolution_note: string | null;
  created_at: string;
  last_seen_at: string;
}

interface ErrorStats {
  unresolved: number;
  unresolved_critical: number;
  unresolved_last_24h: number;
  total: number;
  total_occurrences: number;
}

export default function AdminErrorsPage() {
  const [logs, setLogs] = useState<ErrorLog[]>([]);
  const [stats, setStats] = useState<ErrorStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState({
    level: '',
    resolved: '',
    source: '',
    search: '',
  });
  const [resolving, setResolving] = useState<string | null>(null);
  const [resolvingAll, setResolvingAll] = useState(false);
  const [selectedLog, setSelectedLog] = useState<ErrorLog | null>(null);
  const [resolveNote, setResolveNote] = useState('');

  useEffect(() => {
    loadLogs();
    loadStats();
  }, [filters]);

  const loadLogs = async () => {
    try {
      const response = await adminApi.getErrors({
        level: filters.level || undefined,
        resolved: filters.resolved === 'true' ? true : filters.resolved === 'false' ? false : undefined,
        source: filters.source || undefined,
        limit: 100,
      });
      if (response.success) {
        let filteredLogs = response.data.logs || [];
        if (filters.search) {
          const search = filters.search.toLowerCase();
          filteredLogs = filteredLogs.filter((log: ErrorLog) =>
            log.message.toLowerCase().includes(search) ||
            log.context?.toLowerCase().includes(search) ||
            log.source.toLowerCase().includes(search)
          );
        }
        setLogs(filteredLogs);
        if (response.data.stats) setStats(response.data.stats);
      } else {
        setError(response.error || 'Failed to load logs');
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      const response = await adminApi.getErrors();
      if (response.success && response.data?.stats) {
        setStats(response.data.stats);
      }
    } catch {}
  };

  const handleResolve = async (id: string) => {
    setResolving(id);
    try {
      const data = await adminApi.resolveError(id, resolveNote || undefined);
      if (data.success) {
        setLogs(prev => prev.map(l => l.id === id ? { ...l, resolved: true, resolved_at: new Date().toISOString() } : l));
        setSelectedLog(null);
        setResolveNote('');
        loadStats();
      } else {
        setError(data.error || 'Failed to resolve');
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setResolving(null);
    }
  };

  const handleResolveAll = async () => {
    setResolvingAll(true);
    try {
      const data = await adminApi.resolveAllErrors(filters.source || undefined);
      if (data.success) {
        loadLogs();
        loadStats();
      } else {
        setError(data.error || 'Failed to resolve all');
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setResolvingAll(false);
    }
  };

  const levelColors: Record<string, 'primary' | 'danger' | 'success' | 'info' | 'warning' | 'default'> = {
    debug: 'default',
    info: 'info',
    warn: 'warning',
    warning: 'warning',
    error: 'danger',
    fatal: 'danger',
  };

  const sourceColors: Record<string, 'primary' | 'danger' | 'success' | 'info' | 'warning' | 'default'> = {
    backend: 'primary',
    frontend: 'info',
    admin: 'warning',
    proctor: 'danger',
  };

  if (loading) {
    return <Container><LoadingState message="Loading error logs..." size="lg" /></Container>;
  }

  return (
    <Container size="xl">
      <PageHeader
        title="Error Logs"
        description="Monitor and resolve system errors reported from all components"
        action={
          stats && stats.unresolved > 0 && (
            <Button variant="danger" size="sm" onClick={handleResolveAll} disabled={resolvingAll}>
              {resolvingAll ? 'Resolving...' : `Resolve All (${stats.unresolved})`}
            </Button>
          )
        }
      />

      {/* Stats Bar */}
      {stats && (
        <Section className="mb-6">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <Card className="text-center py-3">
              <p className="text-2xl font-bold text-black">{stats.total}</p>
              <p className="text-xs text-black/60">Total Logs</p>
            </Card>
            <Card className="text-center py-3">
              <p className="text-2xl font-bold text-warning-600">{stats.unresolved}</p>
              <p className="text-xs text-black/60">Unresolved</p>
            </Card>
            <Card className="text-center py-3">
              <p className="text-2xl font-bold text-danger-600">{stats.unresolved_critical}</p>
              <p className="text-xs text-black/60">Critical</p>
            </Card>
            <Card className="text-center py-3">
              <p className="text-2xl font-bold text-primary-600">{stats.unresolved_last_24h}</p>
              <p className="text-xs text-black/60">Last 24h</p>
            </Card>
            <Card className="text-center py-3">
              <p className="text-2xl font-bold text-black/60">{stats.total_occurrences}</p>
              <p className="text-xs text-black/60">Total Occurrences</p>
            </Card>
          </div>
        </Section>
      )}

      {/* Filters */}
      <Card className="mb-6">
        <div className="flex flex-col sm:flex-row gap-4">
          <Input
            placeholder="Search messages, context, source..."
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            className="flex-1"
            leftIcon={<svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>}
          />
          <select
            value={filters.level}
            onChange={(e) => setFilters({ ...filters, level: e.target.value })}
            className="px-4 py-2.5 rounded-xl border border-neutral-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm w-full sm:w-40"
          >
            <option value="">All Levels</option>
            <option value="debug">Debug</option>
            <option value="info">Info</option>
            <option value="warn">Warning</option>
            <option value="error">Error</option>
            <option value="fatal">Fatal</option>
          </select>
          <select
            value={filters.resolved}
            onChange={(e) => setFilters({ ...filters, resolved: e.target.value })}
            className="px-4 py-2.5 rounded-xl border border-neutral-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm w-full sm:w-40"
          >
            <option value="">All Status</option>
            <option value="false">Unresolved</option>
            <option value="true">Resolved</option>
          </select>
          <select
            value={filters.source}
            onChange={(e) => setFilters({ ...filters, source: e.target.value })}
            className="px-4 py-2.5 rounded-xl border border-neutral-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm w-full sm:w-40"
          >
            <option value="">All Sources</option>
            <option value="backend">Backend</option>
            <option value="frontend">Frontend</option>
            <option value="admin">Admin</option>
            <option value="proctor">Proctor</option>
          </select>
        </div>
      </Card>

      {/* Error Table */}
      {logs.length === 0 ? (
        <EmptyState
          icon={<svg className="h-16 w-16 text-black/30" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>}
          title="No Errors Found"
          description={filters.search ? 'Try adjusting your search or filters' : 'No error logs match the current filters'}
        />
      ) : (
        <Table<ErrorLog>
          columns={[
            { key: 'created_at', header: 'Time', width: '140px', render: (row) => new Date(row.created_at).toLocaleString() },
            {
              key: 'level',
              header: 'Level',
              width: '90px',
              render: (row) => <Badge variant={levelColors[row.level] || 'default'} size="sm">{row.level.toUpperCase()}</Badge>
            },
            {
              key: 'source',
              header: 'Source',
              width: '100px',
              render: (row) => <Badge variant={sourceColors[row.source] || 'default'} size="sm">{row.source}</Badge>
            },
            { key: 'context', header: 'Context', render: (row) => <span className="text-sm text-black/60 font-mono max-w-xs truncate block">{row.context || '—'}</span> },
            { key: 'message', header: 'Message', render: (row) => (
              <div>
                <p className="text-sm text-black max-w-md truncate" title={row.message}>{row.message}</p>
                {row.occurrence_count > 1 && <span className="text-xs text-black/60">×{row.occurrence_count} occurrences</span>}
              </div>
            )},
            { key: 'resolved', header: 'Status', width: '90px', render: (row) => (
              <Badge variant={row.resolved ? 'success' : 'danger'} size="sm" dot>
                {row.resolved ? 'Resolved' : 'Open'}
              </Badge>
            )},
            {
              key: 'actions',
              header: 'Actions',
              width: '120px',
              render: (row) => (
                <div className="flex items-center gap-2">
                  {!row.resolved && (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        setSelectedLog(row);
                        setResolveNote('');
                      }}
                    >
                      Resolve
                    </Button>
                  )}
                  {row.stack && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => navigator.clipboard.writeText(row.stack || '')}
                    >
                      Stack
                    </Button>
                  )}
                </div>
              )
            },
          ]}
          data={logs}
          keyExtractor={(row) => row.id}
          striped
          hoverable
          emptyMessage="No error logs found"
        />
      )}

      {/* Resolve Modal */}
      <Modal
        isOpen={!!selectedLog}
        onClose={() => setSelectedLog(null)}
        title="Resolve Error"
        size="lg"
      >
        {selectedLog && (
          <div className="space-y-4">
            <div className="p-4 bg-neutral-50 rounded-xl">
              <p className="font-semibold text-black mb-1">{selectedLog.message}</p>
              <p className="text-sm text-black/60">{selectedLog.context || 'No context'}</p>
              <p className="text-xs text-black/40 mt-1">{selectedLog.source} · {selectedLog.level} · {new Date(selectedLog.created_at).toLocaleString()}</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1">Resolution Note</label>
              <textarea
                value={resolveNote}
                onChange={(e) => setResolveNote(e.target.value)}
                rows={3}
                className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                placeholder="Optional: Describe how this was resolved..."
              />
            </div>
            <div className="flex justify-end gap-3 pt-4 border-t border-neutral-200">
              <Button variant="ghost" onClick={() => setSelectedLog(null)}>Cancel</Button>
              <Button variant="primary" onClick={() => handleResolve(selectedLog.id)} disabled={resolving === selectedLog.id}>
                {resolving === selectedLog.id ? 'Resolving...' : 'Mark Resolved'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </Container>
  );
}