'use client';

import { useState, useEffect } from 'react';
import { adminApi } from '@/services/api';
import {
  Container,
  Card,
  Badge,
  Table,
  Section,
  PageHeader,
  LoadingState,
  EmptyState,
} from '@/components/ui/design-system';

interface AuditLog {
  id: string;
  actor_id: string;
  actor_email: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  old_value: any;
  new_value: any;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export default function AdminAuditPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const LIMIT = 50;

  useEffect(() => {
    loadLogs();
  }, [page]);

  const loadLogs = async () => {
    if (page > 0) setLoading(true);
    try {
      const data = await adminApi.getAuditLogs(LIMIT, page * LIMIT);
      if (data.success) {
        const list = Array.isArray(data.data) ? data.data : [];
        if (page === 0) {
          setLogs(list);
        } else {
          setLogs(prev => [...prev, ...list]);
        }
        setHasMore(list.length === LIMIT);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const loadMore = () => {
    if (hasMore && !loading) {
      setPage(p => p + 1);
    }
  };

  const actionColors: Record<string, string> = {
    SETTING_UPDATED: 'warning',
    SETTING_CREATED: 'info',
    SETTING_DELETED: 'danger',
    FEATURE_ENABLED: 'success',
    FEATURE_DISABLED: 'warning',
    ERROR_RESOLVED: 'success',
    ERRORS_RESOLVED_ALL: 'success',
    CACHE_FLUSHED: 'danger',
    ANALYTICS_REFRESHED: 'info',
    QUESTION_PAPER_CREATED: 'info',
    QUESTION_PAPER_ACTIVATED: 'success',
    SEB_CONFIG_CREATED: 'info',
    SEB_CONFIG_UPDATED: 'warning',
    SEB_CONFIG_DELETED: 'danger',
    USER_CREATED: 'success',
    USER_UPDATED: 'warning',
    USER_DELETED: 'danger',
    LOGIN: 'info',
    LOGOUT: 'default',
  };

  const getActionColor = (action: string): 'primary' | 'danger' | 'success' | 'info' | 'warning' | 'default' => {
    for (const [key, color] of Object.entries(actionColors)) {
      if (action.includes(key)) return color as 'primary' | 'danger' | 'success' | 'info' | 'warning' | 'default';
    }
    return 'default';
  };

  if (loading && page === 0) {
    return <Container><LoadingState message="Loading audit trail..." size="lg" /></Container>;
  }

  return (
    <Container size="xl">
      <PageHeader
        title="Audit Trail"
        description="Complete history of all administrative actions and system changes"
      />

      {error && (
        <Card className="mb-6 border-danger-200 bg-danger-50">
          <p className="text-danger-700">{error}</p>
        </Card>
      )}

      {logs.length === 0 ? (
        <EmptyState
          icon={<svg className="h-16 w-16 text-black/30" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>}
          title="No Audit Logs"
          description="No administrative actions recorded yet"
        />
      ) : (
        <>
          <Table<AuditLog>
            columns={[
              { key: 'created_at', header: 'Timestamp', width: '160px', render: (row) => new Date(row.created_at).toLocaleString() },
              {
                key: 'action',
                header: 'Action',
                width: '180px',
                render: (row) => <Badge variant={getActionColor(row.action)} size="sm">{row.action}</Badge>
              },
              { key: 'actor_email', header: 'Actor', width: '200px', render: (row) => (
                <div>
                  <p className="text-sm font-medium text-black">{row.actor_email || 'System'}</p>
                  <p className="text-xs text-black/60 font-mono">{row.actor_id}</p>
                </div>
              )},
              { key: 'entity_type', header: 'Entity', width: '140px', render: (row) => (
                row.entity_type ? (
                  <div>
                    <p className="text-sm font-medium text-black">{row.entity_type}</p>
                    {row.entity_id && <p className="text-xs text-black/60 font-mono truncate max-w-xs">{row.entity_id}</p>}
                  </div>
                ) : <span className="text-black/40 text-sm">—</span>
              )},
              { key: 'ip_address', header: 'IP Address', width: '140px', render: (row) => row.ip_address || '—' },
              { key: 'details', header: 'Changes', render: (row) => {
                const changes: string[] = [];
                if (row.old_value && row.new_value) {
                  changes.push('Modified');
                  if (typeof row.old_value === 'object' && typeof row.new_value === 'object') {
                    const oldKeys = Object.keys(row.old_value);
                    const newKeys = Object.keys(row.new_value);
                    const allKeys = new Set([...oldKeys, ...newKeys]);
                    for (const key of allKeys) {
                      if (JSON.stringify(row.old_value[key]) !== JSON.stringify(row.new_value[key])) {
                        changes.push(`${key}: ${JSON.stringify(row.old_value[key])} → ${JSON.stringify(row.new_value[key])}`);
                      }
                    }
                  }
                } else if (row.new_value && !row.old_value) {
                  changes.push('Created');
                } else if (!row.new_value && row.old_value) {
                  changes.push('Deleted');
                }
                return (
                  <div className="text-sm text-black/60 max-w-md">
                    {changes.length > 0 ? (
                      <ul className="space-y-1">
                        {changes.slice(0, 3).map((c, i) => (
                          <li key={i} className="truncate">{c}</li>
                        ))}
                        {changes.length > 3 && <li className="text-black/40">+{changes.length - 3} more...</li>}
                      </ul>
                    ) : (
                      <span className="text-black/40">No details</span>
                    )}
                  </div>
                );
              }},
            ]}
            data={logs}
            keyExtractor={(row) => row.id}
            striped
            hoverable
            emptyMessage="No audit logs found"
          />

          {hasMore && (
            <div className="text-center mt-6">
              <button
                data-ui-button="primary"
                onClick={loadMore}
                disabled={loading}
                className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold transition-colors disabled:opacity-50"
              >
                {loading ? 'Loading...' : 'Load More'}
              </button>
            </div>
          )}
        </>
      )}
    </Container>
  );
}
