'use client';

import { useState, useEffect, useCallback } from 'react';
import { Socket } from 'socket.io-client';
import { io } from 'socket.io-client';
import {
  Container,
  Card,
  Button,
  Badge,
  Alert,
  Table,
  Section,
  PageHeader,
  LoadingState,
  EmptyState,
  Tabs,
  Divider,
  ProgressBar,
  Avatar,
  Input,
  Select,
} from '@/components/ui/design-system';

interface InvigilatorCenter {
  id: string;
  code: string;
  name: string;
  city: string;
  shift: {
    id: string;
    shift_name: string;
    shift_date: string;
    start_time: string;
    end_time: string;
    reporting_time: string;
    gate_closing_time: string;
    capacity: number;
    allocated_count: number;
  };
}

interface LiveStudent {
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
  device_fingerprint: string;
  ip_address: string;
  location_verified: boolean;
  camera_active: boolean;
  microphone_active: boolean;
  seb_verified: boolean;
  warnings: string[];
}

interface CenterStats {
  total_allotted: number;
  checked_in: number;
  in_exam: number;
  completed: number;
  violations: number;
  disconnected: number;
  absent: number;
}

type ActiveTab = 'overview' | 'live' | 'violations' | 'attendance';

export default function InvigilatorDashboard() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const handleTabChange = (key: string) => setActiveTab(key as ActiveTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [selectedCenter, setSelectedCenter] = useState<InvigilatorCenter | null>(null);
  const [centers, setCenters] = useState<InvigilatorCenter[]>([]);
  const [students, setStudents] = useState<LiveStudent[]>([]);
  const [stats, setStats] = useState<CenterStats>({
    total_allotted: 0,
    checked_in: 0,
    in_exam: 0,
    completed: 0,
    violations: 0,
    disconnected: 0,
    absent: 0,
  });

  // Initialize socket connection
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) return;

    const newSocket = io('http://localhost:5000/admin', {
      auth: { token },
      transports: ['websocket'],
    });

    newSocket.on('connect', () => {
      console.log('Socket connected:', newSocket.id);
      setConnected(true);
      // Join the invigilator room
      newSocket.emit('join:invigilator', { centers: centers.map(c => c.id) });
    });

    newSocket.on('disconnect', () => {
      console.log('Socket disconnected');
      setConnected(false);
    });

    newSocket.on('student:status_update', (data: LiveStudent) => {
      updateStudent(data);
    });

    newSocket.on('student:violation', (data: { session_id: string; violation_type: string; count: number; details: any }) => {
      handleViolation(data);
    });

    newSocket.on('student:checkin', (data: LiveStudent) => {
      updateStudent(data);
    });

    newSocket.on('exam:progress', (data: { session_id: string; question: number; progress: number }) => {
      updateProgress(data);
    });

    newSocket.on('center:stats_update', (data: CenterStats) => {
      setStats(data);
    });

    setSocket(newSocket);

    return () => {
      newSocket.close();
    };
  }, [centers]);

  const loadCenters = async () => {
    try {
      const res = await fetch('/api/invigilator/centers', {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await res.json();
      if (data.success) {
        setCenters(data.data);
        if (data.data.length > 0 && !selectedCenter) {
          setSelectedCenter(data.data[0]);
          loadStudents(data.data[0].id);
        }
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const loadStudents = useCallback(async (centerId: string) => {
    try {
      const res = await fetch(`/api/invigilator/students/${centerId}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await res.json();
      if (data.success) {
        setStudents(data.data.students);
        setStats(data.data.stats);
      }
    } catch (e: any) {
      console.error('Failed to load students:', e);
    }
  }, []);

  const updateStudent = (student: LiveStudent) => {
    setStudents(prev => {
      const idx = prev.findIndex(s => s.session_id === student.session_id);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = student;
        return updated;
      }
      return [...prev, student];
    });
  };

  const handleViolation = (data: { session_id: string; violation_type: string; count: number; details: any }) => {
    setStudents(prev => prev.map(s =>
      s.session_id === data.session_id
        ? { ...s, violations: data.count, status: data.count >= 3 ? 'violation' : s.status, warnings: [...(s.warnings || []), data.violation_type] }
        : s
    ));
    // Show alert for violations
    const student = students.find(s => s.session_id === data.session_id);
    if (student) {
      alert(`⚠️ VIOLATION: ${student.student_name} (${student.student_roll}) - ${data.violation_type} (Count: ${data.count})`);
    }
  };

  const updateProgress = (data: { session_id: string; question: number; progress: number }) => {
    setStudents(prev => prev.map(s =>
      s.session_id === data.session_id
        ? { ...s, current_question: data.question, progress: data.progress }
        : s
    ));
  };

  const handleCenterChange = (center: InvigilatorCenter) => {
    setSelectedCenter(center);
    loadStudents(center.id);
  };

  const handleManualCheckin = async (sessionId: string) => {
    try {
      const res = await fetch(`/api/invigilator/checkin/${sessionId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await res.json();
      if (data.success) {
        loadStudents(selectedCenter!.id);
      }
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleForceSubmit = async (sessionId: string) => {
    if (!confirm('Force submit this student\'s exam? This cannot be undone.')) return;
    try {
      const res = await fetch(`/api/invigilator/force-submit/${sessionId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await res.json();
      if (data.success) {
        loadStudents(selectedCenter!.id);
      } else {
        alert(data.error || 'Failed to force submit');
      }
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleDisconnectStudent = async (sessionId: string) => {
    if (!confirm('Disconnect this student? They can rejoin if allowed.')) return;
    try {
      const res = await fetch(`/api/invigilator/disconnect/${sessionId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await res.json();
      if (data.success) {
        loadStudents(selectedCenter!.id);
      }
    } catch (e: any) {
      alert(e.message);
    }
  };

  const getStatusBadge = (status: LiveStudent['status']) => {
    const variants: Record<LiveStudent['status'], 'success' | 'info' | 'warning' | 'danger' | 'default'> = {
      checked_in: 'info',
      in_exam: 'success',
      completed: 'default',
      violation: 'danger',
      disconnected: 'warning',
      absent: 'default',
    };
    const labels: Record<LiveStudent['status'], string> = {
      checked_in: 'Checked In',
      in_exam: 'In Exam',
      completed: 'Completed',
      violation: 'VIOLATION',
      disconnected: 'Disconnected',
      absent: 'Absent',
    };
    return <Badge variant={variants[status]} size="sm" dot>{labels[status]}</Badge>;
  };

  const tabsConfig = [
    { key: 'overview', label: 'Overview', icon: '📊' },
    { key: 'live', label: 'Live Monitor', icon: '📺' },
    { key: 'violations', label: 'Violations', icon: '⚠️' },
    { key: 'attendance', label: 'Attendance', icon: '📋' },
  ];

  const filteredStudents = students.filter(s => {
    if (activeTab === 'violations') return s.violations > 0;
    if (activeTab === 'attendance') return s.status !== 'completed';
    return true;
  });

  if (loading) {
    return <Container><LoadingState message="Loading invigilator dashboard..." size="lg" /></Container>;
  }

  return (
    <Container size="xl">
      <div className="flex items-center justify-between mb-6">
        <PageHeader
          title="Invigilator Dashboard"
          description="Real-time exam monitoring for center staff"
        />
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 px-3 py-1.5 bg-white rounded-full">
            <span className={`w-2 h-2 rounded-full ${connected ? 'bg-green-500' : 'bg-red-500'}`} />
            <span className="text-sm font-medium text-black/70">{connected ? 'Live' : 'Offline'}</span>
          </div>
          {selectedCenter && (
            <Badge variant="info" className="text-sm">
              {selectedCenter.code} - {selectedCenter.shift.shift_name}
            </Badge>
          )}
        </div>
      </div>

      {error && <Alert variant="danger" className="mb-6" dismissible onDismiss={() => setError(null)}>{error}</Alert>}

      {/* Center Selector */}
      <Card className="mb-6">
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-semibold text-black/70">Select Center:</span>
          <div className="flex flex-wrap gap-2">
            {centers.map(center => (
              <Button
                key={center.id}
                variant={selectedCenter?.id === center.id ? 'primary' : 'ghost'}
                size="sm"
                onClick={() => handleCenterChange(center)}
                className="whitespace-nowrap"
              >
                {center.code} - {center.shift.shift_name} ({center.shift.allocated_count}/{center.shift.capacity})
              </Button>
            ))}
          </div>
          {centers.length === 0 && (
            <span className="text-sm text-black/50">No centers assigned to you</span>
          )}
        </div>
      </Card>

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

      <Tabs
        items={tabsConfig.map(t => ({ key: t.key, label: `${t.icon} ${t.label}` }))}
        activeKey={activeTab}
        onChange={handleTabChange}
        variant="line"
      >
        {/* Overview Tab */}
        <div key="overview" className="mt-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Center Info */}
            <Card>
              <h3 className="text-lg font-bold text-black mb-4">Center Information</h3>
              {selectedCenter && (
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between"><span className="text-black/50">Center Code:</span><span className="font-mono font-bold">{selectedCenter.code}</span></div>
                  <div className="flex justify-between"><span className="text-black/50">Center Name:</span><span>{selectedCenter.name}</span></div>
                  <div className="flex justify-between"><span className="text-black/50">City:</span><span>{selectedCenter.city}</span></div>
                  <div className="flex justify-between"><span className="text-black/50">Shift:</span><span className="font-semibold">{selectedCenter.shift.shift_name}</span></div>
                  <div className="flex justify-between"><span className="text-black/50">Date:</span><span>{new Date(selectedCenter.shift.shift_date).toLocaleDateString()}</span></div>
                  <div className="flex justify-between"><span className="text-black/50">Time:</span><span className="font-mono">{selectedCenter.shift.start_time} - {selectedCenter.shift.end_time}</span></div>
                  <div className="flex justify-between"><span className="text-black/50">Reporting:</span><span className="font-mono">{selectedCenter.shift.reporting_time}</span></div>
                  <div className="flex justify-between"><span className="text-black/50">Gate Closes:</span><span className="font-mono text-red-600">{selectedCenter.shift.gate_closing_time}</span></div>
                  <div className="flex justify-between"><span className="text-black/50">Capacity:</span><span>{selectedCenter.shift.allocated_count} / {selectedCenter.shift.capacity}</span></div>
                  <ProgressBar value={(selectedCenter.shift.allocated_count / selectedCenter.shift.capacity) * 100} className="mt-2" />
                </div>
              )}
            </Card>

            {/* Quick Actions */}
            <Card>
              <h3 className="text-lg font-bold text-black mb-4">Quick Actions</h3>
              <div className="grid grid-cols-2 gap-3">
                <Button variant="secondary" size="sm" onClick={() => loadStudents(selectedCenter!.id)} disabled={!selectedCenter}>
                  🔄 Refresh Data
                </Button>
                <Button variant="primary" size="sm" disabled={!selectedCenter}>
                  📢 Broadcast Message
                </Button>
                <Button variant="info" size="sm" disabled={!selectedCenter}>
                  📥 Export Attendance
                </Button>
                <Button variant="warning" size="sm" disabled={!selectedCenter}>
                  ⚠️ Alert All Students
                </Button>
              </div>
              <Divider children="Exam Controls" className="my-4" />
              <div className="grid grid-cols-2 gap-3">
                <Button variant="success" size="sm" disabled={!selectedCenter}>
                  ▶️ Start Exam
                </Button>
                <Button variant="danger" size="sm" disabled={!selectedCenter}>
                  ⏹️ End Exam
                </Button>
                <Button variant="secondary" size="sm" disabled={!selectedCenter}>
                  ⏸️ Pause All
                </Button>
                <Button variant="secondary" size="sm" disabled={!selectedCenter}>
                  ▶️ Resume All
                </Button>
              </div>
            </Card>
          </div>

          {/* Recent Activity */}
          <Card className="mt-6">
            <h3 className="text-lg font-bold text-black mb-4">Recent Activity</h3>
            {students.length === 0 ? (
              <EmptyState icon="📭" title="No Students" description="Students will appear here as they check in" />
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {students
                  .sort((a, b) => new Date(b.last_seen).getTime() - new Date(a.last_seen).getTime())
                  .slice(0, 20)
                  .map(student => (
                    <div key={student.session_id} className="flex items-center justify-between p-3 bg-white rounded-lg hover:bg-white transition-colors">
                      <div className="flex items-center gap-3">
                        <Avatar name={student.student_name} size="sm" />
                        <div>
                          <p className="font-medium text-black">{student.student_name}</p>
                          <p className="text-xs text-black/50">{student.student_roll} • Q{student.current_question}/{student.total_questions}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {getStatusBadge(student.status)}
                        <span className="text-xs text-black/50">{new Date(student.last_seen).toLocaleTimeString()}</span>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </Card>
        </div>

        {/* Live Monitor Tab */}
        <div key="live" className="mt-6">
          <div className="mb-4 flex flex-wrap gap-2">
            <Input placeholder="Search student..." className="w-64" />
            <Select
              value="all"
              onChange={() => {}}
              options={[
                { value: 'all', label: 'All Status' },
                { value: 'checked_in', label: 'Checked In' },
                { value: 'in_exam', label: 'In Exam' },
                { value: 'completed', label: 'Completed' },
                { value: 'violation', label: 'Violations' },
                { value: 'disconnected', label: 'Disconnected' },
              ]}
              className="w-48"
            />
          </div>

          <Table<LiveStudent>
            columns={[
              { key: 'student_name', header: 'Student', width: '180px', render: (row) => (
                <div className="flex items-center gap-2">
                  <Avatar name={row.student_name} size="xs" />
                  <div>
                    <p className="font-medium text-black">{row.student_name}</p>
                    <p className="text-xs text-black/50">{row.student_roll}</p>
                  </div>
                </div>
              )},
              { key: 'status', header: 'Status', width: '120px', render: (row) => getStatusBadge(row.status) },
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
                  <ProgressBar value={row.progress} size="sm" />
                </div>
              )},
              { key: 'camera_active', header: 'Camera', width: '80px', render: (row) => (
                <Badge variant={row.camera_active ? 'success' : 'danger'} size="xs" dot>{row.camera_active ? 'ON' : 'OFF'}</Badge>
              )},
              { key: 'microphone_active', header: 'Mic', width: '80px', render: (row) => (
                <Badge variant={row.microphone_active ? 'success' : 'danger'} size="xs" dot>{row.microphone_active ? 'ON' : 'OFF'}</Badge>
              )},
              { key: 'seb_verified', header: 'SEB', width: '80px', render: (row) => (
                <Badge variant={row.seb_verified ? 'success' : 'warning'} size="xs" dot>{row.seb_verified ? 'Verified' : 'Pending'}</Badge>
              )},
              { key: 'location_verified', header: 'Location', width: '80px', render: (row) => (
                <Badge variant={row.location_verified ? 'success' : 'warning'} size="xs" dot>{row.location_verified ? 'OK' : 'Check'}</Badge>
              )},
              { key: 'last_seen', header: 'Last Seen', width: '120px', render: (row) => <span className="font-mono text-sm">{new Date(row.last_seen).toLocaleTimeString()}</span> },
              { key: 'actions', header: 'Actions', width: '180px', render: (row) => (
                <div className="flex items-center gap-1">
                  {row.status === 'checked_in' && <Button size="xs" variant="primary" onClick={() => handleManualCheckin(row.session_id)}>Check In</Button>}
                  {row.status === 'in_exam' && row.violations >= 3 && <Button size="xs" variant="danger" onClick={() => handleForceSubmit(row.session_id)}>Force Submit</Button>}
                  {row.status === 'in_exam' && <Button size="xs" variant="warning" onClick={() => handleDisconnectStudent(row.session_id)}>Disconnect</Button>}
                  <Button size="xs" variant="ghost" onClick={() => alert(`Details for ${row.student_name}`)}>Details</Button>
                </div>
              )},
            ]}
            data={filteredStudents}
            keyExtractor={(row) => row.session_id}
            striped
            hoverable
            className="max-h-[600px] overflow-y-auto"
          />
        </div>

        {/* Violations Tab */}
        <div key="violations" className="mt-6">
          {(() => {
            const violationStudents = students.filter(s => s.violations > 0);
            if (violationStudents.length === 0) {
              return (
                <Card className="text-center py-12">
                  <span className="text-6xl">✅</span>
                  <h3 className="mt-4 text-lg font-semibold text-black">No Violations</h3>
                  <p className="text-black/50 mt-1">All students are following exam rules</p>
                </Card>
              );
            }
            return (
              <Table<LiveStudent>
                columns={[
                  { key: 'student_name', header: 'Student', render: (row) => (
                    <div>
                      <p className="font-medium text-black">{row.student_name}</p>
                      <p className="text-xs text-black/50">{row.student_roll} • {row.student_email}</p>
                    </div>
                  )},
                  { key: 'violations', header: 'Count', width: '80px', render: (row) => (
                    <Badge variant={row.violations >= 3 ? 'danger' : 'warning'} size="lg" dot>{row.violations}/3</Badge>
                  )},
                  { key: 'warnings', header: 'Violation Types', render: (row) => (
                    <div className="flex flex-wrap gap-1">
                      {row.warnings?.map((w, i) => <Badge key={i} variant="danger" size="xs">{w}</Badge>)}
                    </div>
                  )},
                  { key: 'status', header: 'Status', width: '120px', render: (row) => getStatusBadge(row.status) },
                  { key: 'last_seen', header: 'Last Seen', width: '120px', render: (row) => <span className="font-mono text-sm">{new Date(row.last_seen).toLocaleTimeString()}</span> },
                  { key: 'actions', header: 'Actions', width: '140px', render: (row) => (
                    <div className="flex gap-1">
                      {row.violations >= 3 && row.status !== 'violation' && <Button size="xs" variant="danger" onClick={() => handleForceSubmit(row.session_id)}>Force Submit</Button>}
                      <Button size="xs" variant="ghost" onClick={() => alert(`View violation log for ${row.student_name}`)}>View Log</Button>
                    </div>
                  )},
                ]}
                data={violationStudents}
                keyExtractor={(row) => row.session_id}
                striped
                hoverable
              />
            );
          })()}
        </div>

        {/* Attendance Tab */}
        <div key="attendance" className="mt-6">
          <div className="mb-4 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => exportAttendance()}>
              📥 Export CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={() => printAttendance()}>
              🖨️ Print
            </Button>
          </div>
          <Table<LiveStudent>
            columns={[
              { key: 'student_name', header: 'Student', render: (row) => (
                <div>
                  <p className="font-medium text-black">{row.student_name}</p>
                  <p className="text-xs text-black/50">{row.student_roll}</p>
                </div>
              )},
              { key: 'status', header: 'Status', width: '120px', render: (row) => getStatusBadge(row.status) },
              { key: 'violations', header: 'Violations', width: '100px', render: (row) => (
                <Badge variant={row.violations >= 3 ? 'danger' : row.violations > 0 ? 'warning' : 'success'} size="sm" dot>{row.violations}/3</Badge>
              )},
              { key: 'progress', header: 'Progress', width: '140px', render: (row) => (
                <div className="text-sm">Q{row.current_question}/{row.total_questions} ({row.progress}%)</div>
              )},
              { key: 'checkin_time', header: 'Check-in', width: '120px', render: (row) => (
                <span className="font-mono text-sm">{row.status !== 'absent' ? new Date(row.last_seen).toLocaleTimeString() : '—'}</span>
              )},
              { key: 'camera_active', header: 'Camera', width: '80px', render: (row) => (
                <Badge variant={row.camera_active ? 'success' : 'danger'} size="xs" dot>{row.camera_active ? 'ON' : 'OFF'}</Badge>
              )},
              { key: 'seb_verified', header: 'SEB', width: '80px', render: (row) => (
                <Badge variant={row.seb_verified ? 'success' : 'warning'} size="xs" dot>{row.seb_verified ? 'OK' : 'No'}</Badge>
              )},
            ]}
            data={students.sort((a, b) => a.student_name.localeCompare(b.student_name))}
            keyExtractor={(row) => row.session_id}
            striped
            hoverable
          />
        </div>
      </Tabs>
    </Container>
  );
}

// Helper Components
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

function exportAttendance() {
  const students = (document.querySelector('[data-testid="attendance-table"]') as any)?.dataset?.students;
  // Implementation would export to CSV
  alert('Export functionality would generate CSV here');
}

function printAttendance() {
  window.print();
}