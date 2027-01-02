import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { execute, query, queryOne } from '../config/database';
import { timed } from '../config/requestTiming';

type Answers = Record<string, string[]>;
type Candidate = { userId: string; organizationId: string };
type Draft = { revision: number; answers: Answers };
type ProctorEvent = { id: string; kind: string };
type Question = { id: string; text: string; type: 'MCQ' | 'MSQ' | 'NUMERIC'; options: { id: string; text: string }[]; correct: string[]; marks: number; penalty: number };
type PaperVersion = { schedule_id: string; quiz_id: string; paper_version: string };
type GradingQuestion = Pick<Question, 'type' | 'correct' | 'marks' | 'penalty'> & { options: { id: string }[] };
type GradingPaper = { questions: Map<string, GradingQuestion>; totalMarks: number };

export class LiveExamError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

const notFound = () => new LiveExamError(404, 'Live exam attempt is unavailable.');

function parseJson(value: unknown): any {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return value; }
}

export function toQuestion(row: any): Question {
  const type = String(row.type || 'MCQ').toUpperCase() as Question['type'];
  const raw = parseJson(row.options);
  const options = Array.isArray(raw) ? raw.map((option, index) => ({
    id: String(typeof option === 'object' && option ? option.id ?? index : index),
    text: String(typeof option === 'object' && option ? option.text ?? option.optionText ?? '' : option),
  })) : [];
  const key = parseJson(row.correct_answer);
  const correct = (Array.isArray(key) ? key : [key]).map(value => {
    if (value === null || value === undefined || String(value).trim() === '') return undefined;
    if (type === 'NUMERIC') return String(Number(value));
    return options.find(option => option.id === String(value))?.id ?? options[Number(value)]?.id;
  });
  if (!['MCQ', 'MSQ', 'NUMERIC'].includes(type) || !correct.length || correct.some(value => !value || value === 'NaN') ||
      (type !== 'MSQ' && correct.length !== 1) || (type !== 'NUMERIC' && (options.length < 2 || options.some(option => !option.text) ||
        new Set(options.map(option => option.id)).size !== options.length))) {
    throw new LiveExamError(409, 'A quiz contains a question with an unsupported format or invalid answer key.');
  }
  return { id: row.id, text: row.question_text, type, options, correct, marks: Number(row.marks ?? 1), penalty: Number(row.negative_marks ?? 0) };
}

export function livePaperSummaries(scheduleId: string) {
  return query(`SELECT quiz_id AS id, title, jsonb_array_length(questions) AS "questionCount", true AS published,
    (SELECT COALESCE(SUM((question->>'marks')::int),0)::int FROM jsonb_array_elements(questions) question) AS "totalMarks"
    FROM live_exam_papers WHERE schedule_id = $1 ORDER BY title, quiz_id`, [scheduleId]);
}

export async function snapshotLivePapers(client: PoolClient, scheduleId: string, courseId: string, quizIds: string[]) {
  const quizzes = await client.query(`SELECT id, title, duration, passing_marks, show_results_immediately FROM quizzes
    WHERE course_id = $1 AND id = ANY($2::varchar[]) AND is_published FOR SHARE`, [courseId, quizIds]);
  if (!quizzes.rowCount || quizzes.rowCount !== new Set(quizIds).size) throw new LiveExamError(409, 'The selected quizzes must be published.');
  for (const quiz of quizzes.rows) {
    const { rows } = await client.query(`SELECT id, question_text, type, options, correct_answer, marks, negative_marks
      FROM questions WHERE quiz_id = $1 ORDER BY order_index, id`, [quiz.id]);
    if (!rows.length || rows.length > 500) throw new LiveExamError(409, 'Each live quiz must contain between 1 and 500 questions.');
    await client.query(`INSERT INTO live_exam_papers (schedule_id, quiz_id, title, duration_minutes, passing_marks, show_results, questions)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`, [scheduleId, quiz.id, quiz.title, quiz.duration, quiz.passing_marks,
      quiz.show_results_immediately, JSON.stringify(rows.map(toQuestion))]);
  }
}

export async function enterLiveExam(candidate: Candidate, courseId: string, scheduleId: string, quizId: string) {
  const args = [scheduleId, quizId, courseId, candidate.userId, candidate.organizationId];
  const scope = `FROM exam_schedules s JOIN courses c ON c.id = s.course_id
    JOIN live_exam_papers p ON p.schedule_id = s.id AND p.quiz_id = $2
    JOIN enrollments e ON e.course_id = c.id AND e.user_id = $4
    JOIN users u ON u.id = e.user_id
    WHERE s.id = $1 AND c.id = $3 AND c.is_published AND e.status = 'ACTIVE'
      AND u.is_active AND COALESCE(u.organization_id, 'default-org') = $5
      AND COALESCE(e.organization_id, 'default-org') = $5 AND COALESCE(c.organization_id, 'default-org') = $5`;
  const result = await execute(`INSERT INTO live_exam_attempts (id,schedule_id,quiz_id,user_id,deadline)
    SELECT $6,s.id,p.quiz_id,e.user_id,LEAST(s.end_date, NOW() + p.duration_minutes * interval '1 minute')
    ${scope} AND s.is_active AND s.live_enabled AND s.start_date <= NOW() AND s.end_date > NOW()
    AND NOT EXISTS (SELECT 1 FROM system_settings WHERE key = 'exam.enabled' AND value #>> '{}' = 'false')
    ON CONFLICT (schedule_id,quiz_id,user_id) DO NOTHING RETURNING id`, [...args, randomUUID()]);
  const attempt = result.rows[0] ?? await queryOne(`SELECT (SELECT a.id FROM live_exam_attempts a
    WHERE a.schedule_id = s.id AND a.quiz_id = p.quiz_id AND a.user_id = e.user_id) AS id ${scope}`, args);
  if (!attempt?.id) throw new LiveExamError(403, 'This live quiz is closed or your account is not enrolled.');
  return { attemptId: attempt.id };
}

const owned = `FROM live_exam_attempts a JOIN exam_schedules s ON s.id = a.schedule_id
  JOIN courses c ON c.id = s.course_id JOIN users u ON u.id = a.user_id
  JOIN enrollments e ON e.course_id = c.id AND e.user_id = a.user_id
  JOIN live_exam_papers p ON p.schedule_id = a.schedule_id AND p.quiz_id = a.quiz_id
  WHERE a.id = $1 AND a.user_id = $2 AND u.is_active AND e.status = 'ACTIVE'
    AND COALESCE(c.organization_id, 'default-org') = $3 AND COALESCE(u.organization_id, 'default-org') = $3
    AND COALESCE(e.organization_id, 'default-org') = $3`;

const params = (id: string, user: Candidate) => [id, user.userId, user.organizationId];
const gradingPapers = new Map<string, { expiresAt: number; paper: Promise<GradingPaper | null> }>();
const gradingPaperLimit = 64;
const gradingPaperTtlMs = 120_000;

// Only grading data from the authorized snapshot is shared. Each attempt read
// and write checks the paper's database row version along with its own scope.
async function gradingPaper(version: PaperVersion, organizationId: string): Promise<GradingPaper | null> {
  const key = JSON.stringify([organizationId, version.schedule_id, version.quiz_id, version.paper_version]);
  const now = Date.now();
  const cached = gradingPapers.get(key);
  if (cached && cached.expiresAt > now) return cached.paper;
  if (cached) gradingPapers.delete(key);
  if (gradingPapers.size >= gradingPaperLimit) gradingPapers.delete(gradingPapers.keys().next().value!);

  const paper = queryOne<{ questions: Question[] }>(`SELECT p.questions FROM live_exam_papers p
    JOIN exam_schedules s ON s.id = p.schedule_id JOIN courses c ON c.id = s.course_id
    WHERE p.schedule_id = $1 AND p.quiz_id = $2 AND p.xmin::text = $3 AND COALESCE(c.organization_id, 'default-org') = $4`,
  [version.schedule_id, version.quiz_id, version.paper_version, organizationId]).then(row => {
    if (!row) return null;
    const questions = new Map<string, GradingQuestion>();
    let totalMarks = 0;
    for (const { id, type, options, correct, marks, penalty } of row.questions) {
      questions.set(id, { type, options: options.map(({ id }) => ({ id })), correct, marks, penalty });
      totalMarks += marks;
    }
    return { questions, totalMarks };
  });
  const entry = { expiresAt: now + gradingPaperTtlMs, paper };
  gradingPapers.set(key, entry);
  try {
    const value = await paper;
    if (!value && gradingPapers.get(key) === entry) gradingPapers.delete(key);
    return value;
  } catch (error) {
    if (gradingPapers.get(key) === entry) gradingPapers.delete(key);
    throw error;
  }
}

export async function getLiveExam(id: string, user: Candidate) {
  const attempt = await queryOne(`SELECT a.*, s.instructions, s.is_active, p.title, p.questions, c.is_published, NOW() AS server_time ${owned}`, params(id, user));
  if (!attempt) throw notFound();
  if (attempt.result) return { attemptId: id, result: attempt.result, title: attempt.title };
  if (!attempt.is_active || !attempt.is_published) throw new LiveExamError(409, 'This exam session is paused or closed.');
  const expired = attempt.server_time >= attempt.deadline;
  const questions = expired ? [] : (attempt.questions as Question[]).map(({ correct, ...question }) => question);
  return { attemptId: id, title: attempt.title, instructions: attempt.instructions, questions,
    deadline: attempt.deadline, serverTime: attempt.server_time, answers: attempt.answers,
    revision: attempt.revision, savedAt: attempt.saved_at, requiresCamera: process.env.LIVE_EXAM_REQUIRE_SEB !== 'true' };
}

function validateSelections(question: GradingQuestion | undefined, selections: string[]): asserts question is GradingQuestion {
  if (!question || (question.type !== 'MSQ' && selections.length > 1) ||
      (selections.length > 1 && selections.length !== new Set(selections).size) ||
      selections.some(selection => question.type === 'NUMERIC' ? !selection.trim() || !Number.isFinite(Number(selection)) :
        !question.options.some(option => option.id === selection))) {
    throw new LiveExamError(400, 'The answer draft contains an invalid question or answer.');
  }
}

export function validateAnswers(answers: Answers, questions: Question[]) {
  const byId = new Map(questions.map(question => [question.id, question]));
  validateDraftAnswers(answers, byId);
}

function validateDraftAnswers(answers: Answers, questions: ReadonlyMap<string, GradingQuestion>) {
  for (const [id, selections] of Object.entries(answers)) validateSelections(questions.get(id), selections);
}

export async function saveLiveExam(id: string, user: Candidate, draft: Draft) {
  const version = await queryOne<PaperVersion>(`SELECT a.schedule_id, a.quiz_id, p.xmin::text AS paper_version ${owned}`, params(id, user));
  if (!version) throw notFound();
  const paper = await gradingPaper(version, user.organizationId);
  if (!paper) throw new LiveExamError(409, 'This draft is outdated or the exam is closed.');
  validateDraftAnswers(draft.answers, paper.questions);
  const saved = await queryOne(`UPDATE live_exam_attempts SET answers = $4, revision = revision + 1, saved_at = NOW()
    WHERE id = (SELECT a.id ${owned} AND s.is_active AND c.is_published AND p.xmin::text = $6) AND revision = $5
      AND completed_at IS NULL AND deadline > NOW() RETURNING revision, saved_at AS "savedAt"`,
    [...params(id, user), JSON.stringify(draft.answers), draft.revision, version.paper_version]);
  if (!saved) throw new LiveExamError(409, 'This draft is outdated or the exam is closed.');
  return saved;
}

export async function submitLiveExam(id: string, user: Candidate, draft?: Draft, events: ProctorEvent[] = [], receivedAt = new Date()) {
  const scope = params(id, user);
  for (let read = 0; read < 3; read++) {
    const attempt = await timed('dbSubmitRead', () => queryOne(`SELECT a.revision, a.result, p.passing_marks, p.show_results,
      s.is_active, c.is_published, (a.deadline <= $4::timestamptz) AS expired,
      a.schedule_id, a.quiz_id, p.xmin::text AS paper_version,
      CASE WHEN a.result IS NULL AND (NOT $5::boolean OR a.deadline <= $4::timestamptz) THEN a.answers END AS answers
      ${owned}`, [...scope, receivedAt, Boolean(draft)]));
    if (!attempt) throw notFound();
    if (attempt.result) return attempt.result;
    if (!attempt.is_active || !attempt.is_published) throw new LiveExamError(409, 'This exam session is paused or closed.');
    if (!attempt.expired && draft && draft.revision !== attempt.revision) throw new LiveExamError(409, 'This draft is outdated. Reload your saved answers before submitting.');
    const finalDraft = attempt.expired ? undefined : draft;
    const answers: Answers = finalDraft?.answers ?? attempt.answers;
    const paper = await gradingPaper(attempt, user.organizationId);
    if (!paper) continue;
    validateDraftAnswers(answers, paper.questions);
    let score = 0;
    for (const [questionId, question] of paper.questions) {
      const selections = answers[questionId];
      if (!selections?.length) continue;
      const matched = selections.length === question.correct.length && selections.every(value =>
        question.correct.includes(question.type === 'NUMERIC' ? String(Number(value)) : value));
      score += matched ? question.marks : -question.penalty;
    }
    const { totalMarks } = paper;
    const percentage = totalMarks ? score * 100 / totalMarks : 0;
    const passed = percentage >= attempt.passing_marks;
    const result = { attemptId: id, submitted: true, usedSavedDraft: attempt.expired, ...(attempt.show_results && { score, totalMarks, passed }) };
    // Grade outside a locked transaction, then update the receipt, grade and events in one atomic statement.
    // A concurrent autosave or submit invalidates this revision, so re-read before returning a result.
    const saved = await timed('dbSubmitWriteReceipt', () => execute(`WITH completed AS (
      UPDATE live_exam_attempts target SET completed_at = NOW(), result = $5,
        answers = CASE WHEN $4::jsonb IS NULL OR target.answers = $4 THEN target.answers ELSE $4 END
      FROM (SELECT a.id, s.course_id ${owned} AND s.is_active AND c.is_published AND p.xmin::text = $15) authorized
      WHERE target.id = authorized.id AND target.completed_at IS NULL AND target.revision = $6
        AND (target.deadline <= $7::timestamptz) = $8
      RETURNING target.id, target.user_id, target.quiz_id, authorized.course_id, target.schedule_id,
        target.answers, target.started_at, target.completed_at, target.deadline
    ), recorded AS (
      INSERT INTO live_exam_proctor_events (attempt_id,event_id,kind)
      SELECT completed.id,event.id,event.kind FROM completed
      CROSS JOIN unnest($13::uuid[],$14::varchar[]) AS event(id,kind) ON CONFLICT DO NOTHING
    )
    INSERT INTO quiz_attempts (id,user_id,quiz_id,course_id,exam_schedule_id,score,total_marks,percentage,passed,answers,started_at,completed_at,time_spent_seconds)
    SELECT id::text,user_id,quiz_id,course_id,schedule_id,$9,$10,$11,$12,answers,started_at,completed_at,
      GREATEST(0, EXTRACT(EPOCH FROM (LEAST($7::timestamptz,deadline)-started_at))::int)
    FROM completed`,
    [...scope, finalDraft ? JSON.stringify(finalDraft.answers) : null, JSON.stringify(result), attempt.revision,
      receivedAt, attempt.expired, score, totalMarks, percentage, passed, events.map(event => event.id), events.map(event => event.kind), attempt.paper_version]));
    if (saved.rowCount === 1) return result;
  }
  throw new LiveExamError(409, 'This draft is outdated or the exam is closed. Reload your saved answers before submitting.');
}

export async function recordLivePresence(id: string, user: Candidate, events: ProctorEvent[]) {
  const presence = await queryOne(`WITH candidate AS (SELECT a.id ${owned} AND s.is_active AND c.is_published AND a.completed_at IS NULL),
    heartbeat AS (UPDATE live_exam_attempts SET last_seen_at = NOW() WHERE id IN (SELECT id FROM candidate)
      AND completed_at IS NULL AND (last_seen_at IS NULL OR last_seen_at < NOW() - interval '10 seconds')),
    recorded AS (INSERT INTO live_exam_proctor_events (attempt_id,event_id,kind)
      SELECT candidate.id,event.id,event.kind FROM candidate CROSS JOIN unnest($4::uuid[],$5::varchar[]) AS event(id,kind)
      ON CONFLICT DO NOTHING)
    SELECT id FROM candidate`, [...params(id, user), events.map(event => event.id), events.map(event => event.kind)]);
  if (!presence) throw notFound();
  return { serverTime: new Date().toISOString(), acknowledged: events.map(event => event.id) };
}

export function isLiveQuiz(quizId: string) {
  return queryOne('SELECT 1 FROM live_exam_papers WHERE quiz_id = $1 LIMIT 1', [quizId]);
}
