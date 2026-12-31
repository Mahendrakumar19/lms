'use client';

import { useState, useEffect } from 'react';
import { API_URL, lmsApi, fetchWithAuth } from '@/services/api';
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
} from '@/components/ui/design-system';

interface SebConfig {
  id: string;
  name: string;
  exam_id: string | null;
  center_code: string | null;
  config: any;
  allow_reload: boolean;
  allow_quit: boolean;
  quit_password_hash: string | null;
  browser_exam_key: string | null;
  allowed_domains: string[];
  blocked_urls: string[];
  require_camera: boolean;
  require_mic: boolean;
  force_fullscreen: boolean;
  disable_dev_tools: boolean;
  disable_print_screen: boolean;
  disable_clipboard: boolean;
  disable_task_switcher: boolean;
  proxy_config: any;
  valid_from: string | null;
  valid_until: string | null;
  is_active: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface QuestionPaper {
  id: string;
  exam_id: string;
  version: number;
  encrypted_questions: string;
  encryption_alg: string;
  encryption_key_id: string;
  iv: string;
  auth_tag: string;
  content_hash: string;
  decryptable_after: string | null;
  decryptable_until: string | null;
  is_active: boolean;
  created_by: string;
  created_at: string;
  activated_at: string | null;
}

interface ProctorLog {
  id: string;
  attempt_id: string;
  event_type: string;
  severity: string;
  message: string;
  violation_count_at_event: number;
  time_elapsed_seconds: number;
  chain_hash: string;
  previous_hash: string | null;
  is_valid: boolean | null;
  created_at: string;
}

interface ExamSession {
  id: string;
  attempt_id: string;
  fingerprint_hash: string;
  seb_client_hash: string | null;
  ip_address: string;
  ip_country: string | null;
  is_vpn: boolean;
  status: string;
  violation_count: number;
  warning_count: number;
  started_at: string;
  last_event_at: string | null;
  ended_at: string | null;
}

type ActiveTab = 'seb' | 'papers' | 'proctor-logs' | 'sessions' | 'verify';

export default function AdminExamSecurityPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('seb');
  const handleTabChange = (key: string) => setActiveTab(key as ActiveTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // SEB Configs
  const [sebConfigs, setSebConfigs] = useState<SebConfig[]>([]);
  const [showSebModal, setShowSebModal] = useState(false);
  const [editingSeb, setEditingSeb] = useState<SebConfig | null>(null);
  const [sebForm, setSebForm] = useState<Partial<SebConfig>>({});

  // Question Papers
  const [questionPapers, setQuestionPapers] = useState<QuestionPaper[]>([]);
  const [showPaperModal, setShowPaperModal] = useState(false);
  const [paperForm, setPaperForm] = useState({
    examId: '',
    version: 1,
    questions: [] as any[],
    decryptableAfter: '',
    decryptableUntil: '',
  });
  const [paperLoading, setPaperLoading] = useState(false);

  // Proctor Logs
  const [proctorLogs, setProctorLogs] = useState<ProctorLog[]>([]);
  const [selectedAttemptId, setSelectedAttemptId] = useState<string>('');
  const [verificationResult, setVerificationResult] = useState<any>(null);
  const [verifying, setVerifying] = useState(false);

  // Sessions
  const [sessions, setSessions] = useState<ExamSession[]>([]);

  useEffect(() => {
    loadTabData();
  }, [activeTab]);

  const loadTabData = async () => {
    setLoading(true);
    setError(null);
    try {
      switch (activeTab) {
        case 'seb':
          await loadSebConfigs();
          break;
        case 'papers':
          await loadQuestionPapers();
          break;
        case 'proctor-logs':
          if (selectedAttemptId) await loadProctorLogs();
          break;
        case 'sessions':
          await loadSessions();
          break;
        case 'verify':
          if (selectedAttemptId) await verifyChain();
          break;
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const loadSebConfigs = async () => {
    const res = await fetch(`${API_URL}/admin/exam-security/seb-configs`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
    });
    const data = await res.json();
    if (data.success) setSebConfigs(data.data);
  };

  const loadQuestionPapers = async () => {
    // We need an examId - for now show all via a general endpoint
    // Using the admin exam security route
    const res = await fetch(`${API_URL}/admin/exam-security/question-papers`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
    });
    const data = await res.json();
    if (data.success) setQuestionPapers(data.data);
  };

  const loadProctorLogs = async () => {
    if (!selectedAttemptId) return;
    const res = await fetch(`${API_URL}/admin/exam-security/proctor-logs/${selectedAttemptId}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
    });
    const data = await res.json();
    if (data.success) setProctorLogs(data.data);
  };

  const loadSessions = async () => {
    const res = await fetch(`${API_URL}/admin/exam-security/sessions`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
    });
    const data = await res.json();
    if (data.success) setSessions(data.data);
  };

  const verifyChain = async () => {
    if (!selectedAttemptId) return;
    setVerifying(true);
    try {
      const res = await fetch(`${API_URL}/admin/exam-security/proctor-logs/${selectedAttemptId}/verify`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await res.json();
      if (data.success) setVerificationResult(data.data);
    } finally {
      setVerifying(false);
    }
  };

  // SEB Config handlers
  const handleSebSubmit = async () => {
    const url = editingSeb ? `${API_URL}/admin/exam-security/seb-configs/${editingSeb.id}` : `${API_URL}/admin/exam-security/seb-configs`;
    const method = editingSeb ? 'PUT' : 'POST';
    try {
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({
          name: sebForm.name,
          examId: sebForm.exam_id || undefined,
          centerCode: sebForm.center_code || undefined,
          browserExamKey: sebForm.browser_exam_key || undefined,
          allowedDomains: sebForm.allowed_domains,
          blockedUrls: sebForm.blocked_urls,
          requireCamera: sebForm.require_camera,
          requireMic: sebForm.require_mic,
          forceFullscreen: sebForm.force_fullscreen,
          disableDevTools: sebForm.disable_dev_tools,
          disablePrintScreen: sebForm.disable_print_screen,
          disableClipboard: sebForm.disable_clipboard,
          disableTaskSwitcher: sebForm.disable_task_switcher,
          allowReload: sebForm.allow_reload,
          allowQuit: sebForm.allow_quit,
          validFrom: sebForm.valid_from || undefined,
          validUntil: sebForm.valid_until || undefined,
          isActive: sebForm.is_active,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setShowSebModal(false);
        setEditingSeb(null);
        setSebForm({});
        loadSebConfigs();
      } else {
        alert(data.error || 'Failed to save');
      }
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleDeleteSeb = async (id: string) => {
    if (!confirm('Delete this SEB configuration?')) return;
    try {
      const res = await fetch(`${API_URL}/admin/exam-security/seb-configs/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await res.json();
      if (data.success) loadSebConfigs();
    } catch (e: any) {
      alert(e.message);
    }
  };

  const openCreateSeb = () => {
    setEditingSeb(null);
    setSebForm({
      name: '',
      exam_id: '',
      center_code: '',
      config: {},
      allow_reload: false,
      allow_quit: false,
      browser_exam_key: '',
      allowed_domains: ['localhost', '127.0.0.1'],
      blocked_urls: ['*'],
      require_camera: true,
      require_mic: false,
      force_fullscreen: true,
      disable_dev_tools: true,
      disable_print_screen: true,
      disable_clipboard: true,
      disable_task_switcher: true,
      is_active: true,
    });
    setShowSebModal(true);
  };

  const openEditSeb = (config: SebConfig) => {
    setEditingSeb(config);
    setSebForm(config);
    setShowSebModal(true);
  };

  // Question Paper handlers
  const handlePaperSubmit = async () => {
    setPaperLoading(true);
    try {
      const res = await fetch(`${API_URL}/admin/exam-security/question-papers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify(paperForm),
      });
      const data = await res.json();
      if (data.success) {
        setShowPaperModal(false);
        setPaperForm({ examId: '', version: 1, questions: [], decryptableAfter: '', decryptableUntil: '' });
        loadQuestionPapers();
      } else {
        alert(data.error || 'Failed to create question paper');
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      setPaperLoading(false);
    }
  };

  const handleActivatePaper = async (id: string) => {
    try {
      const res = await fetch(`${API_URL}/admin/exam-security/question-papers/${id}/activate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await res.json();
      if (data.success) loadQuestionPapers();
    } catch (e: any) {
      alert(e.message);
    }
  };

  if (loading) {
    return <Container><LoadingState message="Loading exam security..." size="lg" /></Container>;
  }

  const tabs: { key: ActiveTab; label: string; icon: string }[] = [
    { key: 'seb', label: 'SEB Configs', icon: '🔒' },
    { key: 'papers', label: 'Question Papers', icon: '📄' },
    { key: 'proctor-logs', label: 'Proctor Logs', icon: '📋' },
    { key: 'sessions', label: 'Exam Sessions', icon: '🖥️' },
    { key: 'verify', label: 'Verify Chain', icon: '🔗' },
  ];

  return (
    <Container size="xl">
      <PageHeader
        title="Exam Security Management"
        description="Manage Safe Exam Browser configs, encrypted question papers, proctoring logs, and session bindings"
      />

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

        {/* SEB Configs Tab */}
        {activeTab === 'seb' && (
        <div key="seb" className="mt-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-black">Safe Exam Browser Configurations</h3>
            <Button onClick={openCreateSeb} variant="primary" size="sm">+ New SEB Config</Button>
          </div>

          {sebConfigs.length === 0 ? (
            <EmptyState
              icon="🔒"
              title="No SEB Configurations"
              description="Create a SEB config to define browser restrictions for exams"
              action={<Button onClick={openCreateSeb} variant="primary">Create First Config</Button>}
            />
          ) : (
            <Table<SebConfig>
              columns={[
                { key: 'name', header: 'Name', render: (row) => <span className="font-medium">{row.name}</span> },
                { key: 'exam_id', header: 'Exam ID', render: (row) => <span className="text-sm font-mono text-black/60">{row.exam_id || 'Global'}</span> },
                { key: 'center_code', header: 'Center', render: (row) => <Badge variant="info" size="sm">{row.center_code || 'All'}</Badge> },
                { key: 'browser_exam_key', header: 'Browser Exam Key', render: (row) => <span>{row.browser_exam_key ? 'Configured' : 'Missing'}</span> },
                { key: 'require_camera', header: 'Camera', render: (row) => <Badge variant={row.require_camera ? 'success' : 'danger'} size="sm" dot>{row.require_camera ? 'Required' : 'Optional'}</Badge> },
                { key: 'force_fullscreen', header: 'Fullscreen', render: (row) => <Badge variant={row.force_fullscreen ? 'success' : 'warning'} size="sm" dot>{row.force_fullscreen ? 'Enforced' : 'Optional'}</Badge> },
                { key: 'is_active', header: 'Status', render: (row) => <Badge variant={row.is_active ? 'success' : 'default'} size="sm" dot>{row.is_active ? 'Active' : 'Inactive'}</Badge> },
                { key: 'created_at', header: 'Created', render: (row) => new Date(row.created_at).toLocaleDateString() },
                {
                  key: 'actions',
                  header: 'Actions',
                  width: '120px',
                  render: (row) => (
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="ghost" onClick={() => openEditSeb(row)}>Edit</Button>
                      <Button size="sm" variant="danger" onClick={() => handleDeleteSeb(row.id)}>Delete</Button>
                    </div>
                  )
                },
              ]}
              data={sebConfigs}
              keyExtractor={(row) => row.id}
              striped
              hoverable
            />
          )}
        </div>
        )}

        {/* Question Papers Tab */}
        {activeTab === 'papers' && (
        <div key="papers" className="mt-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-black">Encrypted Question Papers</h3>
            <Button onClick={() => setShowPaperModal(true)} variant="primary" size="sm" disabled={paperLoading}>
              {paperLoading ? 'Creating...' : '+ Create Question Paper'}
            </Button>
          </div>

          <Alert variant="info" className="mb-4">
            <strong>Encryption:</strong> Question papers are encrypted with AES-256-GCM at rest.
            Set <code className="px-1.5 py-0.5 bg-white rounded text-xs font-mono">decryptable_after</code>
            to control when the paper becomes decryptable (exam start time).
            Requires <code className="px-1.5 py-0.5 bg-white rounded text-xs font-mono">exam.security.question_encryption.enabled</code> = true and KMS Key ID configured.
          </Alert>

          {questionPapers.length === 0 ? (
            <EmptyState
              icon="📄"
              title="No Question Papers"
              description="Create encrypted question papers for secure exam delivery"
              action={<Button onClick={() => setShowPaperModal(true)} variant="primary">Create First Paper</Button>}
            />
          ) : (
            <Table<QuestionPaper>
              columns={[
                { key: 'exam_id', header: 'Exam ID', render: (row) => <span className="font-mono text-sm">{row.exam_id}</span> },
                { key: 'version', header: 'Version', render: (row) => <Badge variant="info" size="sm">v{row.version}</Badge> },
                { key: 'encryption_alg', header: 'Algorithm', render: (row) => <span className="font-mono text-xs">{row.encryption_alg}</span> },
                { key: 'is_active', header: 'Status', render: (row) => <Badge variant={row.is_active ? 'success' : 'default'} size="sm" dot>{row.is_active ? 'Active' : 'Draft'}</Badge> },
                { key: 'decryptable_after', header: 'Decryptable After', render: (row) => row.decryptable_after ? new Date(row.decryptable_after).toLocaleString() : 'Immediately' },
                { key: 'decryptable_until', header: 'Decryptable Until', render: (row) => row.decryptable_until ? new Date(row.decryptable_until).toLocaleString() : 'No expiry' },
                { key: 'created_at', header: 'Created', render: (row) => new Date(row.created_at).toLocaleString() },
                {
                  key: 'actions',
                  header: 'Actions',
                  width: '140px',
                  render: (row) => (
                    <div className="flex items-center gap-2">
                      {!row.is_active && (
                        <Button size="sm" variant="primary" onClick={() => handleActivatePaper(row.id)}>Activate</Button>
                      )}
                      <Badge variant="info" size="sm" className="whitespace-nowrap">{row.content_hash.substring(0, 16)}...</Badge>
                    </div>
                  )
                },
              ]}
              data={questionPapers}
              keyExtractor={(row) => row.id}
              striped
              hoverable
            />
          )}
        </div>
        )}

        {/* Proctor Logs Tab */}
        {activeTab === 'proctor-logs' && (
        <div key="proctor-logs" className="mt-6">
          <div className="flex flex-col sm:flex-row gap-4 mb-4">
            <Input
              placeholder="Enter Attempt ID to view proctor logs"
              value={selectedAttemptId}
              onChange={(e) => setSelectedAttemptId(e.target.value)}
              className="flex-1"
            />
            <Button onClick={loadProctorLogs} variant="primary" size="sm">Load Logs</Button>
          </div>

          {selectedAttemptId && proctorLogs.length === 0 && !loading ? (
            <EmptyState
              icon="📋"
              title="No Proctor Logs"
              description={`No proctoring events found for attempt ${selectedAttemptId}`}
            />
          ) : selectedAttemptId ? (
            <Table<ProctorLog>
              columns={[
                { key: 'created_at', header: 'Time', width: '160px', render: (row) => new Date(row.created_at).toLocaleString() },
                { key: 'time_elapsed_seconds', header: 'Elapsed', width: '80px', render: (row) => {
                  const m = Math.floor(row.time_elapsed_seconds / 60);
                  const s = row.time_elapsed_seconds % 60;
                  return `${m}:${s.toString().padStart(2, '0')}`;
                }},
                {
                  key: 'event_type',
                  header: 'Event',
                  width: '160px',
                  render: (row) => <Badge variant="info" size="sm">{row.event_type}</Badge>
                },
                {
                  key: 'severity',
                  header: 'Severity',
                  width: '90px',
                  render: (row) => <Badge variant={row.severity === 'critical' ? 'danger' : row.severity === 'warning' ? 'warning' : 'success'} size="sm">{row.severity}</Badge>
                },
                { key: 'message', header: 'Message', render: (row) => <span className="text-sm">{row.message}</span> },
                { key: 'violation_count_at_event', header: 'Violations', width: '90px', render: (row) => <Badge variant={row.violation_count_at_event > 0 ? 'danger' : 'success'} size="sm">{row.violation_count_at_event}</Badge> },
                {
                  key: 'is_valid',
                  header: 'Chain Valid',
                  width: '100px',
                  render: (row) => row.is_valid !== null ? (
                    <Badge variant={row.is_valid ? 'success' : 'danger'} size="sm" dot>
                      {row.is_valid ? 'Valid' : 'INVALID'}
                    </Badge>
                  ) : <span className="text-black/40 text-sm">Not verified</span>
                },
              ]}
              data={proctorLogs}
              keyExtractor={(row) => row.id}
              striped
              hoverable
            />
          ) : null}
        </div>
        )}

        {/* Sessions Tab */}
        {activeTab === 'sessions' && (
        <div key="sessions" className="mt-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-black">Exam Sessions (Device Binding)</h3>
            <Button onClick={loadSessions} variant="ghost" size="sm">Refresh</Button>
          </div>

          {sessions.length === 0 ? (
            <EmptyState
              icon="🖥️"
              title="No Exam Sessions"
              description="Exam sessions appear when students start proctored exams"
            />
          ) : (
            <Table<ExamSession>
              columns={[
                { key: 'attempt_id', header: 'Attempt ID', width: '200px', render: (row) => <span className="font-mono text-sm">{row.attempt_id}</span> },
                { key: 'fingerprint_hash', header: 'Device Fingerprint', width: '200px', render: (row) => <span className="font-mono text-xs">{row.fingerprint_hash.substring(0, 32)}...</span> },
                { key: 'ip_address', header: 'IP', width: '140px' },
                { key: 'ip_country', header: 'Country', width: '100px', render: (row) => row.ip_country || '—' },
                { key: 'is_vpn', header: 'VPN', width: '60px', render: (row) => <Badge variant={row.is_vpn ? 'danger' : 'success'} size="sm" dot>{row.is_vpn ? 'Yes' : 'No'}</Badge> },
                { key: 'status', header: 'Status', width: '120px', render: (row) => {
                  const colors: Record<string, 'primary' | 'danger' | 'success' | 'info' | 'warning' | 'default'> = {
                    IN_PROGRESS: 'success',
                    COMPLETED: 'info',
                    TERMINATED: 'danger',
                    EXPIRED: 'warning',
                  };
                  return <Badge variant={colors[row.status] || 'default'} size="sm">{row.status}</Badge>;
                }},
                { key: 'violation_count', header: 'Violations', width: '90px', render: (row) => <Badge variant={row.violation_count > 0 ? 'danger' : 'success'} size="sm">{row.violation_count}</Badge> },
                { key: 'started_at', header: 'Started', width: '160px', render: (row) => new Date(row.started_at).toLocaleString() },
                { key: 'ended_at', header: 'Ended', width: '160px', render: (row) => row.ended_at ? new Date(row.ended_at).toLocaleString() : '—' },
              ]}
              data={sessions}
              keyExtractor={(row) => row.id}
              striped
              hoverable
            />
          )}
        </div>
        )}

        {/* Verify Chain Tab */}
        {activeTab === 'verify' && (
        <div key="verify" className="mt-6">
          <div className="flex flex-col sm:flex-row gap-4 mb-4">
            <Input
              placeholder="Enter Attempt ID to verify audit chain"
              value={selectedAttemptId}
              onChange={(e) => setSelectedAttemptId(e.target.value)}
              className="flex-1"
            />
            <Button onClick={verifyChain} variant="primary" size="sm" disabled={verifying}>
              {verifying ? 'Verifying...' : 'Verify Chain'}
            </Button>
          </div>

          {verificationResult && (
            <Card className="mb-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-black">Chain Verification Result</h3>
                <Badge variant={verificationResult.allValid ? 'success' : 'danger'} size="lg" dot>
                  {verificationResult.allValid ? 'CHAIN VALID ✓' : 'CHAIN BROKEN ✗'}
                </Badge>
              </div>
              <div className="overflow-x-auto">
                <Table<any>
                  columns={[
                    { key: 'id', header: 'Log ID', width: '200px', render: (row) => <span className="font-mono text-xs">{row.id}</span> },
                    { key: 'event_type', header: 'Event', width: '140px' },
                    { key: 'chain_hash', header: 'Chain Hash', width: '250px', render: (row) => <span className="font-mono text-xs">{row.chain_hash}</span> },
                    { key: 'previous_hash', header: 'Previous Hash', width: '250px', render: (row) => <span className="font-mono text-xs">{row.previous_hash || 'GENESIS'}</span> },
                    {
                      key: 'is_valid',
                      header: 'Valid',
                      width: '80px',
                      render: (row) => <Badge variant={row.is_valid ? 'success' : 'danger'} size="sm" dot>{row.is_valid ? '✓' : '✗'}</Badge>
                    },
                  ]}
                  data={verificationResult.details}
                  keyExtractor={(row) => row.id}
                  striped
                  hoverable
                />
              </div>
            </Card>
          )}
        </div>
        )}

      {/* SEB Config Modal */}
      <Modal
        isOpen={showSebModal}
        onClose={() => { setShowSebModal(false); setEditingSeb(null); setSebForm({}); }}
        title={editingSeb ? 'Edit SEB Config' : 'Create SEB Config'}
        size="xl"
      >
        <div className="space-y-4 max-h-[70vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-4">
            <Input label="Name" value={sebForm.name || ''} onChange={(e) => setSebForm({...sebForm, name: e.target.value})} placeholder="e.g., B.Tech Entrance SEB" required />
            <Input label="Exam ID (optional)" value={sebForm.exam_id || ''} onChange={(e) => setSebForm({...sebForm, exam_id: e.target.value})} placeholder="UUID of specific exam" />
          </div>
          <Input label="Center Code (optional)" value={sebForm.center_code || ''} onChange={(e) => setSebForm({...sebForm, center_code: e.target.value})} placeholder="e.g., PATNA-01" />
          <Input label="Browser Exam Key" type="password" autoComplete="off" value={sebForm.browser_exam_key || ''}
            onChange={(e) => setSebForm({...sebForm, browser_exam_key: e.target.value})}
            helperText="Paste the 64-character key from the approved SEB configuration for this client build." />
          <Textarea label="Allowed Domains (JSON array)" value={JSON.stringify(sebForm.allowed_domains || [], null, 2)} onChange={(e) => { try { setSebForm({...sebForm, allowed_domains: JSON.parse(e.target.value) }); } catch {} }} rows={3} />
          <Textarea label="Blocked URLs (JSON array)" value={JSON.stringify(sebForm.blocked_urls || [], null, 2)} onChange={(e) => { try { setSebForm({...sebForm, blocked_urls: JSON.parse(e.target.value) }); } catch {} }} rows={3} />

          <Divider children="Browser Restrictions" />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <label className="flex items-center gap-2"><input type="checkbox" checked={sebForm.require_camera} onChange={(e) => setSebForm({...sebForm, require_camera: e.target.checked})} className="rounded border-neutral-300" /> Require Camera</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={sebForm.require_mic} onChange={(e) => setSebForm({...sebForm, require_mic: e.target.checked})} className="rounded border-neutral-300" /> Require Mic</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={sebForm.force_fullscreen} onChange={(e) => setSebForm({...sebForm, force_fullscreen: e.target.checked})} className="rounded border-neutral-300" /> Force Fullscreen</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={sebForm.disable_dev_tools} onChange={(e) => setSebForm({...sebForm, disable_dev_tools: e.target.checked})} className="rounded border-neutral-300" /> Disable DevTools</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={sebForm.disable_print_screen} onChange={(e) => setSebForm({...sebForm, disable_print_screen: e.target.checked})} className="rounded border-neutral-300" /> Disable PrintScreen</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={sebForm.disable_clipboard} onChange={(e) => setSebForm({...sebForm, disable_clipboard: e.target.checked})} className="rounded border-neutral-300" /> Disable Clipboard</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={sebForm.disable_task_switcher} onChange={(e) => setSebForm({...sebForm, disable_task_switcher: e.target.checked})} className="rounded border-neutral-300" /> Disable Task Switcher</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={sebForm.allow_reload} onChange={(e) => setSebForm({...sebForm, allow_reload: e.target.checked})} className="rounded border-neutral-300" /> Allow Reload</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={sebForm.allow_quit} onChange={(e) => setSebForm({...sebForm, allow_quit: e.target.checked})} className="rounded border-neutral-300" /> Allow Quit</label>
          </div>
          <Divider children="Validity" />
          <div className="grid grid-cols-2 gap-4">
            <Input label="Valid From" type="datetime-local" value={sebForm.valid_from ? new Date(sebForm.valid_from).toISOString().slice(0, 16) : ''} onChange={(e) => setSebForm({...sebForm, valid_from: e.target.value ? new Date(e.target.value).toISOString() : undefined})} />
            <Input label="Valid Until" type="datetime-local" value={sebForm.valid_until ? new Date(sebForm.valid_until).toISOString().slice(0, 16) : ''} onChange={(e) => setSebForm({...sebForm, valid_until: e.target.value ? new Date(e.target.value).toISOString() : undefined})} />
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={sebForm.is_active} onChange={(e) => setSebForm({...sebForm, is_active: e.target.checked})} className="rounded border-neutral-300" />
            <span>Active</span>
          </label>
          <div className="flex justify-end gap-3 pt-4 border-t border-neutral-200">
            <Button variant="ghost" onClick={() => { setShowSebModal(false); setEditingSeb(null); setSebForm({}); }}>Cancel</Button>
            <Button variant="primary" onClick={handleSebSubmit}>{editingSeb ? 'Update' : 'Create'}</Button>
          </div>
        </div>
      </Modal>

      {/* Question Paper Modal */}
      <Modal
        isOpen={showPaperModal}
        onClose={() => { setShowPaperModal(false); setPaperForm({ examId: '', version: 1, questions: [], decryptableAfter: '', decryptableUntil: '' }); }}
        title="Create Encrypted Question Paper"
        size="xl"
      >
        <div className="space-y-4 max-h-[70vh] overflow-y-auto">
          <Alert variant="info">
            <strong>Note:</strong> Questions are encrypted with AES-256-GCM at rest.
            The <code className="px-1.5 py-0.5 bg-white rounded text-xs font-mono">decryptable_after</code> timestamp controls when students can decrypt the paper.
            Ensure <code className="px-1.5 py-0.5 bg-white rounded text-xs font-mono">exam.security.question_encryption.enabled</code> is true in System Settings.
          </Alert>
          <div className="grid grid-cols-2 gap-4">
            <Input label="Exam ID" value={paperForm.examId} onChange={(e) => setPaperForm({...paperForm, examId: e.target.value})} placeholder="UUID of exam" required />
            <Input label="Version" type="number" value={paperForm.version} onChange={(e) => setPaperForm({...paperForm, version: parseInt(e.target.value)})} min={1} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input label="Decryptable After" type="datetime-local" value={paperForm.decryptableAfter} onChange={(e) => setPaperForm({...paperForm, decryptableAfter: e.target.value})} />
            <Input label="Decryptable Until" type="datetime-local" value={paperForm.decryptableUntil} onChange={(e) => setPaperForm({...paperForm, decryptableUntil: e.target.value})} />
          </div>
          <Textarea
            label="Questions (JSON Array)"
            value={JSON.stringify(paperForm.questions, null, 2)}
            onChange={(e) => {
              try {
                setPaperForm({...paperForm, questions: JSON.parse(e.target.value)});
              } catch {}
            }}
            rows={10}
            placeholder={JSON.stringify([
              {
                id: "q1",
                questionText: "What is the capital of Bihar?",
                type: "MCQ",
                options: ["Patna", "Gaya", "Muzaffarpur", "Bhagalpur"],
                correctAnswer: 0,
                explanation: "Patna is the capital city of Bihar",
                marks: 1,
                orderIndex: 0
              }
            ], null, 2)}
          />
          <div className="flex justify-end gap-3 pt-4 border-t border-neutral-200">
            <Button variant="ghost" onClick={() => { setShowPaperModal(false); setPaperForm({ examId: '', version: 1, questions: [], decryptableAfter: '', decryptableUntil: '' }); }}>Cancel</Button>
            <Button variant="primary" onClick={handlePaperSubmit} disabled={paperLoading}>{paperLoading ? 'Encrypting...' : 'Create & Encrypt'}</Button>
          </div>
        </div>
      </Modal>
    </Container>
  );
}
