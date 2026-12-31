const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createArrivalAudit } = require('./arrival-audit.cjs');

const startPath = '/api/exams/modules/course/sessions/schedule/conduct';
const attemptPath = '/api/exams/live/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const plan = { start: 10000, save: 20000, submit: 30000 };

test('counts each synthetic candidate once and uses the half-open first-second window', () => {
  const audit = createArrivalAudit({ course: 'course', schedule: 'schedule', tokens: ['a', 'b'] });
  audit.configure(plan, 0);
  audit.record('POST', startPath, 'Bearer a', 10000);
  audit.record('POST', startPath, 'Bearer a', 10001);
  audit.record('POST', startPath, 'Bearer b', 10999);
  audit.record('PUT', attemptPath + '/answers', 'Bearer a', 19999);
  audit.record('PUT', attemptPath + '/answers', 'Bearer a', 20000);
  audit.record('PUT', attemptPath + '/answers', 'Bearer b', 21000);
  audit.record('POST', attemptPath + '/submit', 'Bearer unrelated', 30000);
  audit.record('POST', startPath.replace('/schedule/', '/other/'), 'Bearer a', 10000);
  assert.deepEqual(audit.snapshot(31000).phases, {
    start: { barrier: 10000, distinctArrivals: 2, missing: 0, early: 0, withinFirstSecond: 2, late: 0, duplicateRequests: 1 },
    save: { barrier: 20000, distinctArrivals: 2, missing: 0, early: 1, withinFirstSecond: 0, late: 1, duplicateRequests: 1 },
    submit: { barrier: 30000, distinctArrivals: 0, missing: 2, early: 0, withinFirstSecond: 0, late: 0, duplicateRequests: 0 },
  });
  assert.equal(audit.snapshot(31000).passedIngressWindow, false);
});

test('requires 30,000 distinct first-second arrivals in all three phases', () => {
  const tokens = Array.from({ length: 30000 }, (_, index) => `student-${index}`);
  const audit = createArrivalAudit({ course: 'course', schedule: 'schedule', tokens });
  assert.throws(() => audit.configure({ ...plan, save: 19999 }, 0));
  audit.configure(plan, 0);
  assert.throws(() => audit.configure(plan, 0));
  for (const token of tokens) {
    const authorization = `Bearer ${token}`;
    audit.record('POST', startPath, authorization, plan.start);
    audit.record('PUT', attemptPath + '/answers', authorization, plan.save + 700);
    audit.record('POST', attemptPath + '/submit', authorization, plan.submit + 999);
  }
  assert.equal(audit.snapshot(30999).passedIngressWindow, false);
  assert.equal(audit.snapshot(31000).passedIngressWindow, true);
});
