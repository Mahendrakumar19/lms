import type { PoolClient } from 'pg';
import { execute, query, queryOne, withTransaction } from '../config/database';
import { examSecurityDB, systemDB } from '../dbPostgres';
import { controlEnabled, systemControls } from '../middleware/systemControls';
import { LiveExamError, toQuestion, validateAnswers } from './liveExam';

// The online admission exam: one session per admit card, answered by the student who owns the admission form.

type Student = { userId: string; email: string; organizationId: string };
type Device = { ip?: string; userAgent?: string };
type Draft = { answers: Record<string, string[]>; markedForReview?: string[]; currentQuestionIndex?: number };
type ExamEvent = { type: string; message?: string };
type Run = (sql: string, params: any[]) => Promise<any[]>;

// Shift dates and times carry no zone of their own.
const TIME_ZONE = process.env.EXAM_TIME_ZONE || 'Asia/Kolkata';
// Lets the save or submit sent as the clock reaches zero arrive.
const GRACE_MS = 15_000;
const FINISHED = ['COMPLETED', 'AUTO_SUBMITTED', 'TERMINATED', 'EXPIRED'];
// Event type -> the session counter it raises. Only these count towards automatic submission.
const VIOLATIONS: Record<string, string> = {
  tab_switch: 'tab_switches_count', copy_paste: 'copy_paste_attempts', devtools_open: 'devtools_opened_count',
};
export const EXAM_EVENTS = ['tab_switch', 'copy_paste', 'devtools_open', 'camera_on', 'camera_blocked'] as const;

const SESSION = `SELECT s.*, f.exam_id, f.status AS form_status, c.title AS exam_title, c.description AS exam_description,
    ac.roll_number, ac.candidate_name, ac.admit_card_number, ac.center_name, sh.shift_name, sh.is_active AS shift_active,
    (sh.shift_date + sh.start_time) AT TIME ZONE $1 AS opens_at,
    (sh.shift_date + sh.end_time + CASE WHEN sh.end_time <= sh.start_time THEN interval '1 day' ELSE interval '0' END) AT TIME ZONE $1 AS closes_at,
    clock_timestamp() AS server_time
  FROM online_exam_sessions s
  JOIN admission_forms f ON f.id = s.form_id
  JOIN courses c ON c.id = f.exam_id
  JOIN admit_cards ac ON ac.id = s.admit_card_id
  JOIN exam_shifts sh ON sh.id = ac.exam_shift_id`;
const OWNED = `f.email = $2 AND COALESCE(c.organization_id, 'default-org') = $3`;
const owner = (student: Student) => [TIME_ZONE, student.email.toLowerCase(), student.organizationId];

const refuse = (status: number, message: string) => new LiveExamError(status, message);
const time = (value: any) => new Date(value).getTime();
const isOver = (session: any, grace = 0) =>
  Boolean(session.exam_start_time && session.scheduled_end_time) && time(session.server_time) > time(session.scheduled_end_time) + grace;
const secondsLeft = (session: any) => Math.max(0, Math.round((time(session.scheduled_end_time) - time(session.server_time)) / 1000));
const evaluationFailed = (error: any) => console.error('Exam evaluation failed:', error.message);

async function findSession(run: Run, student: Student, by: 'id' | 'session_token', value: string, lock = ''): Promise<any> {
  const [session] = await run(`${SESSION} WHERE ${OWNED} AND s.${by} = $4 ${lock}`, [...owner(student), value]);
  if (!session) throw refuse(404, by === 'id' ? 'Exam session not found.' : 'Invalid exam token.');
  return session;
}
const ownSession = (student: Student, by: 'id' | 'session_token', value: string) => findSession(query, student, by, value);

/** Runs a change on the student's own session while holding its row, so two requests cannot race. */
function withSession<T>(student: Student, by: 'id' | 'session_token', value: string, work: (session: any, run: Run) => Promise<T>): Promise<T> {
  return withTransaction(async (client: PoolClient) => {
    const run: Run = async (sql, params) => (await client.query(sql, params)).rows;
    return work(await findSession(run, student, by, value, 'FOR UPDATE OF s'), run);
  });
}

function assertOpen(session: any) {
  if (session.status === 'TERMINATED') throw refuse(403, 'This exam was ended by the invigilator.');
  if (FINISHED.includes(session.status)) throw refuse(409, 'This exam has already been submitted.');
  if (session.status === 'PAUSED') throw refuse(409, 'This exam is paused. Please speak to the invigilator.');
}

// The paper is the exam course's first quiz with questions. A started session keeps the quiz it began with.
async function loadPaper(session: any, run: Run = query) {
  const pinned = (Object.values(session.draft_answers || {})[0] as any)?.quizId ?? null;
  const [quiz] = await run(`SELECT q.* FROM quizzes q WHERE q.course_id = $1 AND ($2::text IS NULL OR q.id = $2)
    AND EXISTS (SELECT 1 FROM questions x WHERE x.quiz_id = q.id)
    AND ($2::text IS NOT NULL OR NOT EXISTS (SELECT 1 FROM live_exam_papers p WHERE p.quiz_id = q.id))
    ORDER BY q.sequence_number, q.created_at, q.id LIMIT 1`, [session.exam_id, pinned]);
  if (!quiz) throw refuse(409, 'The question paper for this exam is not ready.');
  const rows = await run('SELECT * FROM questions WHERE quiz_id = $1 ORDER BY order_index, id', [quiz.id]);
  return { quiz, questions: rows.map(row => ({ ...toQuestion(row), section: sectionOf(row.tags) })) };
}

function sectionOf(tags: unknown): string {
  let list: any = tags;
  if (typeof list === 'string') { try { list = JSON.parse(list); } catch { list = [list]; } }
  const names = (Array.isArray(list) ? list : []).map(tag => String(tag).toLowerCase());
  return ['Physics', 'Chemistry', 'Mathematics'].find(name => names.includes(name.toLowerCase())) || 'General';
}

async function proctoringRules() {
  const on = async (key: string, fallback: boolean) => controlEnabled(await systemDB.getSettingValue(key, fallback), fallback);
  const enabled = await on('exam.proctoring.enabled', true);
  return {
    enabled,
    forceCamera: enabled && await on('exam.proctoring.force_camera', true),
    faceDetection: false,
    tabSwitchDetection: enabled,
    devToolsDetection: enabled,
    copyPastePrevention: enabled,
    maxViolations: Math.max(1, Number(await systemDB.getSettingValue('exam.proctoring.auto_submit_violations', 3)) || 3),
    sebEnforced: await on('exam.security.seb.enabled', false),
  };
}

function log(session: any, student: Student, eventType: string, severity: 'info' | 'warning' | 'critical', message: string, violations?: number) {
  return examSecurityDB.logProctorEvent({
    attemptId: session.id, userId: student.userId, examId: session.exam_id, eventType, severity, message, violationCountAtEvent: violations,
    timeElapsedSeconds: session.exam_start_time ? Math.round((Date.now() - time(session.exam_start_time)) / 1000) : 0,
  });
}

// ============================================
// BEFORE THE EXAM
// ============================================

/** What the pre-exam check page needs. Available before the shift opens, so equipment can be tested early. */
export async function examEntry(student: Student, token: string) {
  const session = await ownSession(student, 'session_token', token);
  assertOpen(session);
  if (session.form_status !== 'CONFIRMED') throw refuse(403, 'Your application is not confirmed for this exam.');
  const now = time(session.server_time), opens = new Date(session.opens_at), closes = new Date(session.closes_at);
  if (session.exam_start_time ? isOver(session) : now >= time(closes)) throw refuse(409, 'This exam has ended.');
  const { quiz } = await loadPaper(session);
  const rules = await proctoringRules();
  return {
    examId: session.exam_id, attemptId: session.id, token, examTitle: session.exam_title, examDate: opens.toISOString(),
    shiftName: session.shift_name, startTime: opens.toISOString(), endTime: closes.toISOString(), centerName: session.center_name,
    duration: quiz.duration, canStart: now >= time(opens), resuming: Boolean(session.exam_start_time),
    requiresSEB: rules.sebEnforced, requiresCamera: rules.forceCamera, requiresMic: false,
    proctoringLevel: rules.enabled ? 'MEDIUM' : 'NONE', instructions: quiz.description || '',
  };
}

/** Remembers the device until the exam starts; a different one after that is recorded for the invigilator. */
export async function registerDevice(student: Student, token: string, fingerprint: string) {
  const session = await ownSession(student, 'session_token', token);
  assertOpen(session);
  if (session.exam_start_time && session.browser_fingerprint && session.browser_fingerprint !== fingerprint) {
    await log(session, student, 'device_changed', 'critical', 'Exam opened on a different device', session.violation_count);
    return { valid: false, message: 'This is not the device the exam was started on. The invigilator can see this.' };
  }
  await execute('UPDATE online_exam_sessions SET browser_fingerprint = $2, updated_at = NOW() WHERE id = $1', [session.id, fingerprint]);
  return { valid: true, message: 'Device registered for this exam.' };
}

// ============================================
// DURING THE EXAM
// ============================================

async function begin(student: Student, by: 'id' | 'session_token', value: string, device: Device) {
  const { key, initial } = systemControls.exams;
  const startsAllowed = controlEnabled(await systemDB.getSettingValue(key), initial);
  const { session, isNew } = await withSession(student, by, value, async (session, run) => {
    assertOpen(session);
    if (session.exam_start_time && session.scheduled_end_time) return { session, isNew: false };
    const now = time(session.server_time), closes = time(session.closes_at);
    if (session.form_status !== 'CONFIRMED') throw refuse(403, 'Your application is not confirmed for this exam.');
    if (!startsAllowed) throw refuse(503, 'New exam starts are temporarily paused.');
    if (!session.shift_active) throw refuse(409, 'This exam shift is not active.');
    if (now < time(session.opens_at)) throw refuse(409, 'The exam has not started yet.');
    if (now >= closes) throw refuse(409, 'This exam has ended.');
    const { quiz } = await loadPaper(session, run);
    const deadline = Math.min(now + quiz.duration * 60_000, closes);
    const [saved] = await run(`UPDATE online_exam_sessions SET status = 'IN_PROGRESS', login_time = COALESCE(login_time, NOW()),
      exam_start_time = $2, scheduled_end_time = $3, time_remaining_seconds = $4, draft_answers = $5, last_heartbeat_at = NOW(),
      ip_address = $6, user_agent = $7, updated_at = NOW() WHERE id = $1 RETURNING *`,
      [session.id, new Date(now), new Date(deadline), Math.round((deadline - now) / 1000),
        JSON.stringify({ 1: { quizId: quiz.id } }), device.ip || null, device.userAgent || null]);
    return { session: { ...session, ...saved }, isNew: true };
  });
  if (isOver(session)) {
    await timeOut(session.id).catch(evaluationFailed);
    throw refuse(409, 'Your exam time is over. The answers you saved have been submitted.');
  }
  await log(session, student, isNew ? 'exam_started' : 'exam_resumed', 'info', isNew ? 'Exam started' : 'Exam page opened again', session.violation_count);
  return session;
}

/** Same start rules for clients that use the admissions session id rather than the token. */
export const startById = (student: Student, sessionId: string, device: Device) => begin(student, 'id', sessionId, device);

/** Starts the exam, or resumes it with the saved answers and the original end time. */
export async function startExam(student: Student, token: string, device: Device) {
  const session = await begin(student, 'session_token', token, device);
  const { quiz, questions } = await loadPaper(session);
  const saved = [...await latestAnswers(session.id)];
  const position = Number(Object.keys(session.draft_answers || {})[0]) || 1;
  const total = (list: typeof questions) => list.reduce((sum, question) => sum + question.marks, 0);
  return {
    id: session.id, attemptId: session.id, examId: session.exam_id, quizId: quiz.id, token,
    examTitle: session.exam_title, examDescription: session.exam_description || '', instructions: quiz.description || '',
    duration: quiz.duration, totalQuestions: questions.length, totalMarks: total(questions),
    negativeMarking: Math.max(0, ...questions.map(question => question.penalty)), passMarks: quiz.passing_marks,
    startTime: session.exam_start_time, endTime: session.scheduled_end_time, timeRemaining: secondsLeft(session),
    violations: session.violation_count, currentQuestionIndex: Math.min(Math.max(position, 1), questions.length) - 1,
    answers: Object.fromEntries(saved.filter(([, row]) => row.selected.length).map(([id, row]) => [id, row.selected])),
    markedForReview: saved.filter(([, row]) => row.marked).map(([id]) => id),
    proctoring: await proctoringRules(),
    // The answer key stays on the server.
    questions: questions.map((question, index) => ({
      id: question.id, questionNumber: index + 1, questionText: question.text, questionType: question.type,
      options: question.options.map((option, order) => ({ id: option.id, optionText: option.text, optionOrder: order + 1 })),
      marks: question.marks, negativeMarks: question.penalty, sectionName: question.section,
    })),
    sections: [...new Set(questions.map(question => question.section))].map(name => {
      const list = questions.filter(question => question.section === name);
      return { id: name, name, questionCount: list.length, marks: total(list) };
    }),
    studentInfo: { name: session.candidate_name, rollNumber: session.roll_number, admitCardNumber: session.admit_card_number, centerName: session.center_name },
  };
}

async function latestAnswers(sessionId: string) {
  const rows = await query(`SELECT DISTINCT ON (question_id) question_id, selected_option, is_marked_for_review
    FROM online_exam_answers WHERE session_id = $1 ORDER BY question_id, updated_at DESC, created_at DESC`, [sessionId]);
  return new Map(rows.map(row => {
    const value = row.selected_option;
    const selected = (Array.isArray(value) ? value : [value]).filter(item => item !== null && item !== undefined && item !== '').map(String);
    return [row.question_id as string, { selected, marked: row.is_marked_for_review as boolean }];
  }));
}

async function writeDraft(run: Run, session: any, draft: Draft) {
  const { quiz, questions } = await loadPaper(session, run);
  validateAnswers(draft.answers, questions);
  const marked = new Set(draft.markedForReview || []);
  const rows = questions.map((question, index) => ({
    question_id: question.id, seq: index + 1, marked: marked.has(question.id),
    selected: draft.answers[question.id]?.length ? draft.answers[question.id] : null,
  }));
  const params = [session.id, JSON.stringify(rows)];
  const values = `jsonb_to_recordset($2::jsonb) AS v(question_id text, seq int, marked boolean, selected jsonb)`;
  // Only changed questions are written.
  await run(`UPDATE online_exam_answers a SET selected_option = v.selected, is_marked_for_review = v.marked,
      changed_count = a.changed_count + 1, last_changed_at = NOW(), synced_at = NOW(), is_synced = true, updated_at = NOW()
    FROM ${values} WHERE a.session_id = $1 AND a.question_id = v.question_id
      AND (a.selected_option IS DISTINCT FROM v.selected OR a.is_marked_for_review <> v.marked)`, params);
  await run(`INSERT INTO online_exam_answers (session_id, question_id, selected_option, is_marked_for_review, answer_sequence,
      first_answered_at, last_changed_at, synced_at, is_synced)
    SELECT $1::text, v.question_id, v.selected, v.marked, v.seq, NOW(), NOW(), NOW(), true FROM ${values}
    WHERE (v.selected IS NOT NULL OR v.marked)
      AND NOT EXISTS (SELECT 1 FROM online_exam_answers a WHERE a.session_id = $1::text AND a.question_id = v.question_id)`, params);
  // The single key is the current question number: the invigilator screen reads it as the student's position.
  const position = Math.min(draft.currentQuestionIndex ?? 0, questions.length - 1) + 1;
  await run(`UPDATE online_exam_sessions SET draft_answers = $2, answers_synced_count = $3, last_answer_sync_at = NOW(),
      last_heartbeat_at = NOW(), time_remaining_seconds = $4, updated_at = NOW() WHERE id = $1`,
    [session.id, JSON.stringify({ [position]: { quizId: quiz.id } }), rows.filter(row => row.selected).length, secondsLeft(session)]);
}

export function saveExam(student: Student, sessionId: string, draft: Draft) {
  return withSession(student, 'id', sessionId, async (session, run) => {
    assertOpen(session);
    if (!session.exam_start_time) throw refuse(409, 'This exam has not been started.');
    if (isOver(session, GRACE_MS)) throw refuse(409, 'Your exam time is over.');
    await writeDraft(run, session, draft);
    return { savedAt: new Date().toISOString(), timeRemaining: secondsLeft(session), violations: session.violation_count };
  });
}

const closeSession = (run: Run, sessionId: string, autoReason: string | null) =>
  run(`UPDATE online_exam_sessions SET status = CASE WHEN $2::text IS NULL THEN 'COMPLETED' ELSE 'AUTO_SUBMITTED' END,
      exam_end_time = LEAST(NOW(), scheduled_end_time), time_remaining_seconds = 0, auto_submitted = $2::text IS NOT NULL,
      auto_submit_reason = $2, updated_at = NOW()
    WHERE id = $1 AND status NOT IN ('COMPLETED','AUTO_SUBMITTED','TERMINATED','EXPIRED')`, [sessionId, autoReason]);

/** Hands in the exam once. Repeating the call changes nothing and returns the same receipt. */
export async function submitExam(student: Student, sessionId: string, draft?: Draft) {
  const { session, changed, late } = await withSession(student, 'id', sessionId, async (session, run) => {
    if (FINISHED.includes(session.status)) return { session, changed: false, late: false };
    assertOpen(session);
    if (!session.exam_start_time) throw refuse(409, 'This exam has not been started.');
    const late = isOver(session, GRACE_MS);
    if (draft && !late) await writeDraft(run, session, draft);
    await closeSession(run, session.id, isOver(session) ? 'Time expired' : null);
    return { session, changed: true, late };
  });
  if (changed) {
    await log(session, student, 'exam_submitted', 'info', 'Exam submitted', session.violation_count);
    // The submission stands even if marking fails; publishing marks whatever is still unmarked.
    await evaluateSession(sessionId).catch(evaluationFailed);
  }
  return { attemptId: sessionId, submitted: true, alreadySubmitted: !changed, usedSavedAnswers: late };
}

/** Records what the exam page detected and hands the exam in when the violation limit is reached. */
export async function recordEvents(student: Student, sessionId: string, events: ExamEvent[]) {
  const rules = await proctoringRules();
  const { session, before, violations, closed, autoSubmitted } = await withSession(student, 'id', sessionId, async (session, run) => {
    const before: number = session.violation_count;
    const finished = FINISHED.includes(session.status);
    if (finished || !session.exam_start_time || !rules.enabled) return { session, before, violations: before, closed: finished, autoSubmitted: false };
    const count = (type: string) => events.filter(event => event.type === type).length;
    const counted = Object.keys(VIOLATIONS).reduce((sum, type) => sum + count(type), 0);
    const camera = events.filter(event => event.type.startsWith('camera_')).pop();
    await run(`UPDATE online_exam_sessions SET ${Object.entries(VIOLATIONS).map(([type, column]) => `${column} = ${column} + ${count(type)}`).join(', ')},
        violation_count = $2, camera_access_granted = COALESCE($3, camera_access_granted), last_heartbeat_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [session.id, before + counted, camera ? camera.type === 'camera_on' : null]);
    const autoSubmitted = counted > 0 && before + counted >= rules.maxViolations;
    if (autoSubmitted) await closeSession(run, session.id, 'Too many proctoring violations');
    return { session, before, violations: before + counted, closed: autoSubmitted, autoSubmitted };
  });
  if (rules.enabled && (!closed || autoSubmitted)) {
    let seen = before;
    for (const event of events) {
      if (VIOLATIONS[event.type]) seen++;
      await log(session, student, event.type, event.type === 'camera_on' ? 'info' : 'warning', event.message || event.type, seen);
    }
  }
  if (autoSubmitted) {
    await log(session, student, 'auto_submit', 'critical', 'Exam submitted automatically: too many proctoring violations', violations);
    await evaluateSession(sessionId).catch(evaluationFailed);
  }
  return { violations, maxViolations: rules.maxViolations, closed };
}

// ============================================
// MARKING AND RESULTS
// ============================================

async function timeOut(sessionId: string, evaluatedBy?: string) {
  await closeSession(query, sessionId, 'Time expired');
  await evaluateSession(sessionId, evaluatedBy);
}

/** Marks a finished session against the whole paper and stores the result. Marking again updates it and keeps its publication state. */
export async function evaluateSession(sessionId: string, evaluatedBy?: string): Promise<void> {
  const session = await queryOne(`${SESSION} WHERE s.id = $2`, [TIME_ZONE, sessionId]);
  if (!session) throw refuse(404, 'Exam session not found.');
  if (!FINISHED.includes(session.status)) {
    if (!isOver(session, GRACE_MS)) throw refuse(409, 'This exam has not been submitted yet.');
    return timeOut(sessionId, evaluatedBy);
  }
  const { questions } = await loadPaper(session);
  const answers = await latestAnswers(sessionId);
  const subjects: Record<string, number> = { Physics: 0, Chemistry: 0, Mathematics: 0 };
  let score = 0, correct = 0, incorrect = 0;
  for (const question of questions) {
    const selected = answers.get(question.id)?.selected ?? [];
    if (!selected.length) continue;
    const given = new Set(selected.map(value => question.type === 'NUMERIC' ? String(Number(value))
      : question.options.find(option => option.id === value)?.id ?? question.options[Number(value)]?.id));
    const right = given.size === question.correct.length && question.correct.every(value => given.has(value));
    if (right) correct++; else incorrect++;
    const marks = right ? question.marks : -question.penalty;
    score += marks;
    if (question.section in subjects) subjects[question.section] += marks;
  }
  const possible = questions.reduce((sum, question) => sum + question.marks, 0);
  const columns = ['session_id', 'total_questions', 'attempted_questions', 'correct_answers', 'incorrect_answers', 'unanswered_questions',
    'marked_for_review', 'physics_score', 'chemistry_score', 'mathematics_score', 'total_score', 'max_possible_score', 'percentage', 'evaluated_by'];
  await execute(`INSERT INTO exam_results (form_id, ${columns.join(', ')}, evaluated_at)
    VALUES ($1, ${columns.map((_, index) => `$${index + 2}`).join(', ')}, NOW())
    ON CONFLICT (form_id) DO UPDATE SET ${columns.map(column => `${column} = EXCLUDED.${column}`).join(', ')}, evaluated_at = NOW(), updated_at = NOW()`,
    [session.form_id, session.id, questions.length, correct + incorrect, correct, incorrect, questions.length - correct - incorrect,
      [...answers.values()].filter(row => row.marked).length, subjects.Physics, subjects.Chemistry, subjects.Mathematics,
      score, possible, possible ? Math.round(score * 10000 / possible) / 100 : 0, evaluatedBy ?? null]);
}

/** Marks every finished or timed-out session of an exam that has no result yet. Returns the sessions that could not be marked. */
export async function evaluatePending(examId: string, evaluatedBy?: string): Promise<string[]> {
  const pending = await query(`SELECT s.id FROM online_exam_sessions s JOIN admission_forms f ON f.id = s.form_id
    WHERE f.exam_id = $1 AND NOT EXISTS (SELECT 1 FROM exam_results r WHERE r.form_id = s.form_id)
      AND (s.status IN ('COMPLETED','AUTO_SUBMITTED') OR (s.status IN ('IN_PROGRESS','PAUSED') AND s.exam_start_time IS NOT NULL
        AND s.scheduled_end_time < NOW() - interval '${GRACE_MS} milliseconds'))`, [examId]);
  const failed: string[] = [];
  for (const { id } of pending) {
    await evaluateSession(id, evaluatedBy).catch(error => { failed.push(id); evaluationFailed(error); });
  }
  return failed;
}

/** Students see a result once it is published, or straight away while "Immediate Result Declaration" is on. */
export async function resultVisible(result: any): Promise<boolean> {
  if (!result || !['PROVISIONAL', 'FINAL'].includes(result.result_status)) return false;
  return Boolean(result.published_at) || controlEnabled(await systemDB.getSettingValue('exam.result.immediate', true), true);
}

async function resultOf(session: any) {
  const base = {
    id: session.id, attemptId: session.id, examId: session.exam_id, type: 'admission', quizTitle: session.exam_title, courseTitle: session.exam_title,
    rollNumber: session.roll_number, candidateName: session.candidate_name, centerName: session.center_name, submittedAt: session.exam_end_time,
    timeTaken: session.exam_start_time && session.exam_end_time ? Math.round((time(session.exam_end_time) - time(session.exam_start_time)) / 1000) : 0,
  };
  if (!FINISHED.includes(session.status)) return { ...base, status: 'IN_PROGRESS', token: session.session_token };
  const result = await queryOne('SELECT * FROM exam_results WHERE form_id = $1', [session.form_id]);
  if (!await resultVisible(result)) return { ...base, status: session.status === 'TERMINATED' ? 'TERMINATED' : 'AWAITING_RESULT' };
  const number = (value: any) => value === null || value === undefined ? null : Number(value);
  return {
    ...base, status: result.result_status, score: number(result.total_score), totalMarks: number(result.max_possible_score),
    percentage: number(result.percentage), totalQuestions: result.total_questions, correctAnswers: result.correct_answers,
    wrongAnswers: result.incorrect_answers, unanswered: result.unanswered_questions,
    rank: result.all_india_rank, percentile: number(result.all_india_percentile), qualified: result.is_qualified,
    subjects: [['Physics', result.physics_score], ['Chemistry', result.chemistry_score], ['Mathematics', result.mathematics_score]]
      .filter(([, value]) => Number(value)).map(([name, value]) => ({ name, score: Number(value) })),
  };
}

async function settled(session: any, student: Student) {
  if (FINISHED.includes(session.status) || !isOver(session, GRACE_MS)) return session;
  await timeOut(session.id).catch(evaluationFailed);
  return ownSession(student, 'id', session.id);
}

export const examResult = async (student: Student, sessionId: string) =>
  resultOf(await settled(await ownSession(student, 'id', sessionId), student));

export async function examResults(student: Student) {
  const sessions = await query(`${SESSION} WHERE ${OWNED} AND s.status <> 'NOT_STARTED' ORDER BY s.created_at DESC`, owner(student));
  return Promise.all(sessions.map(async session => resultOf(await settled(session, student))));
}
