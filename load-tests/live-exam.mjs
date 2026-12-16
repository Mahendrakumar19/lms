import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { Trend } from 'k6/metrics';

const base = (__ENV.EXAM_API_URL || '').replace(/\/$/, '');
const host = /^https?:\/\/([^/:]+)(?::\d+)?\/api$/.exec(base)?.[1];
if (__ENV.EXAM_LOAD_TEST !== 'staging' || !host || host !== __ENV.EXAM_STAGING_HOST) {
  throw new Error('Explicitly identify an authorized staging API using EXAM_LOAD_TEST=staging and EXAM_STAGING_HOST.');
}

function positiveInteger(name, fallback) {
  const value = Number(__ENV[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`Set ${name} to a positive integer.`);
  return value;
}

const students = positiveInteger('EXAM_STUDENTS', 30000);
const expected = positiveInteger('EXAM_EXPECTED_ITERATIONS', students);
const release = positiveInteger('EXAM_RELEASE_AT_EPOCH_MS');
const finalRelease = positiveInteger('EXAM_SUBMIT_AT_EPOCH_MS');
if (finalRelease - release < 10000 || release <= Date.now()) throw new Error('Set a future start barrier and leave at least ten seconds before the submit barrier.');
if (!__ENV.EXAM_COURSE_ID || !__ENV.EXAM_SESSION_ID || !__ENV.EXAM_QUIZ_ID || !__ENV.EXAM_TOKEN_FILE) {
  throw new Error('Supply the live exam course, schedule, quiz and synthetic-student token file.');
}
const tokens = new SharedArray('synthetic students', () => {
  const records = JSON.parse(open(__ENV.EXAM_TOKEN_FILE));
  if (!Array.isArray(records) || records.length < students || new Set(records).size !== records.length || records.some(token => typeof token !== 'string' || !token)) {
    throw new Error('The token file must contain one distinct access token per enrolled staging student.');
  }
  return records;
});
const entry = `${base}/exams/modules/${encodeURIComponent(__ENV.EXAM_COURSE_ID)}/sessions/${encodeURIComponent(__ENV.EXAM_SESSION_ID)}/conduct`;
const startDelay = new Trend('live_start_dispatch_delay', true);
const submitDelay = new Trend('live_submit_dispatch_delay', true);

export const options = {
  discardResponseBodies: true,
  scenarios: { exam: { executor: 'per-vu-iterations', vus: students, iterations: 1,
    maxDuration: `${Math.ceil((finalRelease - Date.now()) / 1000) + 180}s` } },
  thresholds: {
    checks: ['rate==1'], iterations: [`count==${expected}`], http_req_failed: ['rate==0'],
    live_start_dispatch_delay: ['p(95)<1000'], live_submit_dispatch_delay: ['p(95)<1000'],
    'http_req_duration{operation:enter}': ['p(95)<1500'],
    'http_req_duration{operation:save}': ['p(95)<1500'],
    'http_req_duration{operation:submit}': ['p(95)<2000'],
  },
};

function waitUntil(time) {
  const ms = time - Date.now();
  if (ms > 0) sleep(ms / 1000);
}

function data(response) {
  try { return response.status === 200 ? response.json('data') : null; } catch { return null; }
}

export default function () {
  const index = exec.vu.idInTest - 1;
  const headers = { Authorization: `Bearer ${tokens[index]}`, 'Content-Type': 'application/json' };
  const json = operation => ({ headers, responseType: 'text', tags: { name: `live_${operation}`, operation } });
  waitUntil(release);
  startDelay.add(Math.max(0, Date.now() - release));
  const entered = data(http.post(entry, JSON.stringify({ quizId: __ENV.EXAM_QUIZ_ID }), json('enter')));
  if (!check(entered, { 'candidate obtained a live attempt': value => Boolean(value?.attemptId) })) return;
  const attempt = `${base}/exams/live/${entered.attemptId}`;
  const opened = data(http.get(attempt, json('open')));
  if (!check(opened, { 'live paper has questions and a revision': value => value?.questions?.length > 0 && Number.isInteger(value.revision) })) return;
  const question = opened.questions[0];
  const answers = { [question.id]: [question.type === 'NUMERIC' ? '0' : question.options[0].id] };
  const draft = { answers, revision: opened.revision };

  // Spread the steady-state autosave over the available exam interval.
  const saveSpread = Math.max(1, finalRelease - release - 12000);
  const saveAt = release + 5000 + (index / students) * saveSpread;
  waitUntil(saveAt);
  const saved = data(http.put(`${attempt}/answers`, JSON.stringify(draft), json('save')));
  check(saved, { 'answer draft persisted': value => value?.revision === draft.revision + 1 });
  if (saved) draft.revision = saved.revision;

  waitUntil(finalRelease);
  submitDelay.add(Math.max(0, Date.now() - finalRelease));
  const submitted = data(http.post(`${attempt}/submit`, JSON.stringify({ draft }), json('submit')));
  check(submitted, { 'final receipt persisted': value => value?.submitted === true && value.attemptId === entered.attemptId && value.usedSavedDraft === false });
}
