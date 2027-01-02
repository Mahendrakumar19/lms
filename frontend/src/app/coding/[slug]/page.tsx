'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  Download,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Send,
  Settings2,
  Shuffle,
  Star,
  StickyNote,
  Terminal,
  XCircle,
} from 'lucide-react';
import { codingApi } from '@/services/api';
import { useTheme, ThemeToggle } from '@/components/ThemeProvider';

const MonacoEditor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => (
    <div className="flex flex-1 items-center justify-center font-mono text-xs text-slate-400">
      Loading Monaco Editor…
    </div>
  ),
});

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

const EXT_MAP: Record<string, string> = {
  javascript: 'js',
  typescript: 'ts',
  python: 'py',
  cpp: 'cpp',
  c: 'c',
  java: 'java',
  go: 'go',
  rust: 'rs',
  csharp: 'cs',
  kotlin: 'kt',
  php: 'php',
  ruby: 'rb',
};

function toMonacoLanguage(lang: string): string {
  const valid = ['javascript', 'typescript', 'python', 'cpp', 'c', 'java', 'go', 'rust', 'csharp', 'kotlin', 'php', 'ruby'];
  return valid.includes(lang) ? lang : 'plaintext';
}

function formatTimer(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function CodingProblemIDEPage() {
  const params = useParams();
  const router = useRouter();
  const slug = typeof params?.slug === 'string' ? params.slug : '';
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [problem, setProblem] = useState<any>(null);
  const [allSlugs, setAllSlugs] = useState<string[]>([]);
  const [languages, setLanguages] = useState<LanguageOption[]>(FALLBACK_LANGUAGES);
  const [language, setLanguage] = useState<string>('javascript');
  const [code, setCode] = useState('');
  const [draftSavedAt, setDraftSavedAt] = useState('');
  const [leftTab, setLeftTab] = useState<'statement' | 'editorial' | 'notes' | 'submissions'>('statement');
  const [consoleTab, setConsoleTab] = useState<'results' | 'custom'>('results');
  const [customInput, setCustomInput] = useState('');
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [notes, setNotes] = useState('');

  // Editor preferences
  const [fontSize, setFontSize] = useState(14);
  const [tabSize, setTabSize] = useState<2 | 4>(2);
  const [wordWrap, setWordWrap] = useState<'on' | 'off'>('on');
  const [showMinimap, setShowMinimap] = useState(false);
  const [showLineNumbers, setShowLineNumbers] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Coding timer
  const [seconds, setSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);

  const [toast, setToast] = useState('');
  const [showFeedback, setShowFeedback] = useState(false);
  const [fbCategory, setFbCategory] = useState<'bug' | 'test-case' | 'feature' | 'ui'>('bug');
  const [fbMessage, setFbMessage] = useState('');
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState<any>(null);
  const [error, setError] = useState('');
  const runRef = useRef<() => void>(() => {});

  const draftKey = (s: string, l: string) => `nglms-coding-draft:${s}:${l}`;

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 2200);
  }

  function resolveStarter(prob: any, lang: string, langs: LanguageOption[]): string {
    const meta = langs.find((l) => l.id === lang);
    const starter = prob?.starterCode?.[lang];
    if (starter && !String(starter).includes('Requires external runner')) return starter;
    return meta?.defaultTemplate || '// Write your solution here\n';
  }

  useEffect(() => {
    codingApi.getLanguages()
      .then((res) => {
        if (Array.isArray(res?.data) && res.data.length > 0) setLanguages(res.data);
      })
      .catch(() => {});
    codingApi.getProblems()
      .then((res) => {
        const list = (res?.data || []).map((p: any) => p.slug).filter(Boolean);
        setAllSlugs(list);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!slug) return;
    setOutput(null);
    setError('');
    codingApi.getProblem(slug)
      .then((res) => {
        setProblem(res.data);
        const savedDraft = typeof window !== 'undefined' ? localStorage.getItem(draftKey(slug, language)) : null;
        setCode(savedDraft ?? resolveStarter(res.data, language, languages));
        const firstInput = res.data?.testCases?.[0]?.input;
        setCustomInput(firstInput !== undefined ? JSON.stringify(firstInput, null, 2) : '');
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  useEffect(() => {
    if (leftTab === 'submissions') {
      void codingApi.getMySubmissions().then((r) => setSubmissions(r?.data || [])).catch(() => {});
    }
  }, [leftTab]);

  // Auto-save draft per problem + language
  useEffect(() => {
    if (!slug || !problem || !code) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(draftKey(slug, language), code);
        setDraftSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      } catch {}
    }, 500);
    return () => clearTimeout(t);
  }, [slug, language, code, problem]);

  // Stopwatch ticker
  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const currentIdx = useMemo(() => allSlugs.indexOf(slug), [allSlugs, slug]);
  const prevSlug = currentIdx > 0 ? allSlugs[currentIdx - 1] : null;
  const nextSlug = currentIdx >= 0 && currentIdx < allSlugs.length - 1 ? allSlugs[currentIdx + 1] : null;

  function goRandom() {
    const others = allSlugs.filter((s) => s !== slug);
    if (!others.length) return;
    const pick = others[Math.floor(Math.random() * others.length)];
    router.push(`/coding/${pick}`);
  }

  function handleLanguageChange(next: string) {
    setLanguage(next);
    const savedDraft = typeof window !== 'undefined' ? localStorage.getItem(draftKey(slug, next)) : null;
    setCode(savedDraft ?? resolveStarter(problem, next, languages));
  }

  function handleReset() {
    const starter = resolveStarter(problem, language, languages);
    setCode(starter);
    try {
      localStorage.removeItem(draftKey(slug, language));
    } catch {}
    notify('Starter code restored.');
  }

  function handleDownload() {
    const ext = EXT_MAP[language] || 'txt';
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug || 'solution'}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Downloaded ${slug || 'solution'}.${ext}`);
  }

  async function execute(mode: 'run' | 'submit') {
    setRunning(true);
    setConsoleTab('results');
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
    return (
      <div className={`flex min-h-screen items-center justify-center text-sm ${isDark ? 'bg-[#0B1120] text-slate-300' : 'bg-slate-50 text-slate-600'}`}>
        Loading IDE…
      </div>
    );
  }

  const lineCount = code.split('\n').length;
  const activeLang = languages.find((l) => l.id === language);

  const shell = isDark ? 'bg-[#0B1120] text-slate-100' : 'bg-slate-50 text-slate-900';
  const bar = isDark ? 'border-slate-800 bg-[#0F172A]' : 'border-slate-200 bg-white';
  const btn = isDark
    ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100';
  const card = isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white';
  const subtle = isDark ? 'text-slate-400' : 'text-slate-500';

  return (
    <div className={`flex h-screen flex-col ${shell}`}>
      {/* Top IDE Toolbar */}
      <header className={`flex h-14 items-center justify-between gap-2 border-b px-3 ${bar}`}>
        <div className="flex items-center gap-2 min-w-0">
          <Link href="/coding" className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${btn}`}>
            <ArrowLeft className="size-3.5" /> <span className="hidden sm:inline">Problems</span>
          </Link>
          <div className="hidden md:flex items-center gap-1">
            <button
              type="button"
              disabled={!prevSlug}
              onClick={() => prevSlug && router.push(`/coding/${prevSlug}`)}
              title="Previous problem"
              className={`rounded-lg border p-1.5 disabled:opacity-40 ${btn}`}
            >
              <ChevronLeft className="size-3.5" />
            </button>
            <button
              type="button"
              disabled={!nextSlug}
              onClick={() => nextSlug && router.push(`/coding/${nextSlug}`)}
              title="Next problem"
              className={`rounded-lg border p-1.5 disabled:opacity-40 ${btn}`}
            >
              <ChevronRight className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={goRandom}
              title="Pick random problem"
              className={`rounded-lg border p-1.5 ${btn}`}
            >
              <Shuffle className="size-3.5" />
            </button>
          </div>
          <Code2 className="size-4 shrink-0 text-sky-500" />
          <h1 className="truncate text-sm font-bold">{problem?.title || slug}</h1>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Timer */}
          <div className={`hidden lg:flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-mono ${btn}`}>
            <Clock className="size-3.5 text-sky-500" />
            <span>{formatTimer(seconds)}</span>
            <button
              type="button"
              title={timerRunning ? 'Pause timer' : 'Start timer'}
              onClick={() => setTimerRunning((r) => !r)}
              className="hover:text-sky-500"
            >
              {timerRunning ? <Pause className="size-3" /> : <Play className="size-3" />}
            </button>
            <button
              type="button"
              title="Reset timer"
              onClick={() => { setTimerRunning(false); setSeconds(0); }}
              className="hover:text-rose-500"
            >
              <RotateCcw className="size-3" />
            </button>
          </div>

          <select
            value={language}
            onChange={(e) => handleLanguageChange(e.target.value)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${btn}`}
          >
            {languages.map((lang) => (
              <option key={lang.id} value={lang.id}>
                {lang.label} {lang.available ? '(Live)' : '(Runner Setup)'}
              </option>
            ))}
          </select>

          <ThemeToggle variant="compact" />

          <button
            type="button"
            title="Bookmark for revision"
            onClick={async () => {
              const next = !isBookmarked;
              setIsBookmarked(next);
              try {
                await codingApi.saveMeta(slug, { isBookmarked: next });
                notify(next ? 'Saved for revision.' : 'Removed from saved.');
              } catch {
                setIsBookmarked(!next);
                setError('Sign in to bookmark problems.');
              }
            }}
            className={`inline-flex items-center rounded-lg border p-1.5 ${btn}`}
          >
            <Star className={`size-3.5 ${isBookmarked ? 'fill-amber-400 text-amber-400' : ''}`} />
          </button>

          <button
            type="button"
            title="Copy code"
            onClick={() => { void navigator.clipboard.writeText(code); notify('Code copied.'); }}
            className={`hidden sm:inline-flex items-center rounded-lg border p-1.5 ${btn}`}
          >
            <Copy className="size-3.5" />
          </button>

          <button
            type="button"
            title="Download solution file"
            onClick={handleDownload}
            className={`hidden sm:inline-flex items-center rounded-lg border p-1.5 ${btn}`}
          >
            <Download className="size-3.5" />
          </button>

          <div className="relative">
            <button
              type="button"
              title="Editor settings"
              onClick={() => setShowSettings((s) => !s)}
              className={`inline-flex items-center rounded-lg border p-1.5 ${btn}`}
            >
              <Settings2 className="size-3.5" />
            </button>
            {showSettings && (
              <div className={`absolute right-0 top-10 z-40 w-60 rounded-xl border p-3.5 shadow-xl space-y-3 text-xs ${card}`}>
                <p className="font-bold">Editor Settings</p>
                <div className="flex items-center justify-between">
                  <span className={subtle}>Font Size ({fontSize}px)</span>
                  <div className="flex gap-1">
                    <button type="button" onClick={() => setFontSize((s) => Math.max(12, s - 1))} className={`rounded border px-2 py-0.5 font-bold ${btn}`}>-</button>
                    <button type="button" onClick={() => setFontSize((s) => Math.min(22, s + 1))} className={`rounded border px-2 py-0.5 font-bold ${btn}`}>+</button>
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className={subtle}>Tab Size</span>
                  <div className="flex gap-1">
                    {([2, 4] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setTabSize(sz)}
                        className={`rounded border px-2 py-0.5 font-bold ${tabSize === sz ? 'border-blue-500 bg-blue-600 text-white' : btn}`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className={subtle}>Word Wrap</span>
                  <input type="checkbox" checked={wordWrap === 'on'} onChange={(e) => setWordWrap(e.target.checked ? 'on' : 'off')} />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className={subtle}>Minimap</span>
                  <input type="checkbox" checked={showMinimap} onChange={(e) => setShowMinimap(e.target.checked)} />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className={subtle}>Line Numbers</span>
                  <input type="checkbox" checked={showLineNumbers} onChange={(e) => setShowLineNumbers(e.target.checked)} />
                </label>
              </div>
            )}
          </div>

          <button
            type="button"
            title={isFullscreen ? 'Exit focus mode' : 'Focus / fullscreen editor'}
            onClick={() => setIsFullscreen((f) => !f)}
            className={`hidden md:inline-flex items-center rounded-lg border p-1.5 ${btn}`}
          >
            {isFullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </button>

          <button
            type="button"
            title="Report bug or feedback"
            onClick={() => setShowFeedback(true)}
            className={`inline-flex items-center rounded-lg border p-1.5 ${btn}`}
          >
            <MessageSquarePlus className="size-3.5" />
          </button>

          <button
            type="button"
            title="Reset starter code"
            onClick={handleReset}
            className={`hidden sm:inline-flex items-center rounded-lg border p-1.5 ${btn}`}
          >
            <RotateCcw className="size-3.5" />
          </button>

          <button
            type="button"
            disabled={running}
            onClick={() => void execute('run')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold disabled:opacity-50 ${btn}`}
          >
            <Play className="size-3.5 text-emerald-500" /> Run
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
      <div className={`grid flex-1 min-h-0 ${isFullscreen ? 'grid-cols-1' : 'lg:grid-cols-[0.88fr_1.12fr]'}`}>
        {/* Left: Problem Statement / Editorial / Notes / Submissions */}
        {!isFullscreen && (
          <section className={`flex flex-col border-r overflow-y-auto ${bar}`}>
            <div className={`flex flex-wrap gap-1.5 border-b px-4 py-2.5 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              {([
                { id: 'statement', label: 'Description', icon: null },
                { id: 'editorial', label: 'Editorial', icon: BookOpen },
                { id: 'notes', label: 'Notes', icon: StickyNote },
                { id: 'submissions', label: 'Submissions', icon: null },
              ] as const).map((t) => {
                const Icon = t.icon;
                const active = leftTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setLeftTab(t.id)}
                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? isDark
                          ? 'bg-slate-800 text-white'
                          : 'bg-slate-900 text-white'
                        : `${subtle} hover:text-blue-500`
                    }`}
                  >
                    {Icon && <Icon className="size-3" />} {t.label}
                  </button>
                );
              })}
            </div>

            <div className="p-5 space-y-5 text-sm">
              {leftTab === 'statement' && problem && (
                <>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold capitalize ${
                      problem.difficulty === 'easy'
                        ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-500'
                        : problem.difficulty === 'medium'
                        ? 'border-amber-500/30 bg-amber-500/15 text-amber-500'
                        : 'border-rose-500/30 bg-rose-500/15 text-rose-500'
                    }`}>
                      {problem.difficulty}
                    </span>
                    <span className={`text-xs ${subtle}`}>{problem.category}</span>
                  </div>
                  <p className="whitespace-pre-line leading-relaxed">{problem.statement}</p>

                  {Array.isArray(problem.examples) && problem.examples.length > 0 && (
                    <div className="space-y-3">
                      <h2 className={`text-xs font-bold uppercase tracking-wider ${subtle}`}>Examples</h2>
                      {problem.examples.map((ex: any, i: number) => (
                        <div key={i} className={`rounded-xl border p-3.5 font-mono text-xs space-y-1 ${card}`}>
                          <p><span className={subtle}>Input:</span> {ex.input}</p>
                          <p><span className={subtle}>Output:</span> <span className="text-emerald-500 font-semibold">{ex.output}</span></p>
                          {ex.explanation && <p className={`font-sans pt-1 ${subtle}`}>{ex.explanation}</p>}
                        </div>
                      ))}
                    </div>
                  )}

                  {problem.constraints && (
                    <div>
                      <h2 className={`text-xs font-bold uppercase tracking-wider mb-2 ${subtle}`}>Constraints</h2>
                      <pre className={`rounded-xl border p-3 text-xs whitespace-pre-wrap ${card}`}>{problem.constraints}</pre>
                    </div>
                  )}
                </>
              )}

              {leftTab === 'editorial' && problem && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 font-mono text-sky-500">
                      Time: {problem.timeComplexity || 'O(n)'}
                    </span>
                    <span className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 font-mono text-indigo-500">
                      Space: {problem.spaceComplexity || 'O(1)'}
                    </span>
                  </div>
                  <div className={`rounded-xl border p-4 space-y-2 ${card}`}>
                    <h2 className={`text-xs font-bold uppercase tracking-wider ${subtle}`}>Optimal Approach</h2>
                    <p className="text-sm leading-relaxed whitespace-pre-line">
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
                  <p className={`text-xs ${subtle}`}>Save your personal approach, edge cases, and revision notes for this problem.</p>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={10}
                    placeholder="Write your notes here..."
                    className={`w-full rounded-xl border p-3 text-xs focus:border-blue-500 focus:outline-none ${card}`}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await codingApi.saveMeta(slug, { notes });
                        notify('Notes saved.');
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
                  {submissions.length === 0 && <p className={`text-xs ${subtle}`}>No submissions yet.</p>}
                  {submissions.map((s) => (
                    <div key={s.id} className={`flex items-center justify-between rounded-xl border p-3 text-xs ${card}`}>
                      <div>
                        <p className="font-semibold">{s.problemTitle}</p>
                        <p className={subtle}>{s.language} · {s.passedCount}/{s.totalCount} passed · {s.runtimeMs}ms</p>
                      </div>
                      <span className={`font-bold ${s.verdict === 'ACCEPTED' ? 'text-emerald-500' : 'text-rose-500'}`}>
                        {s.verdict}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Right: Monaco Code Editor + Console */}
        <section className="flex flex-col min-h-0">
          <div className={`flex-1 min-h-0 w-full ${isDark ? 'bg-[#1e1e1e]' : 'bg-white'}`}>
            <MonacoEditor
              height="100%"
              language={toMonacoLanguage(language)}
              theme={isDark ? 'vs-dark' : 'light'}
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
                minimap: { enabled: showMinimap },
                lineNumbers: showLineNumbers ? 'on' : 'off',
                scrollBeyondLastLine: false,
                automaticLayout: true,
                tabSize,
                wordWrap,
                padding: { top: 14, bottom: 14 },
                bracketPairColorization: { enabled: true },
                smoothScrolling: true,
                renderLineHighlight: 'all',
              }}
            />
          </div>

          {/* Output Console */}
          <div className={`h-52 border-t p-3.5 overflow-y-auto space-y-2 ${bar}`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConsoleTab('results')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
                    consoleTab === 'results' ? (isDark ? 'bg-slate-800 text-white' : 'bg-slate-900 text-white') : subtle
                  }`}
                >
                  <Terminal className="size-3" /> Test Results
                </button>
                <button
                  type="button"
                  onClick={() => setConsoleTab('custom')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
                    consoleTab === 'custom' ? (isDark ? 'bg-slate-800 text-white' : 'bg-slate-900 text-white') : subtle
                  }`}
                >
                  Custom Input
                </button>
              </div>
              <span className={`text-[11px] ${subtle}`}>Ctrl+Enter to Run</span>
            </div>

            {consoleTab === 'custom' ? (
              <div className="space-y-2">
                <textarea
                  value={customInput}
                  onChange={(e) => setCustomInput(e.target.value)}
                  rows={5}
                  placeholder='{"nums":[2,7,11,15],"target":9}'
                  className={`w-full rounded-lg border p-2.5 font-mono text-xs focus:border-blue-500 focus:outline-none ${card}`}
                />
                <p className={`text-[11px] ${subtle}`}>
                  Scratchpad input for quick dry-runs. Official &ldquo;Run&rdquo; and &ldquo;Submit&rdquo; evaluate against the problem&rsquo;s test suite.
                </p>
              </div>
            ) : (
              <>
                {activeLang && !activeLang.available && (
                  <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-600 dark:text-amber-200">
                    {activeLang.label} is ready in the editor, but executing it needs <code className="font-mono">JUDGE0_API_URL</code> (Judge0 CE / RapidAPI) or <code className="font-mono">CODE_RUNNER_URL</code> (self-hosted Piston) configured on the backend. JavaScript runs live right now.
                  </p>
                )}
                {error && <p className="rounded-lg bg-rose-500/15 border border-rose-500/30 p-2.5 text-xs text-rose-500">{error}</p>}
                {!output && !error && <p className={`text-xs ${subtle}`}>Click &ldquo;Run&rdquo; or &ldquo;Submit&rdquo; to evaluate your solution.</p>}
                {output && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className={`inline-flex items-center gap-1.5 text-sm font-extrabold ${output.verdict === 'ACCEPTED' ? 'text-emerald-500' : 'text-rose-500'}`}>
                        {output.verdict === 'ACCEPTED' ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}
                        {output.verdict}
                      </span>
                      <span className={`text-xs ${subtle}`}>{output.passedCount}/{output.totalCount} passed · {output.runtimeMs}ms</span>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(output.results || []).map((r: any) => (
                        <div key={r.index} className={`rounded-lg border p-2.5 font-mono text-[11px] ${r.passed ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-rose-500/30 bg-rose-500/10'}`}>
                          <p className="font-bold">Case {r.index} {r.hidden ? '(Hidden)' : ''} — {r.passed ? 'PASS' : 'FAIL'}</p>
                          {r.error ? (
                            <p className="text-rose-500">{r.error}</p>
                          ) : !r.hidden ? (
                            <p className={subtle}>Expected: {JSON.stringify(r.expected)} | Got: {JSON.stringify(r.actual)}</p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* IDE Status Bar */}
          <footer className={`flex h-7 items-center justify-between border-t px-3 text-[11px] font-mono ${bar} ${subtle}`}>
            <div className="flex items-center gap-3">
              <span>{activeLang?.label || language}</span>
              <span>{lineCount} lines</span>
              <span>Spaces: {tabSize}</span>
              <span className="hidden sm:inline">UTF-8</span>
            </div>
            <div className="flex items-center gap-3">
              {draftSavedAt && <span className="text-emerald-500">Draft saved {draftSavedAt}</span>}
              <span>{isDark ? 'Dark' : 'Light'}</span>
            </div>
          </footer>
        </section>
      </div>

      {toast && (
        <div className="fixed bottom-12 right-4 z-50 rounded-xl border border-emerald-500/40 bg-slate-900 px-4 py-2 text-xs font-semibold text-emerald-300 shadow-xl">
          {toast}
        </div>
      )}

      {showFeedback && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className={`w-full max-w-md rounded-2xl border p-5 space-y-3 ${card}`}>
            <h2 className="text-sm font-bold">Send Beta Testing Feedback</h2>
            <select
              value={fbCategory}
              onChange={(e) => setFbCategory(e.target.value as any)}
              className={`w-full rounded-lg border px-3 py-2 text-xs ${btn}`}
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
              className={`w-full rounded-lg border p-3 text-xs ${btn}`}
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowFeedback(false)} className={`rounded-lg border px-3 py-1.5 text-xs ${btn}`}>Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await codingApi.submitFeedback({ problemSlug: slug, category: fbCategory, message: fbMessage.trim() });
                    setFbMessage('');
                    setShowFeedback(false);
                    notify('Thanks! Feedback submitted.');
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
