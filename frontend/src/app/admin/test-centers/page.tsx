'use client';

import { useState, useEffect } from 'react';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { adminApi, fetchWithAuth } from '@/services/api';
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
  Tabs,
  Divider,
  Textarea,
  Select,
} from '@/components/ui/design-system';

interface ExamCenter {
  id: string;
  code: string;
  name: string;
  city: string;
  state: string;
  pincode: string;
  address_line1: string;
  address_line2: string | null;
  total_capacity: number;
  allocated_capacity: number;
  computers_available: number;
  exam_id: string;
  is_active: boolean;
  facilities: string[];
  contact_person: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  created_at: string;
  updated_at: string;
}

interface ExamShift {
  id: string;
  exam_center_id: string;
  exam_id: string;
  shift_name: string;
  shift_date: string;
  start_time: string;
  end_time: string;
  reporting_time: string;
  gate_closing_time: string;
  capacity: number;
  allocated_count: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface Exam {
  id: string;
  title: string;
  description: string | null;
  is_active: boolean;
}

type ActiveTab = 'centers' | 'shifts' | 'allotment';

export default function AdminTestCentersPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('centers');
  const handleTabChange = (key: string) => setActiveTab(key as ActiveTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exams, setExams] = useState<Exam[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>('');

  // Centers
  const [centers, setCenters] = useState<ExamCenter[]>([]);
  const [showCenterModal, setShowCenterModal] = useState(false);
  const [editingCenter, setEditingCenter] = useState<ExamCenter | null>(null);
  const [centerForm, setCenterForm] = useState<Partial<ExamCenter>>({});

  // Shifts
  const [shifts, setShifts] = useState<ExamShift[]>([]);
  const [showShiftModal, setShowShiftModal] = useState(false);
  const [editingShift, setEditingShift] = useState<ExamShift | null>(null);
  const [shiftForm, setShiftForm] = useState<Partial<ExamShift>>({});

  // Allotment
  const [allotmentResult, setAllotmentResult] = useState<any>(null);
  const [allotmentPreview, setAllotmentPreview] = useState<any>(null);
  const [allotting, setAllotting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [allotmentOptions, setAllotmentOptions] = useState({
    strategy: 'preference_first',
    shiftPreference: '',
    examMode: 'online',
    offlineModeCenters: '',
  });

  useEffect(() => {
    loadExams();
  }, []);

  useEffect(() => {
    if (selectedExamId) {
      loadTabData();
    }
  }, [activeTab, selectedExamId]);

  const loadExams = async () => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/exams/modules`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await res.json();
      const onlyExams = Array.isArray(data?.data) ? data.data.filter((item: any) => item.type !== 'course') : [];
      if (data.success && onlyExams.length > 0) {
        setExams(onlyExams);
        setSelectedExamId(onlyExams[0].id);
      } else {
        setExams([]);
        setSelectedExamId('');
        setLoading(false);
      }
    } catch (e: any) {
      console.error('Failed to load exams:', e);
      setLoading(false);
    }
  };

  const loadTabData = async () => {
    if (!selectedExamId) return;
    setLoading(true);
    setError(null);
    try {
      switch (activeTab) {
        case 'centers':
          await loadCenters();
          break;
        case 'shifts':
          await loadShifts();
          break;
        case 'allotment':
          // Load nothing initially for allotment tab
          break;
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const loadCenters = async () => {
    const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admissions/admin/centers/${selectedExamId}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
    });
    const data = await res.json();
    if (data.success) setCenters(data.data);
  };

  const loadShifts = async () => {
    const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admissions/admin/shifts/${selectedExamId}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
    });
    const data = await res.json();
    if (data.success) setShifts(data.data);
  };

  // Center handlers
  const handleCenterSubmit = async () => {
    const url = editingCenter
      ? `${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admissions/admin/centers/${editingCenter.id}`
      : `${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admissions/admin/centers`;
    const method = editingCenter ? 'PUT' : 'POST';
    try {
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({ ...centerForm, exam_id: selectedExamId }),
      });
      const data = await res.json();
      if (data.success) {
        setShowCenterModal(false);
        setEditingCenter(null);
        setCenterForm({});
        loadCenters();
      } else {
        alert(data.error || 'Failed to save');
      }
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleDeleteCenter = async (id: string) => {
    if (!confirm('Delete this test center? This cannot be undone.')) return;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admissions/admin/centers/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await res.json();
      if (data.success) loadCenters();
    } catch (e: any) {
      alert(e.message);
    }
  };

  const openCreateCenter = () => {
    setEditingCenter(null);
    setCenterForm({
      code: '',
      name: '',
      city: '',
      state: 'Bihar',
      pincode: '',
      address_line1: '',
      address_line2: '',
      total_capacity: 300,
      computers_available: 300,
      facilities: ['CCTV', 'Biometric', 'Jammer', 'AC'],
      contact_person: '',
      contact_phone: '',
      contact_email: '',
      is_active: true,
    });
    setShowCenterModal(true);
  };

  const openEditCenter = (center: ExamCenter) => {
    setEditingCenter(center);
    setCenterForm(center);
    setShowCenterModal(true);
  };

  // Shift handlers
  const handleShiftSubmit = async () => {
    const url = editingShift
      ? `${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admissions/admin/shifts/${editingShift.id}`
      : `${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admissions/admin/shifts`;
    const method = editingShift ? 'PUT' : 'POST';
    try {
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({ ...shiftForm, exam_id: selectedExamId }),
      });
      const data = await res.json();
      if (data.success) {
        setShowShiftModal(false);
        setEditingShift(null);
        setShiftForm({});
        loadShifts();
      } else {
        alert(data.error || 'Failed to save');
      }
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleDeleteShift = async (id: string) => {
    if (!confirm('Delete this shift?')) return;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admissions/admin/shifts/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await res.json();
      if (data.success) loadShifts();
    } catch (e: any) {
      alert(e.message);
    }
  };

  const openCreateShift = () => {
    setEditingShift(null);
    setShiftForm({
      exam_center_id: '',
      shift_name: 'Morning',
      shift_date: new Date().toISOString().split('T')[0],
      start_time: '09:00',
      end_time: '12:00',
      reporting_time: '08:00',
      gate_closing_time: '08:45',
      capacity: 300,
      is_active: true,
    });
    setShowShiftModal(true);
  };

  const openEditShift = (shift: ExamShift) => {
    setEditingShift(shift);
    setShiftForm(shift);
    setShowShiftModal(true);
  };

  // Allotment handlers
  const handlePreviewAllotment = async () => {
    if (!selectedExamId) return alert('Select an exam first');
    setPreviewing(true);
    try {
      const params = new URLSearchParams({
        examId: selectedExamId,
        strategy: allotmentOptions.strategy,
        examMode: allotmentOptions.examMode,
      });
      if (allotmentOptions.shiftPreference) params.append('shiftPreference', allotmentOptions.shiftPreference);
      if (allotmentOptions.offlineModeCenters) params.append('offlineModeCenters', allotmentOptions.offlineModeCenters);

      const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admissions/admin/centers/auto-allot/preview?${params.toString()}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await res.json();
      if (data.success) setAllotmentPreview(data.data);
      else alert(data.error || 'Preview failed');
    } catch (e: any) {
      alert(e.message);
    } finally {
      setPreviewing(false);
    }
  };

  const handleRunAllotment = async () => {
    if (!selectedExamId) return alert('Select an exam first');
    if (!confirm('This will generate admit cards for all allotted students. Continue?')) return;
    setAllotting(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admissions/admin/centers/auto-allot`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({
          examId: selectedExamId,
          strategy: allotmentOptions.strategy,
          shiftPreference: allotmentOptions.shiftPreference || null,
          examMode: allotmentOptions.examMode,
          offlineModeCenters: allotmentOptions.offlineModeCenters ? allotmentOptions.offlineModeCenters.split(',') : null,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setAllotmentResult(data.data);
        alert(`Allotment complete! ${data.data.allotted} students allotted, ${data.data.failed} failed.`);
        loadCenters();
        loadShifts();
      } else {
        alert(data.error || 'Allotment failed');
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      setAllotting(false);
    }
  };

  const handleSettingsUpdate = async (key: string, value: any) => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admin/settings/${key}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({ value }),
      });
      const data = await res.json();
      if (data.success) {
        alert('Setting updated');
      } else {
        alert(data.error || 'Failed to update');
      }
    } catch (e: any) {
      alert(e.message);
    }
  };

  if (loading) {
    return <Container><LoadingState message="Loading test centers..." size="lg" /></Container>;
  }

  const tabs: { key: ActiveTab; label: string; icon: string }[] = [
    { key: 'centers', label: 'Test Centers', icon: '🏫' },
    { key: 'shifts', label: 'Shifts', icon: '⏰' },
    { key: 'allotment', label: 'Auto Allotment', icon: '🎯' },
  ];

  const examOptions = exams.map(e => ({ value: e.id, label: `${e.title} (${e.id.slice(0,8)})` }));

  return (
    <Container size="xl">
      <PageHeader
        title="Test Center Management"
        description="Manage exam centers, shifts, capacities, and automatic center allotment"
      />

      {/* Exam Selector */}
      <Card className="mb-6 p-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="flex items-center gap-3">
            <label className="text-sm font-semibold text-black/70">Select Exam:</label>
            <Select
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              options={examOptions}
              placeholder="Select an exam"
              className="w-80"
            />
          </div>
          {!selectedExamId && <span className="text-sm text-black/50">No exams found. Create an exam first in LMS.</span>}
        </div>
      </Card>

      {error && (
        <Alert variant="danger" className="mb-6" dismissible onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}

      <Tabs
        items={tabs.map(t => ({ key: t.key, label: `${t.icon} ${t.label}` }))}
        activeKey={activeTab}
        onChange={handleTabChange}
        variant="line"
      />

        {/* Centers Tab */}
        {activeTab === 'centers' && (
        <div key="centers" className="mt-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-black">Exam Centers</h3>
            <Button onClick={openCreateCenter} variant="primary" size="sm" disabled={!selectedExamId}>
              + New Center
            </Button>
          </div>

          {centers.length === 0 ? (
            <EmptyState
              icon="🏫"
              title="No Test Centers"
              description="Create test centers for the selected exam"
              action={<Button onClick={openCreateCenter} variant="primary" disabled={!selectedExamId}>Create First Center</Button>}
            />
          ) : (
            <Table<ExamCenter>
              columns={[
                { key: 'code', header: 'Code', render: (row) => <span className="font-bold font-mono text-black">{row.code}</span> },
                { key: 'name', header: 'Name', render: (row) => <span className="font-medium">{row.name}</span> },
                { key: 'city', header: 'City', render: (row) => <span className="text-black/60">{row.city}, {row.state}</span> },
                {
                  key: 'capacity',
                  header: 'Capacity',
                  width: '140px',
                  render: (row) => (
                    <div>
                      <div className="font-mono text-lg">{row.allocated_capacity} / {row.total_capacity}</div>
                      <div className="w-full h-2 bg-black/20 rounded-full mt-1 overflow-hidden">
                        <div
                          className="h-full bg-blue-600 transition-all"
                          style={{ width: `${row.total_capacity > 0 ? (row.allocated_capacity / row.total_capacity) * 100 : 0}%` }}
                        />
                      </div>
                    </div>
                  )
                },
                { key: 'computers_available', header: 'Computers', width: '100px', render: (row) => <span className="font-mono">{row.computers_available}</span> },
                { key: 'facilities', header: 'Facilities', render: (row) => (
                  <div className="flex flex-wrap gap-1">
                    {row.facilities?.map((f: string, i: number) => (
                      <Badge key={i} variant="info" size="xs">{f}</Badge>
                    ))}
                  </div>
                )},
                { key: 'is_active', header: 'Status', width: '100px', render: (row) => <Badge variant={row.is_active ? 'success' : 'default'} size="sm" dot>{row.is_active ? 'Active' : 'Inactive'}</Badge> },
                {
                  key: 'actions',
                  header: 'Actions',
                  width: '120px',
                  render: (row) => (
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="ghost" onClick={() => openEditCenter(row)}>Edit</Button>
                      <Button size="sm" variant="danger" onClick={() => handleDeleteCenter(row.id)}>Delete</Button>
                    </div>
                  )
                },
              ]}
              data={centers}
              keyExtractor={(row) => row.id}
              striped
              hoverable
            />
          )}
        </div>
        )}

        {/* Shifts Tab */}
        {activeTab === 'shifts' && (
        <div key="shifts" className="mt-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-black">Exam Shifts</h3>
            <Button onClick={openCreateShift} variant="primary" size="sm" disabled={!selectedExamId || centers.length === 0}>
              + New Shift
            </Button>
          </div>

          {shifts.length === 0 ? (
            <EmptyState
              icon="⏰"
              title="No Shifts Created"
              description={centers.length === 0 ? 'Create centers first, then add shifts' : 'Create shifts for each center'}
              action={<Button onClick={openCreateShift} variant="primary" disabled={centers.length === 0}>Create First Shift</Button>}
            />
          ) : (
            <Table<ExamShift>
              columns={[
                { key: 'center_code', header: 'Center', render: (row) => {
                  const center = centers.find(c => c.id === row.exam_center_id);
                  return <span className="font-bold font-mono text-black">{center?.code || row.exam_center_id.slice(0,8)}</span>;
                }},
                { key: 'shift_name', header: 'Shift', width: '120px', render: (row) => <Badge variant="info" size="sm">{row.shift_name}</Badge> },
                { key: 'shift_date', header: 'Date', width: '140px', render: (row) => new Date(row.shift_date).toLocaleDateString() },
                { key: 'start_time', header: 'Start', width: '100px', render: (row) => <span className="font-mono text-sm">{row.start_time}</span> },
                { key: 'end_time', header: 'End', width: '100px', render: (row) => <span className="font-mono text-sm">{row.end_time}</span> },
                { key: 'reporting_time', header: 'Reporting', width: '100px', render: (row) => <span className="font-mono text-sm">{row.reporting_time}</span> },
                { key: 'gate_closing_time', header: 'Gate Close', width: '100px', render: (row) => <span className="font-mono text-sm">{row.gate_closing_time}</span> },
                {
                  key: 'capacity',
                  header: 'Capacity',
                  width: '140px',
                  render: (row) => (
                    <div>
                      <div className="font-mono text-lg">{row.allocated_count} / {row.capacity}</div>
                      <div className="w-full h-2 bg-black/20 rounded-full mt-1 overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 transition-all"
                          style={{ width: `${row.capacity > 0 ? (row.allocated_count / row.capacity) * 100 : 0}%` }}
                        />
                      </div>
                    </div>
                  )
                },
                { key: 'is_active', header: 'Status', width: '100px', render: (row) => <Badge variant={row.is_active ? 'success' : 'default'} size="sm" dot>{row.is_active ? 'Active' : 'Inactive'}</Badge> },
                {
                  key: 'actions',
                  header: 'Actions',
                  width: '120px',
                  render: (row) => (
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="ghost" onClick={() => openEditShift(row)}>Edit</Button>
                      <Button size="sm" variant="danger" onClick={() => handleDeleteShift(row.id)}>Delete</Button>
                    </div>
                  )
                },
              ]}
              data={shifts}
              keyExtractor={(row) => row.id}
              striped
              hoverable
            />
          )}
        </div>
        )}

        {/* Allotment Tab */}
        {activeTab === 'allotment' && (
        <div key="allotment" className="mt-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Settings Panel */}
            <Card>
              <h3 className="text-lg font-bold text-black mb-4">Allotment Configuration</h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-black/70 mb-2">Allotment Strategy</label>
                  <Select
                    value={allotmentOptions.strategy}
                    onChange={(e) => setAllotmentOptions({...allotmentOptions, strategy: e.target.value})}
                    options={[
                      { value: 'preference_first', label: 'Preference First (default)' },
                      { value: 'nearest', label: 'Nearest Center' },
                      { value: 'capacity_balanced', label: 'Capacity Balanced' },
                    ]}
                    className="w-full"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-black/70 mb-2">Shift Preference Filter</label>
                  <Select
                    value={allotmentOptions.shiftPreference}
                    onChange={(e) => setAllotmentOptions({...allotmentOptions, shiftPreference: e.target.value})}
                    options={[
                      { value: '', label: 'Any Shift' },
                      { value: 'morning', label: 'Morning Only' },
                      { value: 'afternoon', label: 'Afternoon Only' },
                    ]}
                    className="w-full"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-black/70 mb-2">Exam Mode</label>
                  <Select
                    value={allotmentOptions.examMode}
                    onChange={(e) => setAllotmentOptions({...allotmentOptions, examMode: e.target.value})}
                    options={[
                      { value: 'online', label: 'Online (All Centers)' },
                      { value: 'offline', label: 'Offline (Bihar Centers Only)' },
                      { value: 'hybrid', label: 'Hybrid (All Centers)' },
                    ]}
                    className="w-full"
                  />
                </div>

                <div id="offline-centers-field" className={allotmentOptions.examMode === 'offline' ? '' : 'hidden'}>
                  <label className="block text-sm font-medium text-black/70 mb-2">Bihar Center Codes (comma-separated)</label>
                  <Textarea
                    value={allotmentOptions.offlineModeCenters}
                    onChange={(e) => setAllotmentOptions({...allotmentOptions, offlineModeCenters: e.target.value})}
                    rows={3}
                    placeholder="PATNA01, PATNA02, GAYA01, MUZF01, BGEL01, ..."
                    className="font-mono text-sm"
                  />
                  <p className="text-xs text-black/50 mt-1">Only these centers will be used for offline mode allotment</p>
                </div>

                <Divider children="System Settings (Admin Controlled)" />

                <div className="space-y-3 text-sm">
                  <p className="text-black/60">These settings are controlled via System Settings (no code changes):</p>
                  <div className="space-y-3 bg-white p-4 rounded-xl border border-slate-200">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-mono text-xs text-black/50">admission.center_allotment.offline_mode</span>
                        <div className="flex items-center gap-2 mt-0.5">
                          <Badge variant={allotmentOptions.examMode === 'offline' ? 'success' : 'default'}>
                            {allotmentOptions.examMode === 'offline' ? 'Enabled' : 'Disabled'}
                          </Badge>
                        </div>
                      </div>
                      <ToggleSwitch
                        checked={allotmentOptions.examMode === 'offline'}
                        onChange={(val) => {
                          setAllotmentOptions({ ...allotmentOptions, examMode: val ? 'offline' : 'online' });
                          handleSettingsUpdate('admission.center_allotment.offline_mode', val);
                        }}
                      />
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <div>
                        <span className="font-mono text-xs text-black/50">admission.center_allotment.strategy</span>
                        <div className="mt-0.5">
                          <Badge variant="info">{allotmentOptions.strategy}</Badge>
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSettingsUpdate('admission.center_allotment.strategy', allotmentOptions.strategy)}
                      >
                        Sync Strategy
                      </Button>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <div className="min-w-0 pr-3">
                        <span className="font-mono text-xs text-black/50">admission.center_allotment.offline_centers</span>
                        <div className="mt-0.5 flex items-center gap-2">
                          <Badge variant={allotmentOptions.offlineModeCenters ? 'success' : 'default'}>
                            {allotmentOptions.offlineModeCenters ? 'Configured' : 'Not Set'}
                          </Badge>
                          <span className="text-xs text-black/60 truncate max-w-xs">{allotmentOptions.offlineModeCenters || 'All centers'}</span>
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSettingsUpdate('admission.center_allotment.offline_centers', allotmentOptions.offlineModeCenters.split(',').map(s => s.trim()).filter(Boolean))}
                      >
                        Sync Centers
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </Card>

            {/* Actions & Preview */}
            <Card>
              <h3 className="text-lg font-bold text-black mb-4">Run Allotment</h3>

              <div className="space-y-4 mb-6">
                <Button
                  onClick={handlePreviewAllotment}
                  variant="secondary"
                  size="lg"
                  className="w-full"
                  disabled={previewing || !selectedExamId}
                >
                  {previewing ? 'Generating Preview...' : 'Preview Allotment (Dry Run)'}
                </Button>

                <Button
                  onClick={handleRunAllotment}
                  variant="primary"
                  size="lg"
                  className="w-full"
                  disabled={allotting || !selectedExamId}
                >
                  {allotting ? 'Running Allotment...' : 'Run Actual Allotment & Generate Admit Cards'}
                </Button>
              </div>

              {allotmentPreview && (
                <Alert variant="info" className="mb-4">
                  <strong>Preview Result:</strong> {allotmentPreview.allotted} would be allotted, {allotmentPreview.failed} would fail.
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm text-blue-600 hover:underline">View Details</summary>
                    <pre className="mt-2 p-3 bg-white rounded text-xs overflow-x-auto max-h-48">{JSON.stringify(allotmentPreview.details.slice(0, 10), null, 2)}</pre>
                  </details>
                </Alert>
              )}

              {allotmentResult && (
                <Alert variant={allotmentResult.failed > 0 ? 'warning' : 'success'} className="mb-4">
                  <strong>Allotment Complete:</strong> {allotmentResult.allotted} students allotted, {allotmentResult.failed} failed.
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm text-blue-600 hover:underline">View Details</summary>
                    <pre className="mt-2 p-3 bg-white rounded text-xs overflow-x-auto max-h-48">{JSON.stringify(allotmentResult.details.slice(0, 10), null, 2)}</pre>
                  </details>
                </Alert>
              )}

              <Divider children="Quick Stats" />
              <div className="grid grid-cols-2 gap-4 text-center">
                <div className="p-4 bg-white rounded-xl">
                  <p className="text-2xl font-black text-black">{centers.length}</p>
                  <p className="text-xs text-black/50">Total Centers</p>
                </div>
                <div className="p-4 bg-white rounded-xl">
                  <p className="text-2xl font-black text-black">{centers.reduce((sum, c) => sum + c.total_capacity, 0)}</p>
                  <p className="text-xs text-black/50">Total Capacity</p>
                </div>
                <div className="p-4 bg-white rounded-xl">
                  <p className="text-2xl font-black text-black">{centers.reduce((sum, c) => sum + c.allocated_capacity, 0)}</p>
                  <p className="text-xs text-black/50">Allocated Seats</p>
                </div>
                <div className="p-4 bg-white rounded-xl">
                  <p className="text-2xl font-black text-black">{shifts.length}</p>
                  <p className="text-xs text-black/50">Total Shifts</p>
                </div>
              </div>
            </Card>
          </div>
        </div>
        )}

      {/* Center Modal */}
      <Modal
        isOpen={showCenterModal}
        onClose={() => { setShowCenterModal(false); setEditingCenter(null); setCenterForm({}); }}
        title={editingCenter ? 'Edit Test Center' : 'Create Test Center'}
        size="xl"
      >
        <div className="space-y-4 max-h-[70vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-4">
            <Input label="Center Code" value={centerForm.code || ''} onChange={(e) => setCenterForm({...centerForm, code: e.target.value.toUpperCase()})} placeholder="e.g., PATNA01" required />
            <Input label="Exam ID" value={selectedExamId} disabled />
          </div>
          <Input label="Center Name" value={centerForm.name || ''} onChange={(e) => setCenterForm({...centerForm, name: e.target.value})} placeholder="e.g., Patna College Center" required />
          <div className="grid grid-cols-3 gap-4">
            <Input label="City" value={centerForm.city || ''} onChange={(e) => setCenterForm({...centerForm, city: e.target.value})} placeholder="Patna" required />
            <Input label="State" value={centerForm.state || 'Bihar'} onChange={(e) => setCenterForm({...centerForm, state: e.target.value})} placeholder="Bihar" required />
            <Input label="Pincode" value={centerForm.pincode || ''} onChange={(e) => setCenterForm({...centerForm, pincode: e.target.value})} placeholder="800001" />
          </div>
          <Input label="Address Line 1" value={centerForm.address_line1 || ''} onChange={(e) => setCenterForm({...centerForm, address_line1: e.target.value})} placeholder="Building name, street" required />
          <Input label="Address Line 2" value={centerForm.address_line2 || ''} onChange={(e) => setCenterForm({...centerForm, address_line2: e.target.value})} placeholder="Area, landmark (optional)" />
          <div className="grid grid-cols-2 gap-4">
            <Input label="Total Capacity" type="number" value={centerForm.total_capacity || 300} onChange={(e) => setCenterForm({...centerForm, total_capacity: parseInt(e.target.value)})} min={1} required />
            <Input label="Computers Available" type="number" value={centerForm.computers_available || 300} onChange={(e) => setCenterForm({...centerForm, computers_available: parseInt(e.target.value)})} min={1} required />
          </div>
          <Textarea label="Facilities (JSON array)" value={JSON.stringify(centerForm.facilities || [], null, 2)} onChange={(e) => { try { setCenterForm({...centerForm, facilities: JSON.parse(e.target.value) }); } catch {} }} rows={3} placeholder='["CCTV", "Biometric", "Jammer", "AC"]' />
          <Divider children="Contact Information" />
          <div className="grid grid-cols-3 gap-4">
            <Input label="Contact Person" value={centerForm.contact_person || ''} onChange={(e) => setCenterForm({...centerForm, contact_person: e.target.value})} placeholder="Name of coordinator" />
            <Input label="Contact Phone" value={centerForm.contact_phone || ''} onChange={(e) => setCenterForm({...centerForm, contact_phone: e.target.value})} placeholder="+91-XXXXXXXXXX" />
            <Input label="Contact Email" type="email" value={centerForm.contact_email || ''} onChange={(e) => setCenterForm({...centerForm, contact_email: e.target.value})} placeholder="center@college.edu" />
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={centerForm.is_active} onChange={(e) => setCenterForm({...centerForm, is_active: e.target.checked})} className="rounded border-black/30" />
            <span>Active</span>
          </label>
          <div className="flex justify-end gap-3 pt-4 border-t border-black/20">
            <Button variant="ghost" onClick={() => { setShowCenterModal(false); setEditingCenter(null); setCenterForm({}); }}>Cancel</Button>
            <Button variant="primary" onClick={handleCenterSubmit} disabled={!selectedExamId}>{editingCenter ? 'Update' : 'Create'}</Button>
          </div>
        </div>
      </Modal>

      {/* Shift Modal */}
      <Modal
        isOpen={showShiftModal}
        onClose={() => { setShowShiftModal(false); setEditingShift(null); setShiftForm({}); }}
        title={editingShift ? 'Edit Exam Shift' : 'Create Exam Shift'}
        size="lg"
      >
        <div className="space-y-4 max-h-[70vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Test Center"
              value={shiftForm.exam_center_id || ''}
              onChange={(e) => setShiftForm({...shiftForm, exam_center_id: e.target.value})}
              options={centers.map(c => ({ value: c.id, label: `${c.code} - ${c.name}` }))}
              placeholder="Select center"
              required
            />
            <Input label="Exam ID" value={selectedExamId} disabled />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Shift Name"
              value={shiftForm.shift_name || 'Morning'}
              onChange={(e) => setShiftForm({...shiftForm, shift_name: e.target.value})}
              options={[
                { value: 'Morning', label: 'Morning' },
                { value: 'Afternoon', label: 'Afternoon' },
                { value: 'Evening', label: 'Evening' },
              ]}
              required
            />
            <Input label="Shift Date" type="date" value={shiftForm.shift_date || new Date().toISOString().split('T')[0]} onChange={(e) => setShiftForm({...shiftForm, shift_date: e.target.value})} required />
          </div>
          <div className="grid grid-cols-4 gap-3">
            <Input label="Start Time" type="time" value={shiftForm.start_time || '09:00'} onChange={(e) => setShiftForm({...shiftForm, start_time: e.target.value})} required />
            <Input label="End Time" type="time" value={shiftForm.end_time || '12:00'} onChange={(e) => setShiftForm({...shiftForm, end_time: e.target.value})} required />
            <Input label="Reporting Time" type="time" value={shiftForm.reporting_time || '08:00'} onChange={(e) => setShiftForm({...shiftForm, reporting_time: e.target.value})} required />
            <Input label="Gate Closing" type="time" value={shiftForm.gate_closing_time || '08:45'} onChange={(e) => setShiftForm({...shiftForm, gate_closing_time: e.target.value})} required />
          </div>
          <Input label="Capacity" type="number" value={shiftForm.capacity || 300} onChange={(e) => setShiftForm({...shiftForm, capacity: parseInt(e.target.value)})} min={1} required />
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={shiftForm.is_active} onChange={(e) => setShiftForm({...shiftForm, is_active: e.target.checked})} className="rounded border-black/30" />
            <span>Active</span>
          </label>
          <div className="flex justify-end gap-3 pt-4 border-t border-black/20">
            <Button variant="ghost" onClick={() => { setShowShiftModal(false); setEditingShift(null); setShiftForm({}); }}>Cancel</Button>
            <Button variant="primary" onClick={handleShiftSubmit}>{editingShift ? 'Update' : 'Create'}</Button>
          </div>
        </div>
      </Modal>
    </Container>
  );
}