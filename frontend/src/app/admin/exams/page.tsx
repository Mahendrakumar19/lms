'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Plus,
  Trash2,
  Upload,
  FileText,
  ExternalLink,
  Check,
  ShieldCheck,
} from 'lucide-react';
import { adminApi } from '@/services/api';
import {
  Container,
  Card,
  Badge,
  Button,
  Input,
  Select,
  Textarea,
  Modal,
  Alert,
  LoadingState,
  PageHeader,
} from '@/components/ui/design-system';

const API_BASE = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api';

export default function AdminExamsPage() {
  const [exams, setExams] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create Exam Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: '',
    type: 'exam',
    duration: '180 mins',
    price: 0,
    description: '',
    isPublished: true,
  });

  // Question Extractor Modal
  const [extractOpen, setExtractOpen] = useState(false);
  const [rawText, setRawText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [extracted, setExtracted] = useState<any[]>([]);
  const [extracting, setExtracting] = useState(false);
  const [targetQuizId, setTargetQuizId] = useState('');
  const [shuffleSet, setShuffleSet] = useState(false);

  useEffect(() => {
    loadExams();
  }, []);

  const loadExams = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getCourses();
      const list = Array.isArray(res?.data) ? res.data.filter((c: any) => c.type !== 'course') : [];
      setExams(list);
    } catch (e: any) {
      setError(e.message || 'Failed to load exams');
    } finally {
      setLoading(false);
    }
  };

  const notify = (msg: string) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(null), 3500);
  };

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const slug = form.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      await adminApi.createCourse({
        ...form,
        slug: `${slug}-${Date.now().toString(36)}`,
      });
      setCreateOpen(false);
      setForm({ title: '', type: 'exam', duration: '180 mins', price: 0, description: '', isPublished: true });
      notify('Exam created successfully');
      await loadExams();
    } catch (e: any) {
      setError(e.message || 'Failed to create exam');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExam = async (id: string, title: string) => {
    if (!confirm(`Delete exam "${title}"?`)) return;
    try {
      await adminApi.deleteCourse(id);
      notify(`Deleted "${title}"`);
      await loadExams();
    } catch (e: any) {
      setError(e.message || 'Failed to delete exam');
    }
  };

  const handleExtract = async () => {
    setExtracting(true);
    setError(null);
    try {
      const token = localStorage.getItem('token');
      let res: Response;
      if (selectedFile) {
        const fd = new FormData();
        fd.append('file', selectedFile);
        res = await fetch(`${API_BASE}/exams/extract-questions`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: fd,
        });
      } else {
        res = await fetch(`${API_BASE}/exams/extract-questions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ text: rawText }),
        });
      }
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Extraction failed');
      setExtracted(data.data?.questions || []);
      notify(`Extracted ${data.data?.totalExtracted || 0} questions`);
    } catch (e: any) {
      setError(e.message || 'Failed to extract questions');
    } finally {
      setExtracting(false);
    }
  };

  const handleImportSet = async () => {
    if (!targetQuizId.trim() || extracted.length === 0) {
      setError('Enter a target Quiz ID and extract questions first');
      return;
    }
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/exams/import-set`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          quizId: targetQuizId.trim(),
          questions: extracted,
          shuffle: shuffleSet,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Import failed');
      notify(data.message || 'Questions imported');
      setExtractOpen(false);
      setExtracted([]);
      setRawText('');
      setSelectedFile(null);
    } catch (e: any) {
      setError(e.message || 'Failed to import set');
    }
  };

  if (loading) {
    return (
      <Container>
        <LoadingState message="Loading isolated exams..." />
      </Container>
    );
  }

  return (
    <Container>
      <PageHeader
        title="Exam Conduct & Question Sets"
        description="Create and manage isolated exams, entrance tests, and extract question sets from files."
        action={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setExtractOpen(true)}>
              <Upload className="w-4 h-4 mr-1.5" />
              Extract Questions
            </Button>
            <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="w-4 h-4 mr-1.5" />
              New Exam
            </Button>
          </div>
        }
      />

      {error && <Alert variant="danger" className="mb-4">{error}</Alert>}
      {success && <Alert variant="success" className="mb-4">{success}</Alert>}

      {exams.length === 0 ? (
        <Card className="p-12 text-center">
          <ShieldCheck className="w-10 h-10 text-blue-600 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-800 mb-1">No exams created yet</p>
          <p className="text-xs text-slate-500 mb-4">
            Create your first isolated exam or entrance test to configure test centers, invigilators, and question sets.
          </p>
          <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4 mr-1.5" />
            Create First Exam
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {exams.map((exam) => (
            <Card key={exam.id} className="p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <Badge variant="info">{exam.type}</Badge>
                  <Badge variant={exam.isPublished ? 'success' : 'default'}>
                    {exam.isPublished ? 'Published' : 'Draft'}
                  </Badge>
                </div>
                <h3 className="text-base font-bold text-slate-900 mb-1">{exam.title}</h3>
                <p className="text-xs text-slate-500 line-clamp-2 mb-3">{exam.description || 'No description'}</p>
                <div className="text-xs text-slate-600 flex items-center justify-between">
                  <span>Duration: {exam.duration || 'N/A'}</span>
                  <span className="font-semibold text-slate-900">
                    {exam.price > 0 ? `₹${exam.price}` : 'Free'}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-slate-100">
                <Link
                  href={`/admin/courses/${exam.id}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Manage Exam
                </Link>
                <button
                  onClick={() => handleDeleteExam(exam.id, exam.title)}
                  className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                  title="Delete Exam"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Create Exam Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create New Isolated Exam">
        <form onSubmit={handleCreateExam} className="space-y-4">
          <Input
            label="Exam Name *"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="e.g. All India Mock Test 2026"
            required
          />
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Exam Type"
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value })}
              options={[
                { value: 'exam', label: 'Exam' },
                { value: 'entrance_exam', label: 'Entrance Exam' },
                { value: 'test_series', label: 'Test Series' },
              ]}
            />
            <Input
              label="Duration"
              value={form.duration}
              onChange={(e) => setForm({ ...form, duration: e.target.value })}
            />
          </div>
          <Input
            label="Fee (₹)"
            type="number"
            value={form.price}
            onChange={(e) => setForm({ ...form, price: parseFloat(e.target.value) || 0 })}
          />
          <Textarea
            label="Description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Creating...' : 'Create Exam'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Extract Questions Modal */}
      <Modal open={extractOpen} onClose={() => setExtractOpen(false)} title="Extract Questions & Create Set">
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Upload Question File (.pdf, .docx, .txt, .csv, .json)
            </label>
            <input
              type="file"
              accept=".txt,.csv,.json,.md,.pdf,.docx"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-blue-50 file:text-blue-700 file:font-semibold"
            />
          </div>

          <Textarea
            label="Or Paste Questions Text (1. Question / A) ... / Answer: A)"
            rows={5}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={'1. What is the capital of India?\nA) Mumbai\nB) New Delhi\nC) Kolkata\nD) Chennai\nAnswer: B'}
          />

          <div className="flex justify-end">
            <Button type="button" variant="primary" size="sm" onClick={handleExtract} disabled={extracting}>
              <FileText className="w-4 h-4 mr-1.5" />
              {extracting ? 'Extracting...' : 'Extract & Map Answers'}
            </Button>
          </div>

          {extracted.length > 0 && (
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                  <Check className="w-4 h-4" />
                  {extracted.length} Questions Extracted
                </span>
                <label className="flex items-center gap-1.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={shuffleSet}
                    onChange={(e) => setShuffleSet(e.target.checked)}
                  />
                  Shuffle Set
                </label>
              </div>
              <Input
                label="Target Quiz ID"
                value={targetQuizId}
                onChange={(e) => setTargetQuizId(e.target.value)}
                placeholder="Enter Quiz ID to import into"
              />
              <Button type="button" variant="primary" size="sm" onClick={handleImportSet}>
                Import {extracted.length} Questions
              </Button>
            </div>
          )}
        </div>
      </Modal>
    </Container>
  );
}
