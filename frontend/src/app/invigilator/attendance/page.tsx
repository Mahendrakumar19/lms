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
  Select,
} from '@/components/ui/design-system';

interface Student {
  session_id: string;
  user_id: string;
  student_name: string;
  student_email: string;
  student_roll: string;
  center_code: string;
  shift_name: string;
  status: 'checked_in' | 'in_exam' | 'completed' | 'violation' | 'disconnected' | 'absent';
  violations: number;
  last_seen: string;
  current_question: number;
  total_questions: number;
  progress: number;
  checkin_time: string | null;
  start_time: string | null;
  end_time: string | null;
  camera_active: boolean;
  microphone_active: boolean;
  seb_verified: boolean;
  location_verified: boolean;
}

interface Stats {
  total_allotted: number;
  checked_in: number;
  in_exam: number;
  completed: number;
  violations: number;
  disconnected: number;
  absent: number;
}

export default function InvigilatorAttendancePage() {
  const searchParams = useSearchParams();
  const centerId = searchParams.get('centerId') || '';
  const shiftId = searchParams.get('shiftId') || '';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [stats, setStats] = useState<Stats>({
    total_allotted: 0,
    checked_in: 0,
    in_exam: 0,
    completed: 0,
    violations: 0,
    disconnected: 0,
    absent: 0,
  });
  const [filterStatus, setFilterStatus] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (centerId) loadData();
  }, [centerId, shiftId]);

  const loadData = async () => {
    if (!centerId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ centerId });
      if (shiftId) params.append('shiftId', shiftId);

      const res = await fetch(`/api/invigilator/students/${centerId}?${params.toString()}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await res.json();
      if (data.success) {
        setStudents(data.data.students);
        setStats(data.data.stats);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleManualCheckin = async (sessionId: string) => {
    try {
      const res = await fetch(`/api/invigilator/checkin/${sessionId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await res.json();
      if (data.success) loadData();
      else alert(data.error || 'Failed to check in');
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleExport = async () => {
    try {
      const params = new URLSearchParams({ centerId });
      if (shiftId) params.append('shiftId', shiftId);

      const res = await fetch(`/api/invigilator/export/${centerId}?${params.toString()}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });

      if (res.ok) {
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `attendance-${centerId}-${new Date().toISOString().split('T')[0]}.csv`;
        a.click();
        window.URL.revokeObjectURL(url);
      } else {
        const data = await res.json();
        alert(data.error || 'Export failed');
      }
    } catch (e: any) {
      alert(e.message);
    }
  };

  const getStatusBadge = (status: Student['status']) => {
    const variants: Record<Student['status'], 'success' | 'info' | 'warning' | 'danger' | 'default'> = {
      checked_in: 'info',
      in_exam: 'success',
      completed: 'default',
      violation: 'danger',
      disconnected: 'warning',
      absent: 'default',
    };
    const labels: Record<Student['status'], string> = {
      checked_in: 'Checked In',
      in_exam: 'In Exam',
      completed: 'Completed',
      violation: 'VIOLATION',
      disconnected: 'Disconnected',
      absent: 'Absent',
    };
    return <Badge variant={variants[status]} size="sm" dot>{labels[status]}</Badge>;
  };

  const filteredStudents = students.filter(s => {
    if (filterStatus !== 'all' && s.status !== filterStatus) return false;
    if (searchQuery && !s.student_name.toLowerCase().includes(searchQuery.toLowerCase())
      && !s.student_roll.toLowerCase().includes(searchQuery.toLowerCase())
      && !s.student_email.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    return true;
  });

  if (loading) {
    return <Container><LoadingState message="Loading attendance..." size="lg" /></Container>;
  }

  return (
    <Container size="xl">
      <PageHeader
        title="Attendance Management"
        description="Track student check-ins and exam attendance"
      />

      {error && <Alert variant="danger" className="mb-6" dismissible onDismiss={() => setError(null)}>{error}</Alert>}

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4 mb-6">
        <StatCard icon="👥" label="Total Allotted" value={stats.total_allotted} color="slate" />
        <StatCard icon="✅" label="Checked In" value={stats.checked_in} color="blue" />
        <StatCard icon="📝" label="In Exam" value={stats.in_exam} color="green" />
        <StatCard icon="🏁" label="Completed" value={stats.completed} color="purple" />
        <StatCard icon="⚠️" label="Violations" value={stats.violations} color="red" />
        <StatCard icon="🔌" label="Disconnected" value={stats.disconnected} color="orange" />
        <StatCard icon="❌" label="Absent" value={stats.absent} color="gray" />
        <StatCard icon="📈" label="Attendance %"
          value={stats.total_allotted > 0 ? `${Math.round(((stats.checked_in + stats.in_exam + stats.completed) / stats.total_allotted) * 100)}%` : '0%'}
          color="indigo" />
      </div>

      {/* Filters */}
      <Card className="mb-6">
        <div className="flex flex-col sm:flex-row gap-4">
          <Input
            placeholder="Search by name, roll, email..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="flex-1 max-w-md"
          />
          <Select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            options={[
              { value: 'all', label: 'All Status' },
              { value: 'checked_in', label: 'Checked In' },
              { value: 'in_exam', label: 'In Exam' },
              { value: 'completed', label: 'Completed' },
              { value: 'violation', label: 'Violations' },
              { value: 'disconnected', label: 'Disconnected' },
              { value: 'absent', label: 'Absent' },
            ]}
            className="w-48"
          />
          <Button variant="secondary" onClick={handleExport}>
            📥 Export CSV
          </Button>
          <Button variant="primary" onClick={loadData}>
            🔄 Refresh
          </Button>
        </div>
      </Card>

      {/* Attendance Table */}
      <Card>
        {filteredStudents.length === 0 ? (
          <EmptyState
            icon="📭"
            title="No Students"
            description={students.length === 0 ? 'No students allotted to this center/shift' : 'No students match the current filters'}
          />
        ) : (
          <Table<Student>
            columns={[
              { key: 'student_name', header: 'Student', width: '220px', render: (row) => (
                <div>
                  <p className="font-medium text-black">{row.student_name}</p>
                  <p className="text-xs text-black/50">{row.student_roll} • {row.student_email}</p>
                </div>
              )},
              { key: 'center_code', header: 'Center', width: '120px', render: (row) => <span className="font-mono text-sm">{row.center_code}</span> },
              { key: 'shift_name', header: 'Shift', width: '120px', render: (row) => <Badge variant="info" size="sm">{row.shift_name}</Badge> },
              { key: 'status', header: 'Status', width: '130px', render: (row) => getStatusBadge(row.status) },
              { key: 'violations', header: 'Violations', width: '100px', render: (row) => (
                <Badge variant={row.violations >= 3 ? 'danger' : row.violations > 0 ? 'warning' : 'success'} size="sm" dot>
                  {row.violations} / 3
                </Badge>
              )},
              { key: 'progress', header: 'Progress', width: '160px', render: (row) => (
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span>Q{row.current_question} / {row.total_questions}</span>
                    <span>{row.progress}%</span>
                  </div>
                  <div className="w-full h-2 bg-black/20 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-600 transition-all" style={{ width: `${row.progress}%` }} />
                  </div>
                </div>
              )},
              { key: 'checkin_time', header: 'Check-in', width: '140px', render: (row) => (
                <span className="font-mono text-sm">{row.checkin_time ? new Date(row.checkin_time).toLocaleTimeString() : '—'}</span>
              )},
              { key: 'start_time', header: 'Exam Start', width: '140px', render: (row) => (
                <span className="font-mono text-sm">{row.start_time ? new Date(row.start_time).toLocaleTimeString() : '—'}</span>
              )},
              { key: 'end_time', header: 'Exam End', width: '140px', render: (row) => (
                <span className="font-mono text-sm">{row.end_time ? new Date(row.end_time).toLocaleTimeString() : '—'}</span>
              )},
              { key: 'camera_active', header: 'Camera', width: '80px', render: (row) => (
                <Badge variant={row.camera_active ? 'success' : 'danger'} size="xs" dot>{row.camera_active ? 'ON' : 'OFF'}</Badge>
              )},
              { key: 'seb_verified', header: 'SEB', width: '80px', render: (row) => (
                <Badge variant={row.seb_verified ? 'success' : 'warning'} size="xs" dot>{row.seb_verified ? 'OK' : 'No'}</Badge>
              )},
              { key: 'actions', header: 'Actions', width: '140px', render: (row) => (
                <div className="flex items-center gap-1">
                  {row.status === 'checked_in' && <Button size="xs" variant="primary" onClick={() => handleManualCheckin(row.session_id)}>Check In</Button>}
                  {row.status === 'absent' && <Button size="xs" variant="success" onClick={() => handleManualCheckin(row.session_id)}>Mark Present</Button>}
                </div>
              )},
            ]}
            data={filteredStudents}
            keyExtractor={(row) => row.session_id}
            striped
            hoverable
          />
        )}
      </Card>
    </Container>
  );
}

function StatCard({ icon, label, value, color }: { icon: string; label: string; value: string | number; color: string }) {
  const colors: Record<string, string> = {
    slate: 'bg-white text-black',
    blue: 'bg-blue-100 text-blue-900',
    green: 'bg-green-100 text-green-900',
    purple: 'bg-purple-100 text-purple-900',
    red: 'bg-red-100 text-red-900',
    orange: 'bg-orange-100 text-orange-900',
    gray: 'bg-gray-100 text-gray-900',
    indigo: 'bg-indigo-100 text-indigo-900',
  };

  return (
    <Card className="p-4 text-center">
      <div className="text-3xl mb-1">{icon}</div>
      <p className="text-2xl font-black text-black">{value}</p>
      <p className="text-xs text-black/50 mt-1">{label}</p>
    </Card>
  );
}