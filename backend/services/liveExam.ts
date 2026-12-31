import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { execute, query, queryOne, withTransaction } from '../config/database';
import { timed } from '../config/requestTiming';

type Answers = Record<string, string[]>;
type Candidate = { userId: string; organizationId: string };
type Draft = { revision: number; answers: Answers };
type ProctorEvent = { id: string; kind: string };
type Question = { id: string; text: string; type: 'MCQ' | 'MSQ' | 'NUMERIC'; options: { id: string; text: string }[]; correct: string[]; marks: number; penalty: number };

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

export function validateAnswers(answers: Answers, questions: Question[]) {
  const byId = new Map(questions.map(question => [question.id, question]));
  for (const [id, selections] of Object.entries(answers)) {
    const question = byId.get(id);
    if (!question || (question.type !== 'MSQ' && selections.length > 1) || selections.length !== new Set(selections).size ||
        selections.some(selection => question.type === 'NUMERIC' ? !selection.trim() || !Number.isFinite(Number(selection)) :
          !question.options.some(option => option.id === selection))) {
      throw new LiveExamError(400, 'The answer draft contains an invalid question or answer.');
    }
  }
}

export async function saveLiveExam(id: string, user: Candidate, draft: Draft) {
  const paper = await queryOne(`SELECT p.questions ${owned}`, params(id, user));
  if (!paper) throw notFound();
  validateAnswers(draft.answers, paper.questions);
  const saved = await queryOne(`UPDATE live_exam_attempts SET answers = $4, revision = revision + 1, saved_at = NOW()
    WHERE id = (SELECT a.id ${owned} AND s.is_active AND c.is_published) AND revision = $5
      AND completed_at IS NULL AND deadline > NOW() RETURNING revision, saved_at AS "savedAt"`,
    [...params(id, user), JSON.stringify(draft.answers), draft.revision]);
  if (!saved) throw new LiveExamError(409, 'This draft is outdated or the exam is closed.');
  return saved;
}

export async function submitLiveExam(id: string, user: Candidate, draft?: Draft, events: ProctorEvent[] = [], receivedAt = new Date()) {
  return withTransaction(async client => {
    const { rows: [attempt] } = await timed('dbSubmitReadAndLock', () => client.query(`SELECT a.*, p.questions, p.passing_marks, p.show_results,
      s.course_id, s.is_active, c.is_published, (a.deadline <= $4::timestamptz) AS expired ${owned} FOR UPDATE OF a`, [...params(id, user), receivedAt]));
    if (!attempt) throw notFound();
    if (attempt.result) return attempt.result;
    if (!attempt.is_active || !attempt.is_published) throw new LiveExamError(409, 'This exam session is paused or closed.');
    if (!attempt.expired && draft && draft.revision !== attempt.revision) throw new LiveExamError(409, 'This draft is outdated. Reload your saved answers before submitting.');
    const answers: Answers = (!attempt.expired && draft ? draft.answers : attempt.answers);
    const questions: Question[] = attempt.questions;
    validateAnswers(answers, questions);
    const score = questions.reduce((total, q) => {
      const selected = answers[q.id] ?? [];
      if (!selected.length) return total;
      const matched = selected.length === q.correct.length && selected.every(value => q.correct.includes(q.type === 'NUMERIC' ? String(Number(value)) : value));
      return total + (matched ? q.marks : -q.penalty);
    }, 0);
    const totalMarks = questions.reduce((total, q) => total + q.marks, 0);
    const percentage = totalMarks ? score * 100 / totalMarks : 0;
    const passed = percentage >= attempt.passing_marks;
    const result = { attemptId: id, submitted: true, usedSavedDraft: attempt.expired, ...(attempt.show_results && { score, totalMarks, passed }) };
    if (events.length) await timed('dbSubmitEvents', () => client.query(`INSERT INTO live_exam_proctor_events (attempt_id,event_id,kind)
      SELECT $1,event.id,event.kind FROM unnest($2::uuid[],$3::varchar[]) AS event(id,kind) ON CONFLICT DO NOTHING`,
      [id, events.map(event => event.id), events.map(event => event.kind)]));
    await timed('dbSubmitWriteReceipt', () => client.query(`WITH grade AS (
      INSERT INTO quiz_attempts (id,user_id,quiz_id,course_id,exam_schedule_id,score,total_marks,percentage,passed,answers,started_at,completed_at,time_spent_seconds)
      VALUES ($1::uuid::text,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),GREATEST(0, EXTRACT(EPOCH FROM (LEAST($14::timestamptz,$12::timestamptz)-$11::timestamptz))::int))
      RETURNING id
    )
    UPDATE live_exam_attempts SET completed_at = NOW(), answers = $10, result = $13
    FROM grade WHERE live_exam_attempts.id = grade.id::uuid`,
      [id, user.userId, attempt.quiz_id, attempt.course_id, attempt.schedule_id, score, totalMarks, percentage, passed,
        JSON.stringify(answers), attempt.started_at, attempt.deadline, JSON.stringify(result), receivedAt]));
    return result;
  });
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
