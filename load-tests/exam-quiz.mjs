import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';

const base = (__ENV.EXAM_API_URL || '').replace(/\/$/, '');
const host = /^https?:\/\/([^/:]+)(?::\d+)?\/api$/.exec(base)?.[1];
if (__ENV.EXAM_LOAD_TEST !== 'staging' || !host || host !== __ENV.EXAM_STAGING_HOST) {
  throw new Error('Set EXAM_LOAD_TEST=staging and explicitly identify the staging API host.');
}
const course = encodeURIComponent(__ENV.EXAM_COURSE_ID || '');
const quiz = encodeURIComponent(__ENV.EXAM_QUIZ_ID || '');
const sessionId = __ENV.EXAM_SESSION_ID || '';
const session = encodeURIComponent(sessionId);
if (!course || !quiz || !session || !__ENV.EXAM_TOKEN_FILE) throw new Error('Set the course, quiz, session and token file for disposable staging fixtures.');

function integer(name, fallback, minimum) {
  const value = Number(__ENV[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < minimum) throw new Error(`Invalid ${name}`);
  return value;
}

const students = integer('EXAM_STUDENTS', 30_000, 1);
const startWindow = integer('EXAM_START_WINDOW_SECONDS', 60, 1);
const holdSeconds = integer('EXAM_HOLD_SECONDS', 900, 1);
const submitWindow = integer('EXAM_SUBMIT_WINDOW_SECONDS', 30, 1);
const releaseAt = integer('EXAM_RELEASE_AT_EPOCH_MS', 0, 0);
const expectedIterations = integer('EXAM_EXPECTED_ITERATIONS', students, 1);
const tokens = new SharedArray('staging JWTs', () => {
  const values = JSON.parse(open(__ENV.EXAM_TOKEN_FILE));
  if (!Array.isArray(values) || values.length < students || new Set(values).size !== values.length || values.some(value => typeof value !== 'string' || !value)) {
    throw new Error('Supply a JSON array containing one distinct staging student access token per VU.');
  }
  return values;
});

export const options = {
  discardResponseBodies: true,
  scenarios: {
    exam: {
      executor: 'per-vu-iterations', vus: students, iterations: 1,
      maxDuration: `${startWindow + holdSeconds + submitWindow + 180}s`,
    },
  },
  thresholds: {
    checks: ['rate==1'],
    iterations: [`count==${expectedIterations}`],
    http_req_failed: ['rate==0'],
    'http_req_duration{operation:conduct}': ['p(95)<1500'],
    'http_req_duration{operation:quiz_open}': ['p(95)<1500'],
    'http_req_duration{operation:quiz_submit}': ['p(95)<2000'],
  },
};

function waitUntil(milliseconds) {
  const delay = milliseconds - Date.now();
  if (delay > 0) sleep(delay / 1000);
}

export default function () {
  const index = exec.vu.idInTest - 1;
  const headers = { Authorization: `Bearer ${tokens[index]}`, 'Content-Type': 'application/json' };
  const endpoint = `${base}/exams/modules/${course}`;
  const release = releaseAt || exec.scenario.startTime;
  waitUntil(release + (index / students) * startWindow * 1000);

  const conduct = http.post(`${endpoint}/sessions/${session}/conduct`, '{}', { headers, tags: { name: 'exam_conduct', operation: 'conduct' } });
  if (!check(conduct, { 'session opens for enrolled student': response => response.status === 200 })) return;

  const opened = http.get(`${endpoint}/quiz/${quiz}`, { headers, responseType: 'text', tags: { name: 'quiz_open', operation: 'quiz_open' } });
  let questions;
  if (opened.status === 200) {
    try { questions = opened.json('data.quiz.questions') ?? opened.json('data.questions'); } catch { /* checked below */ }
  }
  if (!check(questions, { 'published quiz has questions': list => Array.isArray(list) && list.length > 0 })) return;

  const answers = {};
  for (const question of questions) answers[question.id] = 0;
  const submitAt = release + (startWindow + holdSeconds) * 1000 + (index / students) * submitWindow * 1000;
  waitUntil(submitAt);
  const submitted = http.post(`${endpoint}/quiz/${quiz}/submit`, JSON.stringify({ answers, timeSpentSeconds: holdSeconds, scheduleId: sessionId }), {
    headers, responseType: 'text', tags: { name: 'quiz_submit', operation: 'quiz_submit' },
  });
  check(submitted, { 'submission acknowledged': response => response.status === 200 && response.json('success') === true });
}
