import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { Counter, Trend } from 'k6/metrics';

const base = (__ENV.EXAM_API_URL || '').replace(/\/$/, '');
const host = /^https:\/\/([a-z0-9.-]+)(?::\d+)?\/api$/i.exec(base)?.[1];
const staging = __ENV.EXAM_LOAD_TEST === 'staging' && host && host === __ENV.EXAM_STAGING_HOST;
const local = __ENV.EXAM_LOAD_TEST === 'local' && base === 'http://127.0.0.1:55445/api';
if (!staging && !local) {
  throw new Error('Set EXAM_LOAD_TEST=staging and identify the authorized HTTPS staging host, or use the isolated loopback pilot.');
}

function positiveInteger(name, fallback) {
  const value = Number(__ENV[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`Set ${name} to a positive integer.`);
  return value;
}

const students = positiveInteger('EXAM_STUDENTS', 30000);
const shards = positiveInteger('EXAM_SHARD_COUNT', 1);
const shard = positiveInteger('EXAM_SHARD_NUMBER', 1);
if (shards > students || shard > shards) throw new Error('Each generator needs a unique shard number from 1 to EXAM_SHARD_COUNT.');
const offset = Math.floor((shard - 1) * students / shards);
const shardStudents = Math.floor(shard * students / shards) - offset;
const expected = positiveInteger('EXAM_EXPECTED_ITERATIONS', shardStudents);
const release = positiveInteger('EXAM_RELEASE_AT_EPOCH_MS');
const saveRelease = positiveInteger('EXAM_AUTOSAVE_AT_EPOCH_MS');
const finalRelease = positiveInteger('EXAM_SUBMIT_AT_EPOCH_MS');
if (expected !== shardStudents) throw new Error('Each shard must complete exactly one iteration per assigned student.');
if (release <= Date.now() || saveRelease - release < 10000 || finalRelease - saveRelease < 10000) {
  throw new Error('Set future start, autosave, and submit barriers with at least ten seconds between phases.');
}
if (!__ENV.EXAM_COURSE_ID || !__ENV.EXAM_SESSION_ID || !__ENV.EXAM_QUIZ_ID || !__ENV.EXAM_TOKEN_FILE) {
  throw new Error('Supply the live exam course, schedule, quiz and synthetic-student token file.');
}
const tokens = new SharedArray('synthetic students', () => {
  const records = JSON.parse(open(__ENV.EXAM_TOKEN_FILE));
  if (!Array.isArray(records) || records.length !== students || new Set(records).size !== records.length || records.some(token => typeof token !== 'string' || !token)) {
    throw new Error('The token file must contain one distinct access token per enrolled staging student.');
  }
  return records;
});
const session = `${base}/exams/modules/${encodeURIComponent(__ENV.EXAM_COURSE_ID)}/sessions/${encodeURIComponent(__ENV.EXAM_SESSION_ID)}`;
const entry = session + '/conduct';
const startDelay = new Trend('live_start_dispatch_delay', true);
const saveDelay = new Trend('live_autosave_dispatch_delay', true);
const submitDelay = new Trend('live_submit_dispatch_delay', true);
const started = new Counter('live_started');
const opened = new Counter('live_opened');
const autosaved = new Counter('live_autosaved');
const submitted = new Counter('live_submitted');

export const options = {
  discardResponseBodies: true,
  maxRedirects: 0,
  scenarios: { exam: { executor: 'per-vu-iterations', vus: shardStudents, iterations: 1,
    maxDuration: `${Math.ceil((finalRelease - Date.now()) / 1000) + 180}s` } },
  thresholds: {
    checks: ['rate==1'], iterations: [`count==${expected}`], http_req_failed: ['rate==0'],
    live_started: [`count==${expected}`], live_opened: [`count==${expected}`],
    live_autosaved: [`count==${expected}`], live_submitted: [`count==${expected}`],
    live_start_dispatch_delay: ['p(95)<1000'], live_autosave_dispatch_delay: ['p(95)<1000'], live_submit_dispatch_delay: ['p(95)<1000'],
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

export function setup() {
  const details = data(http.get(session, params(offset, 'preflight')));
  if (!details?.session?.live || !details.session.canAttempt || details.session.requiresSeb !== false ||
      details.session.requiresCamera !== true || !details.quizzes?.some(quiz => quiz.id === __ENV.EXAM_QUIZ_ID)) {
    throw new Error('Preflight failed: select an open browser-mode live exam with the seeded quiz.');
  }
  if (Date.now() >= release) throw new Error('Start barrier expired during staging preflight.');
}

function params(index, operation) {
  return {
    headers: { Authorization: `Bearer ${tokens[index]}`, 'Content-Type': 'application/json' },
    responseType: 'text', redirects: 0, tags: { name: `live_${operation}`, operation },
  };
}

export default function () {
  const index = offset + exec.vu.idInTest - 1;
  if (index < offset || index >= offset + shardStudents) throw new Error('Use independent k6 runs for explicit exam sharding.');
  const json = operation => params(index, operation);
  waitUntil(release);
  startDelay.add(Math.max(0, Date.now() - release));
  const entered = data(http.post(entry, JSON.stringify({ quizId: __ENV.EXAM_QUIZ_ID }), json('enter')));
  if (!check(entered, { 'candidate obtained a live attempt': value => Boolean(value?.attemptId) })) return;
  started.add(1);
  const attempt = `${base}/exams/live/${entered.attemptId}`;
  const paper = data(http.get(attempt, json('open')));
  if (!check(paper, { 'live paper has questions and a revision': value => value?.questions?.length > 0 && Number.isInteger(value.revision) })) return;
  opened.add(1);
  const question = paper.questions[0];
  const answers = { [question.id]: [question.type === 'NUMERIC' ? '0' : question.options[0].id] };
  const draft = { answers, revision: paper.revision };

  waitUntil(saveRelease);
  saveDelay.add(Math.max(0, Date.now() - saveRelease));
  const saved = data(http.put(`${attempt}/answers`, JSON.stringify(draft), json('save')));
  if (!check(saved, { 'answer draft persisted': value => value?.revision === draft.revision + 1 })) return;
  draft.revision = saved.revision;
  autosaved.add(1);

  waitUntil(finalRelease);
  submitDelay.add(Math.max(0, Date.now() - finalRelease));
  const receipt = data(http.post(`${attempt}/submit`, JSON.stringify({ draft }), json('submit')));
  if (check(receipt, { 'final receipt persisted': value => value?.submitted === true && value.attemptId === entered.attemptId && value.usedSavedDraft === false })) {
    submitted.add(1);
  }
}
