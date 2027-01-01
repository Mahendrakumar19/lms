'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, BookOpen, CheckCircle2, Code2, Copy, MessageSquarePlus, Play, RotateCcw, Send, Star, StickyNote, XCircle } from 'lucide-react';
import { codingApi } from '@/services/api';

const MonacoEditor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => (
    <div className="flex flex-1 items-center justify-center bg-[#0D1323] font-mono text-xs text-slate-400">
      Loading Monaco Editor…
    </div>
  ),
});

function toMonacoLanguage(lang: string): string {
  switch (lang) {
    case 'javascript':
      return 'javascript';
    case 'typescript':
      return 'typescript';
    case 'python':
      return 'python';
    case 'cpp':
      return 'cpp';
    case 'c':
      return 'c';
    case 'java':
      return 'java';
    case 'go':
      return 'go';
    case 'rust':
      return 'rust';
    case 'csharp':
      return 'csharp';
    case 'kotlin':
      return 'kotlin';
    case 'php':
      return 'php';
    case 'ruby':
      return 'ruby';
    default:
      return 'plaintext';
  }
}

type LanguageOption = {
  id: string;
  label: string;
  available: boolean;
  runner: string;
  defaultTemplate: string;
};

const FALLBACK_LANGUAGES: LanguageOption[] = [
  { id: 'javascript', label: 'JavaScript (Node.js)', available: true, runner: 'local-sandbox', defaultTemplate: 'function solve(input) {\n  return null;\n}' },
  { id: 'python', label: 'Python 3', available: false, runner: 'unconfigured', defaultTemplate: 'def solve(data):\n    return None\n' },
  { id: 'cpp', label: 'C++ (GCC)', available: false, runner: 'unconfigured', defaultTemplate: '#include <iostream>\nusing namespace std;\nint main() { return 0; }\n' },
  { id: 'java', label: 'Java (OpenJDK)', available: false, runner: 'unconfigured', defaultTemplate: 'public class Main {\n    public static void main(String[] args) {}\n}\n' },
];

export default function CodingProblemIDEPage() {
  const params = useParams();
  const slug = typeof params?.slug === 'string' ? params.slug : '';

  const [problem, setProblem] = useState<any>(null);
  const [languages, setLanguages] = useState<LanguageOption[]>(FALLBACK_LANGUAGES);
  const [language, setLanguage] = useState<string>('javascript');
  const [code, setCode] = useState('');
  const [leftTab, setLeftTab] = useState<'statement' | 'editorial' | 'notes' | 'submissions'>('statement');
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [notes, setNotes] = useState('');
  const [fontSize, setFontSize] = useState(14);
  const [toast, setToast] = useState('');
  const [showFeedback, setShowFeedback] = useState(false);
  const [fbCategory, setFbCategory] = useState<'bug' | 'test-case' | 'feature' | 'ui'>('bug');
  const [fbMessage, setFbMessage] = useState('');
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState<any>(null);
  const [error, setError] = useState('');
  const runRef = useRef<() => void>(() => {});

  useEffect(() => {
    codingApi.getLanguages()
      .then((res) => {
        if (Array.isArray(res?.data) && res.data.length > 0) setLanguages(res.data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!slug) return;
    codingApi.getProblem(slug)
      .then((res) => {
        setProblem(res.data);
        setCode(res.data?.starterCode?.javascript || '// Write function solve(input) here\n');
      })
      .catch((err) => setError(err?.message || 'Problem not found.'));
    codingApi.getMyMeta()
      .then((res) => {
        const match = (res?.data || []).find((m: any) => m.slug === slug);
        if (match) {
          setIsBookmarked(Boolean(match.isBookmarked));
          setNotes(match.notes || '');
        }
      })
      .catch(() => {});
  }, [slug]);

  useEffect(() => {
    if (leftTab === 'submissions') {
      void codingApi.getMySubmissions().then((r) => setSubmissions(r?.data || [])).catch(() => {});
    }
  }, [leftTab]);

  async function execute(mode: 'run' | 'submit') {
    setRunning(true);
    setError('');
    setOutput(null);
    try {
      const res = await codingApi.runCode({ slug, language, code, mode });
      setOutput(res.data);
      if (mode === 'submit') {
        void codingApi.getMySubmissions().then((r) => setSubmissions(r?.data || [])).catch(() => {});
      }
    } catch (err: any) {
      setError(err?.message || 'Execution failed. Sign in to run & submit code.');
    } finally {
      setRunning(false);
    }
  }

  useEffect(() => {
    runRef.current = () => void execute('run');
  });

  if (!problem && !error) {
    return <div className="flex min-h-screen items-center justify-center bg-[#0B1120] text-slate-300 text-sm">Loading IDE…</div>;
  }

  return (
    <div className="flex h-screen flex-col bg-[#0B1120] text-slate-100">
      {/* Top IDE Toolbar */}
      <header className="flex h-14 items-center justify-between border-b border-slate-800 bg-[#0F172A] px-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/coding" className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800">
            <ArrowLeft className="size-3.5" /> Problems
          </Link>
          <Code2 className="size-4 text-sky-400" />
          <h1 className="truncate text-sm font-bold text-white">{problem?.title || slug}</h1>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={language}
            onChange={(e) => {
              const next = e.target.value;
              setLanguage(next);
              const meta = languages.find((l) => l.id === next);
              const starter = problem?.starterCode?.[next];
              if (starter && !starter.includes('Requires external runner')) {
                setCode(starter);
              } else if (meta?.defaultTemplate) {
                setCode(meta.defaultTemplate);
              }
            }}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200"
          >
            {languages.map((lang) => (
              <option key={lang.id} value={lang.id}>
                {lang.label} {lang.available ? '(Live)' : '(Runner Setup)'}
              </option>
            ))}
          </select>
          <button
            type="button"
            title="Bookmark for revision"
            onClick={async () => {
              const next = !isBookmarked;
              setIsBookmarked(next);
              try {
                await codingApi.saveMeta(slug, { isBookmarked: next });
                setToast(next ? 'Saved for revision.' : 'Removed from saved.');
                setTimeout(() => setToast(''), 2000);
              } catch {
                setIsBookmarked(!next);
                setError('Sign in to bookmark problems.');
              }
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            <Star className={`size-3.5 ${isBookmarked ? 'fill-amber-400 text-amber-400' : ''}`} />
          </button>
          <button
            type="button"
            title="Copy code"
            onClick={() => {
              void navigator.clipboard.writeText(code);
              setToast('Code copied.');
              setTimeout(() => setToast(''), 1800);
            }}
            className="hidden sm:inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
          >
            <Copy className="size-3.5" />
          </button>
          <button
            type="button"
            title="Decrease font size"
            onClick={() => setFontSize((s) => Math.max(12, s - 1))}
            className="hidden md:inline-flex rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-bold text-slate-300 hover:bg-slate-800"
          >A-</button>
          <button
            type="button"
            title="Increase font size"
            onClick={() => setFontSize((s) => Math.min(20, s + 1))}
            className="hidden md:inline-flex rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-bold text-slate-300 hover:bg-slate-800"
          >A+</button>
          <button
            type="button"
            title="Report bug or feedback"
            onClick={() => setShowFeedback(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            <MessageSquarePlus className="size-3.5" />
          </button>
          <button
            type="button"
            title="Reset starter code"
            onClick={() => setCode(problem?.starterCode?.[language] || '')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            <RotateCcw className="size-3.5" /> Reset
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => void execute('run')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50"
          >
            <Play className="size-3.5" /> Run Code
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => void execute('submit')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <Send className="size-3.5" /> {running ? 'Running…' : 'Submit'}
          </button>
        </div>
      </header>

      {/* Split Screen */}
      <div className="grid flex-1 min-h-0 lg:grid-cols-[0.9fr_1.1fr]">
        {/* Left: Problem Statement & Submissions */}
        <section className="flex flex-col border-r border-slate-800 overflow-y-auto">
          <div className="flex gap-2 border-b border-slate-800 px-4 py-2.5">
            <button
              type="button"
              onClick={() => setLeftTab('statement')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold ${leftTab === 'statement' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'}`}
            >
              Description
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('editorial')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold ${leftTab === 'editorial' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'}`}
            >
              <BookOpen className="size-3" /> Editorial
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('notes')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold ${leftTab === 'notes' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'}`}
            >
              <StickyNote className="size-3" /> Notes
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('submissions')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold ${leftTab === 'submissions' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'}`}
            >
              My Submissions
            </button>
          </div>

          <div className="p-5 space-y-5 text-sm">
            {leftTab === 'statement' && problem && (
              <>
                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold capitalize text-emerald-300">
                    {problem.difficulty}
                  </span>
                  <span className="text-xs text-slate-400">{problem.category}</span>
                </div>
                <p className="whitespace-pre-line leading-relaxed text-slate-200">{problem.statement}</p>

                {Array.isArray(problem.examples) && problem.examples.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Examples</h2>
                    {problem.examples.map((ex: any, i: number) => (
                      <div key={i} className="rounded-xl border border-slate-800 bg-slate-900 p-3.5 font-mono text-xs space-y-1">
                        <p><span className="text-slate-400">Input:</span> {ex.input}</p>
                        <p><span className="text-slate-400">Output:</span> <span className="text-emerald-300">{ex.output}</span></p>
                        {ex.explanation && <p className="font-sans text-slate-400 pt-1">{ex.explanation}</p>}
                      </div>
                    ))}
                  </div>
                )}

                {problem.constraints && (
                  <div>
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Constraints</h2>
                    <pre className="rounded-xl border border-slate-800 bg-slate-900 p-3 text-xs text-slate-300 whitespace-pre-wrap">{problem.constraints}</pre>
                  </div>
                )}
              </>
            )}

            {leftTab === 'editorial' && problem && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 font-mono text-sky-300">
                    Time: {problem.timeComplexity || 'O(n)'}
                  </span>
                  <span className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 font-mono text-indigo-300">
                    Space: {problem.spaceComplexity || 'O(1)'}
                  </span>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-2">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Optimal Approach</h2>
                  <p className="text-sm leading-relaxed text-slate-200 whitespace-pre-line">
                    {problem.approachNotes || 'Try solving it with optimal time and space complexity first! Editorial notes can be added from /admin/coding.'}
                  </p>
                </div>
                {problem.videoUrl && (
                  <a href={problem.videoUrl} target="_blank" rel="noreferrer" className="inline-block rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-500">
                    Watch Video Explanation →
                  </a>
                )}
              </div>
            )}

            {leftTab === 'notes' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-400">Save your personal approach, edge cases, and revision notes for this problem.</p>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={10}
                  placeholder="Write your notes here..."
                  className="w-full rounded-xl border border-slate-800 bg-slate-900 p-3 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await codingApi.saveMeta(slug, { notes });
                      setToast('Notes saved.');
                      setTimeout(() => setToast(''), 2000);
                    } catch {
                      setError('Sign in to save personal notes.');
                    }
                  }}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500"
                >
                  Save Notes
                </button>
              </div>
            )}

            {leftTab === 'submissions' && (
              <div className="space-y-2">
                {submissions.length === 0 && <p className="text-xs text-slate-400">No submissions yet.</p>}
                {submissions.map((s) => (
                  <div key={s.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 p-3 text-xs">
                    <div>
                      <p className="font-semibold text-white">{s.problemTitle}</p>
                      <p className="text-slate-400">{s.language} · {s.passedCount}/{s.totalCount} passed · {s.runtimeMs}ms</p>
                    </div>
                    <span className={`font-bold ${s.verdict === 'ACCEPTED' ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {s.verdict}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right: Monaco Code Editor + Output Console */}
        <section className="flex flex-col min-h-0">
          <div className="flex-1 min-h-0 w-full bg-[#0D1323]">
            <MonacoEditor
              height="100%"
              language={toMonacoLanguage(language)}
              theme="vs-dark"
              value={code}
              onChange={(val) => setCode(val ?? '')}
              onMount={(editor, monaco) => {
                editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
                  runRef.current();
                });
              }}
              options={{
                fontSize,
                fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                automaticLayout: true,
                tabSize: 2,
                wordWrap: 'on',
                padding: { top: 14, bottom: 14 },
                bracketPairColorization: { enabled: true },
                smoothScrolling: true,
                renderLineHighlight: 'all',
              }}
            />
          </div>

          <div className="h-56 border-t border-slate-800 bg-[#0F172A] p-4 overflow-y-auto space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Test Results &amp; Console</p>
            {(() => {
              const activeLang = languages.find((l) => l.id === language);
              if (activeLang && !activeLang.available) {
                return (
                  <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                    {activeLang.label} is ready in the editor, but executing it needs <code className="font-mono">JUDGE0_API_URL</code> (Judge0 CE / RapidAPI) or <code className="font-mono">CODE_RUNNER_URL</code> (self-hosted Piston) configured on the backend. JavaScript runs live right now.
                  </p>
                );
              }
              return null;
            })()}
            {error && <p className="rounded-lg bg-rose-500/15 border border-rose-500/30 p-2.5 text-xs text-rose-300">{error}</p>}
            {!output && !error && <p className="text-xs text-slate-500">Click &ldquo;Run Code&rdquo; or &ldquo;Submit&rdquo; to evaluate your solution.</p>}
            {output && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className={`inline-flex items-center gap-1.5 text-sm font-extrabold ${output.verdict === 'ACCEPTED' ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {output.verdict === 'ACCEPTED' ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}
                    {output.verdict}
                  </span>
                  <span className="text-xs text-slate-400">{output.passedCount}/{output.totalCount} passed · {output.runtimeMs}ms</span>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(output.results || []).map((r: any) => (
                    <div key={r.index} className={`rounded-lg border p-2.5 font-mono text-[11px] ${r.passed ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-rose-500/30 bg-rose-500/10'}`}>
                      <p className="font-bold text-white">Case {r.index} {r.hidden ? '(Hidden)' : ''} — {r.passed ? 'PASS' : 'FAIL'}</p>
                      {r.error ? (
                        <p className="text-rose-300">{r.error}</p>
                      ) : !r.hidden ? (
                        <p className="text-slate-300">Expected: {JSON.stringify(r.expected)} | Got: {JSON.stringify(r.actual)}</p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 rounded-xl border border-emerald-500/40 bg-slate-900 px-4 py-2 text-xs font-semibold text-emerald-300 shadow-xl">
          {toast}
        </div>
      )}

      {showFeedback && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-bold text-white">Send Beta Testing Feedback</h2>
            <select
              value={fbCategory}
              onChange={(e) => setFbCategory(e.target.value as any)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              <option value="bug">Bug Report</option>
              <option value="test-case">Test Case Issue</option>
              <option value="feature">Feature Idea</option>
              <option value="ui">UI / UX Feedback</option>
            </select>
            <textarea
              value={fbMessage}
              onChange={(e) => setFbMessage(e.target.value)}
              rows={4}
              placeholder="Describe what happened or what we should improve..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowFeedback(false)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await codingApi.submitFeedback({ problemSlug: slug, category: fbCategory, message: fbMessage.trim() });
                    setFbMessage('');
                    setShowFeedback(false);
                    setToast('Thanks! Feedback submitted.');
                    setTimeout(() => setToast(''), 2500);
                  } catch (err: any) {
                    setError(err?.message || 'Could not send feedback.');
                  }
                }}
                className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-500"
              >
                Submit Feedback
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
