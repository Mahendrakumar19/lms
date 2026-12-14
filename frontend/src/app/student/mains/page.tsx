'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { lmsApi } from '@/services/api';

export default function StudentMainsPage() {
  const [tests, setTests] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [selectedTest, setSelectedTest] = useState<any>(null);
  const [copyUrl, setCopyUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadMainsData();
  }, []);

  const loadMainsData = async () => {
    try {
      const [testsRes, subsRes] = await Promise.all([
        lmsApi.getMainsTests(),
        lmsApi.getMyMainsSubmissions()
      ]);
      if (testsRes.data) setTests(testsRes.data);
      if (subsRes.data) setSubmissions(subsRes.data);
    } catch (e) {
      console.error('Failed to load mains assessments', e);
    } finally {
      setLoading(false);
    }
  };

  const handleCopySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTest || !copyUrl) return;

    setSubmitting(true);
    try {
      const res = await lmsApi.submitMainsCopy(selectedTest.id, copyUrl, notes);
      if (res.success) {
        alert('Answer Copy submitted successfully for faculty evaluation!');
        setCopyUrl('');
        setNotes('');
        setSelectedTest(null);
        loadMainsData();
      }
    } catch (e: any) {
      alert(e.message || 'Submission error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-black flex flex-col">
      <header className="border-b border-black/20 bg-white/80 px-6 h-16 flex items-center justify-between shadow-sm">
        <Link href="/student/dashboard" className="text-xs font-semibold text-black/50 hover:text-black transition-colors">
          &larr; Back to Dashboard
        </Link>
        <span className="text-xs font-bold text-amber-600 uppercase tracking-wider">Mains & Descriptive Submissions</span>
      </header>

      <main className="max-w-7xl w-full mx-auto px-6 py-8 flex-1 space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Active Tests */}
          <div className="space-y-4">
            <h2 className="text-base font-bold text-black">Available Mains Question Papers</h2>
            {loading ? (
              <div className="p-8 text-center text-xs text-black/50">Loading tests...</div>
            ) : tests.length === 0 ? (
              <div className="p-8 text-center text-xs text-black/50 bg-white rounded-2xl border border-black/20">
                No active descriptive assignments right now.
              </div>
            ) : (
              tests.map((t, idx) => (
                <div key={idx} className="p-5 rounded-2xl bg-white border border-black/20 flex justify-between items-center text-xs hover:border-blue-300 hover:shadow-md transition-all shadow-sm">
                  <div>
                    <h3 className="font-bold text-black text-sm">{t.title}</h3>
                    <p className="text-black/60 mt-1">{t.description}</p>
                    <span className="text-[10px] text-black/50 block mt-2">Max Score: {t.maxScore || 100}</span>
                  </div>
                  <button
                    onClick={() => setSelectedTest(t)}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold transition-colors"
                  >
                    Submit Copy
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Submission / Evaluation Drawer */}
          <div className="space-y-4">
            <h2 className="text-base font-bold text-black">
              {selectedTest ? `Submit: ${selectedTest.title}` : 'My Past Submissions & Grades'}
            </h2>

            {selectedTest ? (
              <form onSubmit={handleCopySubmit} className="p-6 rounded-2xl bg-white border border-black/20 space-y-4 text-xs shadow-sm">
                <div>
                  <label className="block text-black/50 font-semibold mb-1">Answer Copy PDF / Cloud Link</label>
                  <input
                    type="url"
                    required
                    value={copyUrl}
                    onChange={(e) => setCopyUrl(e.target.value)}
                    placeholder="https://drive.google.com/... or uploaded PDF URL"
                    className="w-full px-4 py-2.5 rounded-xl bg-white border border-black/30 text-black"
                  />
                </div>
                <div>
                  <label className="block text-black/50 font-semibold mb-1">Notes / Clarifications for Faculty</label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Attempted Section A and Section B..."
                    className="w-full px-4 py-2.5 rounded-xl bg-white border border-black/30 text-black"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-bold text-white transition-colors disabled:opacity-50"
                  >
                    {submitting ? 'Submitting...' : 'Upload for Evaluation'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTest(null)}
                    className="px-4 py-2.5 rounded-xl bg-black/20 text-black/60 hover:bg-black/30 hover:text-black"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="divide-y divide-slate-200 bg-white border border-black/20 rounded-2xl overflow-hidden text-xs shadow-sm">
                {submissions.length === 0 ? (
                  <div className="p-8 text-center text-black/50">You haven't submitted any answer copies yet.</div>
                ) : (
                  submissions.map((sub, idx) => (
                    <div key={idx} className="p-4 flex justify-between items-center">
                      <div>
                        <span className="font-bold text-black">{sub.testTitle || 'Mains Exam'}</span>
                        <div className="text-[11px] text-black/50 mt-1">Status: <span className="text-amber-600 font-medium">{sub.status}</span></div>
                        {sub.feedback && <p className="text-[11px] text-black/60 mt-2 bg-white p-2 rounded-lg">Feedback: {sub.feedback}</p>}
                      </div>
                      <div className="text-right">
                        <span className="font-mono text-sm font-bold text-emerald-600">{sub.grade || 'Pending'}</span>
                        {sub.evaluatedCopyUrl && (
                          <a
                            href={sub.evaluatedCopyUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="block text-[11px] text-blue-600 hover:underline mt-1"
                          >
                            View Checked Copy &rarr;
                          </a>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
