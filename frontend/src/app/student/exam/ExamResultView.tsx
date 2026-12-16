import Link from 'next/link';

export type ExamResult = {
  attemptId: string; type?: 'admission'; status: string; token?: string;
  quizTitle: string; courseTitle: string; submittedAt: string | null; timeTaken: number;
  rollNumber?: string; candidateName?: string; centerName?: string;
  score?: number | string; totalMarks?: number; percentage?: number; totalQuestions?: number;
  correctAnswers?: number; wrongAnswers?: number; unanswered?: number;
  rank?: number | null; totalStudents?: number; percentile?: number | null; qualified?: boolean;
  subjects?: { name: string; score: number }[];
};

const PENDING: Record<string, string> = {
  AWAITING_RESULT: 'Your exam was submitted. The result has not been published yet.',
  TERMINATED: 'This exam was ended by the invigilator. Please contact your exam center.',
  IN_PROGRESS: 'This exam has not been submitted yet.',
};

export const isPending = (result: ExamResult) => result.status in PENDING;
export const formatDate = (value: string | null) =>
  value ? new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const round = (value: number | string) => Math.round(Number(value) * 100) / 100;

function Tile({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl bg-slate-50 p-4">
      <p className="mb-1 text-xs text-slate-600">{label}</p>
      <p className="text-xl font-bold text-slate-900">{value}</p>
    </div>
  );
}

export function ExamResultView({ result }: { result: ExamResult }) {
  const details = [
    result.candidateName, result.rollNumber && `Roll no. ${result.rollNumber}`, result.centerName,
    result.submittedAt && `Submitted ${formatDate(result.submittedAt)}`,
  ].filter(Boolean).join(' · ');

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h1 className="text-2xl font-bold text-slate-900">{result.quizTitle}</h1>
      {details && <p className="mt-1 text-sm text-slate-600">{details}</p>}

      {isPending(result) ? (
        <div className="mt-6 space-y-4">
          <p className="text-slate-800">{PENDING[result.status]}</p>
          {result.status === 'IN_PROGRESS' && result.token && (
            <Link href={`/student/exam/live/${encodeURIComponent(result.token)}`} className="inline-block rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
              Continue Exam
            </Link>
          )}
        </div>
      ) : (
        <>
          <p className="mt-6 text-5xl font-bold text-slate-900">
            {round(result.score ?? 0)}<span className="text-xl font-medium text-slate-500"> / {result.totalMarks}</span>
          </p>
          <p className="mt-1 text-sm text-slate-600">
            {round(result.percentage ?? 0)}%{result.qualified ? ' · Qualified' : ''}{result.status === 'PROVISIONAL' ? ' · Provisional result' : ''}
          </p>
          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Tile label="Correct" value={result.correctAnswers ?? 0} />
            <Tile label="Wrong" value={result.wrongAnswers ?? 0} />
            <Tile label="Not answered" value={result.unanswered ?? 0} />
            <Tile label="Time taken" value={`${Math.round(result.timeTaken / 60)} min`} />
            {result.rank ? <Tile label="Rank" value={result.totalStudents ? `${result.rank} of ${result.totalStudents}` : result.rank} /> : null}
            {result.percentile ? <Tile label="Percentile" value={round(result.percentile)} /> : null}
            {result.subjects?.map(subject => <Tile key={subject.name} label={`${subject.name} marks`} value={round(subject.score)} />)}
          </div>
        </>
      )}
    </section>
  );
}
