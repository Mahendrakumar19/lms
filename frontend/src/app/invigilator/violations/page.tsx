'use client';

import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Container,
  Card,
  Button,
  Badge,
  Input,
  Alert,
  Table,
  PageHeader,
  LoadingState,
  EmptyState,
  Modal,
} from '@/components/ui/design-system';

interface ViolationLog {
  id: string;
  session_id: string;
  student_name: string;
  student_roll: string;
  student_email: string;
  center_code: string;
  shift_name: string;
  event_type: string;
  severity: string;
  message: string;
  violation_count_at_event: number;
  time_elapsed_seconds: number;
  chain_hash: string;
  created_at: string;
}

interface StudentViolationSummary {
  session_id: string;
  student_name: string;
  student_roll: string;
  student_email: string;
  center_code: string;
  shift_name: string;
  total_violations: number;
  violation_types: string[];
  latest_violation: string;
  status: string;
  last_seen: string;
}

export default function InvigilatorViolationsPage() {
  const searchParams = useSearchParams();
  const centerId = searchParams.get('centerId') || '';
  const shiftId = searchParams.get('shiftId') || '';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [violations, setViolations] = useState<ViolationLog[]>([]);
  const [studentSummaries, setStudentSummaries] = useState<StudentViolationSummary[]>([]);
  const [viewMode, setViewMode] = useState<'logs' | 'summary'>('summary');
  const [selectedStudent, setSelectedStudent] = useState<StudentViolationSummary | null>(null);
  const [studentLogs, setStudentLogs] = useState<ViolationLog[]>([]);
  const [showStudentLogs, setShowStudentLogs] = useState(false);

  useEffect(() => {
    if (centerId) loadData();
  }, [centerId, shiftId]);

  const loadData = async () => {
    if (!centerId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ centerId });
      if (shiftId) params.append('shiftId', shiftId);

      // Load all proctor logs for this center
      const res = await fetch(`/api/invigilator/violations/${centerId}?${params.toString()}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await res.json();
      if (data.success) {
        setViolations(data.data.logs);

        // Build student summaries
        const summaries = buildSummaries(data.data.logs);
        setStudentSummaries(summaries);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const buildSummaries = (logs: ViolationLog[]) => {
    const map = new Map<string, StudentViolationSummary>();

    for (const log of logs) {
      if (!map.has(log.session_id)) {
        map.set(log.session_id, {
          session_id: log.session_id,
          student_name: log.student_name,
          student_roll: log.student_roll,
          student_email: log.student_email,
          center_code: log.center_code,
          shift_name: log.shift_name,
          total_violations: 0,
          violation_types: [],
          latest_violation: log.event_type,
          status: log.violation_count_at_event >= 3 ? 'violation' : 'active',
          last_seen: log.created_at,
        });
      }

      const summary = map.get(log.session_id)!;
      summary.total_violations = Math.max(summary.total_violations, log.violation_count_at_event);
      if (!summary.violation_types.includes(log.event_type)) {
        summary.violation_types.push(log.event_type);
      }
      if (new Date(log.created_at) > new Date(summary.last_seen)) {
        summary.last_seen = log.created_at;
        summary.latest_violation = log.event_type;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.total_violations - a.total_violations);
  };

  const handleViewStudentLogs = async (student: StudentViolationSummary) => {
    setSelectedStudent(student);
    setShowStudentLogs(true);
    // Could load detailed logs here if needed
  };

  const getSeverityBadge = (severity: string) => {
    const variants: Record<string, 'success' | 'info' | 'warning' | 'danger' | 'default'> = {
      info: 'info',
      warning: 'warning',
      critical: 'danger',
      error: 'danger',
    };
    return <Badge variant={variants[severity] || 'default'} size="sm">{severity.toUpperCase()}</Badge>;
  };

  const getEventTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      face_missing: '👤 Face Not Detected',
      multiple_faces: '👥 Multiple Faces',
      tab_switch: '🔄 Tab Switch',
      devtools_open: '🛠️ DevTools Opened',
      copy_paste: '📋 Copy/Paste Attempt',
      vpn_detected: '🌐 VPN/Proxy Detected',
      fullscreen_exit: '🖥️ Fullscreen Exit',
      manual_disconnect: '🔌 Manual Disconnect',
      force_submit: '⛔ Force Submitted',
    };
    return labels[type] || type;
  };

  if (loading) {
    return <Container><LoadingState message="Loading violations..." size="lg" /></Container>;
  }

  return (
    <Container size="xl">
      <PageHeader
        title="Violation Monitoring"
        description="Track and review proctoring violations across exam sessions"
      />

      {error && <Alert variant="danger" className="mb-6" dismissible onDismiss={() => setError(null)}>{error}</Alert>}

      {/* View Toggle */}
      <Card className="mb-6">
        <div className="flex items-center gap-4">
          <div className="flex gap-2 bg-white p-1 rounded-lg">
            <Button
              variant={viewMode === 'summary' ? 'primary' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('summary')}
            >
              📊 Student Summary
            </Button>
            <Button
              variant={viewMode === 'logs' ? 'primary' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('logs')}
            >
              📋 Detailed Logs
            </Button>
          </div>
          <div className="flex-1" />
          <Badge variant={studentSummaries.some(s => s.total_violations >= 3) ? 'danger' : 'success'} size="md" dot>
            {studentSummaries.filter(s => s.total_violations >= 3).length} Critical
          </Badge>
          <Badge variant="warning" size="md" dot className="ml-2">
            {studentSummaries.filter(s => s.total_violations > 0 && s.total_violations < 3).length} Warnings
          </Badge>
          <Badge variant="info" size="md" dot className="ml-2">
            {studentSummaries.length} Students with Violations
          </Badge>
        </div>
      </Card>

      {/* Student Summary View */}
      {viewMode === 'summary' && (
        <Card>
          {studentSummaries.length === 0 ? (
            <EmptyState
              icon="✅"
              title="No Violations"
              description="All students are following exam rules"
            />
          ) : (
            <Table<StudentViolationSummary>
              columns={[
                { key: 'student_name', header: 'Student', width: '220px', render: (row) => (
                  <div>
                    <p className="font-medium text-black">{row.student_name}</p>
                    <p className="text-xs text-black/50">{row.student_roll} • {row.student_email}</p>
                  </div>
                )},
                { key: 'center_code', header: 'Center', width: '120px', render: (row) => <span className="font-mono text-sm">{row.center_code}</span> },
                { key: 'shift_name', header: 'Shift', width: '120px', render: (row) => <Badge variant="info" size="sm">{row.shift_name}</Badge> },
                { key: 'total_violations', header: 'Violations', width: '120px', render: (row) => (
                  <Badge variant={row.total_violations >= 3 ? 'danger' : row.total_violations > 0 ? 'warning' : 'success'} size="md" dot>
                    {row.total_violations} / 3
                  </Badge>
                )},
                { key: 'violation_types', header: 'Types', render: (row) => (
                  <div className="flex flex-wrap gap-1">
                    {row.violation_types.map((v, i) => (
                      <Badge key={i} variant="danger" size="xs">{getEventTypeLabel(v)}</Badge>
                    ))}
                  </div>
                )},
                { key: 'status', header: 'Status', width: '120px', render: (row) => (
                  <Badge variant={row.status === 'violation' ? 'danger' : 'success'} size="sm" dot>
                    {row.status === 'violation' ? '⚠️ AUTO-SUBMIT' : 'Active'}
                  </Badge>
                )},
                { key: 'latest_violation', header: 'Latest', width: '160px', render: (row) => <span className="text-sm">{getEventTypeLabel(row.latest_violation)}</span> },
                { key: 'last_seen', header: 'Last Seen', width: '160px', render: (row) => <span className="font-mono text-sm">{new Date(row.last_seen).toLocaleString()}</span> },
                { key: 'actions', header: 'Actions', width: '140px', render: (row) => (
                  <div className="flex items-center gap-1">
                    <Button size="xs" variant="secondary" onClick={() => handleViewStudentLogs(row)}>View Logs</Button>
                    {row.total_violations >= 3 && row.status !== 'violation' && (
                      <Button size="xs" variant="danger" onClick={() => alert('Force submit action')}>Force Submit</Button>
                    )}
                  </div>
                )},
              ]}
              data={studentSummaries}
              keyExtractor={(row) => row.session_id}
              striped
              hoverable
            />
          )}
        </Card>
      )}

      {/* Detailed Logs View */}
      {viewMode === 'logs' && (
        <Card>
          {violations.length === 0 ? (
            <EmptyState
              icon="📋"
              title="No Violation Logs"
              description="No proctoring events recorded for this center/shift"
            />
          ) : (
            <Table<ViolationLog>
              columns={[
                { key: 'created_at', header: 'Time', width: '160px', render: (row) => new Date(row.created_at).toLocaleString() },
                { key: 'student_name', header: 'Student', width: '180px', render: (row) => (
                  <div>
                    <p className="font-medium text-black">{row.student_name}</p>
                    <p className="text-xs text-black/50">{row.student_roll}</p>
                  </div>
                )},
                { key: 'center_code', header: 'Center', width: '100px', render: (row) => <span className="font-mono text-sm">{row.center_code}</span> },
                { key: 'shift_name', header: 'Shift', width: '100px', render: (row) => <Badge variant="info" size="xs">{row.shift_name}</Badge> },
                { key: 'time_elapsed_seconds', header: 'Elapsed', width: '80px', render: (row) => {
                  const m = Math.floor(row.time_elapsed_seconds / 60);
                  const s = row.time_elapsed_seconds % 60;
                  return `${m}:${s.toString().padStart(2, '0')}`;
                }},
                { key: 'event_type', header: 'Event', width: '160px', render: (row) => (
                  <Badge variant="info" size="sm">{getEventTypeLabel(row.event_type)}</Badge>
                )},
                { key: 'severity', header: 'Severity', width: '90px', render: (row) => getSeverityBadge(row.severity) },
                { key: 'message', header: 'Details', render: (row) => <span className="text-sm max-w-xs truncate block">{row.message}</span> },
                { key: 'violation_count_at_event', header: 'Count', width: '80px', render: (row) => (
                  <Badge variant={row.violation_count_at_event >= 3 ? 'danger' : row.violation_count_at_event > 0 ? 'warning' : 'success'} size="sm">
                    {row.violation_count_at_event}/3
                  </Badge>
                )},
              ]}
              data={violations.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())}
              keyExtractor={(row) => row.id}
              striped
              hoverable
            />
          )}
        </Card>
      )}

      {/* Student Logs Modal */}
      <Modal
        isOpen={showStudentLogs}
        onClose={() => setShowStudentLogs(false)}
        title={`Violation Logs: ${selectedStudent?.student_name}`}
        size="xl"
      >
        <div className="space-y-4 max-h-[70vh] overflow-y-auto">
          {studentLogs.length === 0 ? (
            <div className="text-center py-8 text-black/50">
              <p>No detailed logs available</p>
              <p className="text-sm">Loading...</p>
            </div>
          ) : (
            <Table<ViolationLog>
              columns={[
                { key: 'created_at', header: 'Time', width: '160px', render: (row) => new Date(row.created_at).toLocaleString() },
                { key: 'time_elapsed_seconds', header: 'Elapsed', width: '80px', render: (row) => {
                  const m = Math.floor(row.time_elapsed_seconds / 60);
                  const s = row.time_elapsed_seconds % 60;
                  return `${m}:${s.toString().padStart(2, '0')}`;
                }},
                { key: 'event_type', header: 'Event', width: '160px', render: (row) => (
                  <Badge variant="info" size="sm">{getEventTypeLabel(row.event_type)}</Badge>
                )},
                { key: 'severity', header: 'Severity', width: '90px', render: (row) => getSeverityBadge(row.severity) },
                { key: 'message', header: 'Details', render: (row) => <span className="text-sm">{row.message}</span> },
                { key: 'violation_count_at_event', header: 'Count', width: '80px', render: (row) => (
                  <Badge variant={row.violation_count_at_event >= 3 ? 'danger' : row.violation_count_at_event > 0 ? 'warning' : 'success'} size="sm">
                    {row.violation_count_at_event}/3
                  </Badge>
                )},
              ]}
              data={studentLogs}
              keyExtractor={(row) => row.id}
              striped
              hoverable
            />
          )}
        </div>
      </Modal>
    </Container>
  );
}