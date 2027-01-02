require('dotenv').config();
const { randomUUID, createHmac, createHash, createCipheriv, scryptSync, randomBytes } = require('node:crypto');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const express = require('express');
const axios = require('axios');

test('payment, enrollment and exam routes preserve tenant and student boundaries', async t => {
  const host = process.env.DB_HOST || 'localhost';
  assert.ok(['localhost', '127.0.0.1', '::1'].includes(host), 'Use a local PostgreSQL database');
  const schema = `tenant_regression_${randomUUID().replaceAll('-', '')}`;
  process.env.PGOPTIONS = `-c search_path=${schema}`;
  process.env.RAZORPAY_WEBHOOK_SECRET = 'local-regression-webhook-secret';
  process.env.RAZORPAY_KEY_ID = 'rzp_test_mock';
  process.env.RAZORPAY_KEY_SECRET = 'local-regression-checkout-secret';

  const { pool } = require('../config/database');
  t.mock.method(require('../config/redis'), 'checkRateLimit', async () => ({ allowed: true, remaining: 100, total: 1, resetTime: Date.now() + 60000 }));
  const { signAccessToken } = require('../services/jwt');
  const { razorpay } = require('../services/razorpay');
  const { createExamBodyParser, createExamIntake } = require('../middleware/examIntake');
  const app = express();
  const jsonLimit = 100 * 1024;
  app.use(createExamBodyParser(express.json({ limit: jsonLimit, verify: (req, _res, bytes) => { req.rawBody = bytes; } }), jsonLimit));
  app.use(createExamIntake(undefined, undefined, pool.options.max * 4));
  for (const name of ['payments', 'lms', 'admin', 'quizzes', 'exams', 'plans', 'proctoring', 'auth', 'admissions', 'onboarding', 'integrations', 'chats']) {
    app.use(`/api/${name}`, require(`../routes/${name}`).default);
  }
  await pool.query(`CREATE SCHEMA ${schema}`);
  t.after(async () => {
    try { await pool.query(`DROP SCHEMA ${schema} CASCADE`); } finally { await pool.end(); }
  });
  for (const table of ['organizations', 'users', 'sessions', 'otps', 'courses', 'sections', 'lessons', 'enrollments', 'payments', 'quizzes', 'questions', 'quiz_attempts', 'exam_schedules', 'chat_messages']) {
    await pool.query(`CREATE TABLE ${table} (LIKE public.${table} INCLUDING ALL)`);
  }
  await pool.query(readFileSync(join(__dirname, '../migrations/002_btech_admission_system.sql'), 'utf8'));
  await pool.query(readFileSync(join(__dirname, '../migrations/008_certificates.sql'), 'utf8'));
  await pool.query(readFileSync(join(__dirname, '../migrations/009_scheduled_quiz_attempts.sql'), 'utf8'));
  await pool.query(readFileSync(join(__dirname, '../migrations/010_live_exam_runtime.sql'), 'utf8'));
  await pool.query(readFileSync(join(__dirname, '../migrations/003_system_control.sql'), 'utf8'));
  await pool.query("INSERT INTO organizations (id, name, slug) VALUES ('alpha', 'Alpha Learning', 'alpha'), ('beta', 'Beta Learning', 'beta')");

  const student = randomUUID();
  const admin = randomUUID();
  const other = randomUUID();
  const platformAdmin = randomUUID();
  const paid = randomUUID();
  const free = randomUUID();
  const foreign = randomUUID();
  const quiz = randomUUID();
  const foreignQuiz = randomUUID();
  for (const [id, org, role] of [[student, 'alpha', 'student'], [admin, 'alpha', 'admin'], [other, 'beta', 'admin'], [platformAdmin, 'alpha', 'super_admin']]) {
    await pool.query(`INSERT INTO users (id, full_name, email, password_hash, updated_at, role, organization_id)
                      VALUES ($1, $2, $3, 'fixture', NOW(), $4, $5)`, [id, id, `${id}@example.test`, role, org]);
  }
  for (const [id, org, price] of [[paid, 'alpha', 500], [free, 'alpha', 0], [foreign, 'beta', 500]]) {
    await pool.query(`INSERT INTO courses (id, title, slug, updated_at, is_published, organization_id, price)
                      VALUES ($1, $2, $3, NOW(), true, $4, $5)`, [id, id, id, org, price]);
  }
  for (const [id, course] of [[quiz, free], [foreignQuiz, foreign]]) {
    await pool.query(`INSERT INTO quizzes (id, title, course_id, updated_at, show_results_immediately)
                      VALUES ($1, $2, $3, NOW(), false)`, [id, id, course]);
  }
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api`;

  async function request(status, path, { as, method = 'GET', body, signature, sebHeaders } = {}) {
    const headers = { 'Content-Type': 'application/json', ...sebHeaders };
    if (as) headers.Authorization = `Bearer ${signAccessToken({ userId: as, sessionId: 'regression' })}`;
    if (signature) headers['x-razorpay-signature'] = signature;
    const response = await fetch(`${base}${path}`, { method, headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
    const result = await response.json();
    assert.equal(response.status, status, `${method} ${path} ${JSON.stringify(result)}`);
    return result;
  }

  await t.test('email OTP reflects provider acceptance, preserves a previous code after a failed resend and consumes it once', async st => {
    const nativeFetch = global.fetch;
    const oldApiKey = process.env.BREVO_API_KEY;
    const oldSender = process.env.BREVO_SENDER_EMAIL;
    process.env.BREVO_API_KEY = 'local-otp-test-key';
    process.env.BREVO_SENDER_EMAIL = 'sender@example.test';
    st.after(() => {
      if (oldApiKey === undefined) delete process.env.BREVO_API_KEY; else process.env.BREVO_API_KEY = oldApiKey;
      if (oldSender === undefined) delete process.env.BREVO_SENDER_EMAIL; else process.env.BREVO_SENDER_EMAIL = oldSender;
    });
    const identifier = `otp-${randomUUID()}@example.test`;
    const body = { identifier, type: 'email', purpose: 'register' };
    let deliveries = 0;
    let deliveredCode = '';
    st.mock.method(global, 'fetch', async (url, options) => {
      if (url !== 'https://api.brevo.com/v3/smtp/email') return nativeFetch(url, options);
      deliveries++;
      const outgoing = JSON.parse(options.body);
      assert.equal(outgoing.to[0].email, identifier);
      assert.equal(outgoing.sender.email, 'sender@example.test');
      assert(options.signal instanceof AbortSignal);
      if (deliveries > 1) return new Response('Fixture provider temporarily unavailable', { status: 503 });
      deliveredCode = Array.from(outgoing.htmlContent.matchAll(/<div[^>]*>(\d)<\/div>/g), match => match[1]).join('');
      assert(/^\d{6}$/.test(deliveredCode), 'Outgoing email should contain a six-digit code');
      return new Response(JSON.stringify({ messageId: 'fixture-accepted' }), { status: 201 });
    });
    await request(200, '/auth/send-otp', { method: 'POST', body });
    const failed = await request(503, '/auth/send-otp', { method: 'POST', body });
    assert.equal(failed.code, 'OTP_DELIVERY_UNAVAILABLE');
    assert.equal((await pool.query('SELECT COUNT(*)::int AS count FROM otps WHERE identifier=$1', [identifier])).rows[0].count, 1);
    const pending = await Promise.all(Array.from({ length: 2 }, () => fetch(base + '/auth/verify-otp', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, otp: deliveredCode }),
    })));
    const results = await Promise.all(pending.map(response => response.json()));
    assert.deepEqual(pending.map(response => response.status).sort(), [200, 400],
      results.map(result => result.error || result.message).join(', '));
    assert.equal(deliveries, 2);
  });

  await t.test('website drafts preserve both blog collections and publish only the saved revision', async () => {
    const article = { id: 'same-id', title: 'Public article', content: 'First article' };
    const legacy = { id: 'same-id', title: 'Legacy article', content: '<p>Archived formatting</p>' };
    await pool.query("INSERT INTO system_settings (key, value, label) VALUES ('website.cms', $1, 'Website CMS')",
      [JSON.stringify({ blogPosts: [article], blogs: [legacy] })]);
    const publicPath = '/admin/website/public';
    const draftPath = '/admin/website/draft';
    const publishPath = '/admin/website/publish';
    assert.deepEqual((await request(200, publicPath)).data.blogPosts.map(post => post.title), ['Public article', 'Legacy article']);
    await request(401, draftPath);
    await request(403, draftPath, { as: admin });
    assert.equal((await request(200, '/auth/profile', { as: platformAdmin })).data.role, 'admin');
    assert.equal((await request(200, '/auth/profile', { as: platformAdmin })).data.isSuperAdmin, true);
    const { data: { content, revision } } = await request(200, draftPath, { as: platformAdmin });
    assert.equal(revision, null);
    assert.notEqual(content.blogPosts[0].id, content.blogPosts[1].id);
    assert.deepEqual(content.blogPosts[0].tags, []);
    assert.equal(content.blogPosts[1].format, 'html');
    content.branding = { siteName: 'Fixture', tagline: '', supportEmail: '', city: '' };
    content.home = { heroHeadline: 'Draft headline', heroHighlight: '', heroSubtext: '', statLearners: '', statCourses: '', statCenters: '', statUptime: '' };
    content.about = { heroTitle: '', heroSubtitle: '', mission: '', vision: '' };
    const save = { as: platformAdmin, method: 'PUT', body: { content, revision } };
    await request(403, draftPath, { ...save, as: admin });
    const { data: first } = await request(200, draftPath, save);
    await request(409, draftPath, save);
    assert.equal((await request(200, publicPath)).data.home.heroHeadline, undefined);
    assert.equal((await request(200, '/admin/settings/public')).data['website.cms.draft'], undefined);
    const { data: second } = await request(200, draftPath, { ...save, body: { content, revision: first.revision } });
    const publish = value => ({ as: platformAdmin, method: 'POST', body: { revision: value } });
    await request(409, publishPath, publish(first.revision));
    await request(403, publishPath, { ...publish(second.revision), as: admin });
    await request(200, publishPath, publish(second.revision));
    const result = await request(200, publicPath);
    assert.equal(result.data.home.heroHeadline, 'Draft headline');
    assert.equal(result.data.blogPosts.length, 2);
    assert.equal(result.data.blogPosts[1].content, legacy.content);
  });

  await t.test('platform switches persist and pause new checkout requests', async () => {
    const toggle = enabled => ({ as: platformAdmin, method: 'POST', body: { feature: 'payments', enabled } });
    const controls = await request(200, '/admin/toggles', { as: admin });
    assert.equal(controls.data.editable, false);
    await request(403, '/admin/toggles', { ...toggle(false), as: admin });
    await request(200, '/admin/toggles', toggle(false));
    const readback = await request(200, '/admin/toggles', { as: platformAdmin });
    assert.equal(readback.data.controls.find(control => control.id === 'payments').enabled, false);
    await request(503, '/payments/create-order', { as: student, method: 'POST', body: { courseId: paid } });
    await request(200, '/admin/toggles', toggle(true));
    for (const [feature, path] of [['registration', '/auth/register'], ['admissions', '/admissions/forms']]) {
      await request(200, '/admin/toggles', { ...toggle(false), body: { feature, enabled: false } });
      await request(503, path, { as: student, method: 'POST', body: {} });
      await request(200, '/admin/toggles', { ...toggle(true), body: { feature, enabled: true } });
    }
  });

  await t.test('only free published courses allow self-enrollment', async () => {
    await request(402, '/lms/enrollments', { as: student, method: 'POST', body: { courseId: paid, amountPaid: 1 } });
    await pool.query("UPDATE courses SET price = 0, fee = 'Rs. 500' WHERE id = $1", [paid]);
    await request(402, '/lms/enrollments', { as: student, method: 'POST', body: { courseId: paid } });
    await request(403, '/lms/enrollments', { as: student, method: 'POST', body: { courseId: foreign } });
    const freeEnrollment = await request(201, '/lms/enrollments', { as: student, method: 'POST', body: { courseId: free, amountPaid: 99 } });
    assert.equal(freeEnrollment.data.amountPaid, 0);
    for (const [user, code] of [[student, 403], [other, 403], [admin, 200]]) {
      await request(code, '/admin/enrollments', { as: user, method: 'PATCH', body: { userId: student, courseId: free, status: 'CANCELLED' } });
    }
    const check = await request(200, `/lms/enrollments/check/${free}`, { as: student });
    assert.equal(check.data.enrolled, false);
    await request(200, '/admin/enrollments', { as: admin, method: 'PATCH', body: { userId: student, courseId: free, status: 'ACTIVE' } });
  });

  await t.test('course discussion saves text and enforces course access', async () => {
    const path = `/chats/${free}/messages`;
    await request(403, path, { as: other });
    await request(403, `/chats/${paid}/messages`, { as: student, method: 'POST', body: { message: 'Denied' } });
    await request(400, path, { as: student, method: 'POST', body: { message: { text: 'Invalid' } } });
    const created = await request(201, path, { as: student, method: 'POST', body: { message: ' Fixture discussion ' } });
    const listed = await request(200, path, { as: student });
    assert.equal(listed.data[0].id, created.data.id);
    assert.equal(listed.data[0].message, 'Fixture discussion');
    assert.equal(listed.data[0].user_id, student);
  });

  await t.test('capture is authenticated, verified and idempotent, with same-tenant refunds', async () => {
    const orderId = 'order_regression';
    const paymentId = 'pay_regression';
    const gatewayPayment = { id: paymentId, order_id: orderId, currency: 'INR', amount: 50000, status: 'authorized' };
    t.mock.method(razorpay.orders, 'create', async options => ({ ...options, id: orderId }));
    t.mock.method(razorpay.payments, 'fetch', async () => gatewayPayment);
    let refundKey;
    const refundCall = t.mock.method(axios, 'post', async (_url, body, options) => {
      assert.equal(body.amount, 50000);
      const key = options.headers['X-Refund-Idempotency'];
      if (refundKey) assert.equal(key, refundKey);
      refundKey = key;
      return { data: { id: 'rfnd_regression', status: 'pending' } };
    });
    const order = await request(200, '/payments/create-order', { as: student, method: 'POST', body: { courseId: paid } });
    assert.equal(order.data.amount, 50000);
    const signature = createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
    await request(409, '/payments/verify', { as: student, method: 'POST', body: { razorpayOrderId: orderId, razorpayPaymentId: paymentId, razorpaySignature: signature } });

    gatewayPayment.status = 'captured';
    async function webhook(event, payload, status = 200, tamper = false) {
      const body = JSON.stringify({ event, payload }, null, 2);
      const signature = createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex');
      return request(status, '/payments/webhook', { method: 'POST', body: tamper ? `${body}\n` : body, signature });
    }
    const capture = { payment: { entity: gatewayPayment } };
    await webhook('payment.captured', capture, 400, true);
    const applied = await Promise.all([webhook('payment.captured', capture), webhook('payment.captured', capture)]);
    assert.ok(applied.every(result => result.processed));
    const history = await request(200, '/payments/my-payments', { as: student });
    const id = history.data[0].id;
    assert.equal(history.data[0].status, 'PAID');
    assert.equal(history.data.length, 1);
    const check = await request(200, `/lms/enrollments/check/${paid}`, { as: student });
    assert.equal(check.data.enrolled, true);
    await request(403, `/payments/${id}/refund`, { as: other, method: 'POST' });
    await request(403, `/payments/${id}/refund`, { as: student, method: 'POST' });
    assert.equal(refundCall.mock.callCount(), 0);
    for (let retry = 0; retry < 2; retry++) await request(202, `/payments/${id}/refund`, { as: admin, method: 'POST' });
    await webhook('refund.processed', {
      payment: { entity: { ...gatewayPayment, amount_refunded: 50000 } },
      refund: { entity: { status: 'processed', payment_id: paymentId, currency: 'INR' } }
    });
    const refunded = await request(200, `/payments/${id}`, { as: admin });
    assert.equal(refunded.data.status, 'REFUNDED');
    const cancelled = await request(200, `/lms/enrollments/check/${paid}`, { as: student });
    assert.equal(cancelled.data.enrolled, false);
  });

  await t.test('question import validates the full set and students cannot read answer keys', async () => {
    const question = { questionText: 'Pick B', options: ['A', 'B'], correctAnswerIndex: 1, explanation: 'Answer key fixture' };
    await request(403, '/exams/import-set', { as: admin, method: 'POST', body: { quizId: foreignQuiz, questions: [question] } });
    await request(400, '/exams/import-set', { as: admin, method: 'POST', body: { quizId: quiz, questions: [question, { ...question, correctAnswerIndex: 3 }] } });
    const imported = await request(200, '/exams/import-set', { as: admin, method: 'POST', body: { quizId: quiz, questions: [question] } });
    assert.equal(imported.data.importedCount, 1);
    const detail = await request(200, `/quizzes/${quiz}`, { as: student });
    assert.equal(detail.data.questions.length, 1);
    assert.equal(detail.data.questions[0].correctAnswer, undefined);
    const attempt = randomUUID();
    await pool.query('INSERT INTO quiz_attempts (id, user_id, quiz_id, answers) VALUES ($1, $2, $3, $4)',
      [attempt, student, quiz, JSON.stringify([{ correctAnswer: 1, explanation: question.explanation, isCorrect: true, userAnswer: 1 }])]);
    await request(403, `/exams/attempt/${attempt}`, { as: other });
    const own = await request(200, `/exams/attempt/${attempt}`, { as: student });
    assert.deepEqual(own.data.answers, [{ userAnswer: 1 }]);

    const examSession = randomUUID();
    await pool.query('UPDATE quiz_attempts SET exam_session_id = $1 WHERE id = $2', [examSession, attempt]);
    const result = await request(200, `/lms/student/exam/result/${examSession}`, { as: student });
    assert.equal(result.data.breakdown.length, 1);
    assert.equal(result.data.breakdown[0].correctAnswer, undefined);
    await request(404, `/lms/student/exam/result/${examSession}`, { as: other });

    const { examSecurityDB } = require('../dbPostgres');
    const source = JSON.stringify([{ ...question, correctAnswer: 1 }]);
    const iv = randomBytes(12);
    const encryptionKeyId = 'local-question-paper-fixture';
    const cipher = createCipheriv('aes-256-gcm', scryptSync(encryptionKeyId, 'salt', 32), iv);
    const encrypted = Buffer.concat([cipher.update(source), cipher.final()]);
    t.mock.method(examSecurityDB, 'getQuestionPaper', async () => ({
      activated_at: new Date(), encryption_key_id: encryptionKeyId, iv,
      auth_tag: cipher.getAuthTag(), encrypted_questions: encrypted,
      content_hash: createHash('sha256').update(source).digest('hex')
    }));
    t.mock.method(examSecurityDB, 'logProctorEvent', async () => {});
    const paper = await request(200, `/proctoring/question-paper/${quiz}`, { as: student });
    assert.equal(paper.data.questions[0].questionText, question.questionText);
    assert.equal(paper.data.questions[0].correctAnswer, undefined);
    assert.equal(paper.data.questions[0].correctAnswerIndex, undefined);
    await request(403, `/proctoring/question-paper/${quiz}`, { as: other });
  });

  await t.test('exam operators see their candidate counts and conduct respects schedule windows', async () => {
    await pool.query("UPDATE courses SET type = 'exam' WHERE id = $1", [free]);
    const endpoints = `/exams/modules/${free}`;
    const url = `${endpoints}/operations`;
    const { data } = await request(200, url, { as: admin });
    assert.equal(data.candidates, 1);
    assert.deepEqual(data.quizzes.map(q => q.id), [quiz]);
    await request(403, url, { as: student });
    await request(403, url, { as: other });
    const now = Date.now();
    const future = new Date(now + 60000).toISOString();
    const past = new Date(now - 60000).toISOString();
    await request(400, `${endpoints}/schedule`, { as: admin, method: 'POST', body: { startDate: future, endDate: past } });
    const upcoming = await request(200, `${endpoints}/schedule`, { as: admin, method: 'POST', body: { startDate: future, endDate: new Date(now + 180000).toISOString() } });
    await request(400, `${endpoints}/sessions/${upcoming.data.id}/conduct`, { as: student, method: 'POST', body: {} });
    const open = await request(200, `${endpoints}/schedule`, { as: admin, method: 'POST', body: { startDate: past, endDate: future } });
    const results = await request(200, `${endpoints}/sessions`, { as: student });
    assert.equal(results.data.activeSession.id, open.data.id);
    assert.equal(results.data.sessions.find(session => session.id === upcoming.data.id).canAttempt, false);
    await request(403, `${endpoints}/schedule`, { as: other, method: 'POST', body: { startDate: past, endDate: future } });

    const candidate = randomUUID();
    await pool.query(`INSERT INTO users (id, full_name, email, password_hash, updated_at, role, organization_id)
                      VALUES ($1, 'Candidate', $2, 'fixture', NOW(), 'student', 'alpha')`, [candidate, `${candidate}@example.test`]);
    await request(201, '/lms/enrollments', { as: candidate, method: 'POST', body: { courseId: free } });
    await request(200, `${endpoints}/sessions/${open.data.id}/conduct`, { as: candidate, method: 'POST', body: {} });
    const opened = await request(200, `${endpoints}/quiz/${quiz}`, { as: candidate });
    const questionId = (opened.data.quiz?.questions ?? opened.data.questions)[0].id;
    const submit = () => request(200, `${endpoints}/quiz/${quiz}/submit`, { as: candidate, method: 'POST', body: { answers: { [questionId]: 1 }, timeSpentSeconds: 30, scheduleId: open.data.id } });
    const [submitted, retry] = await Promise.all([submit(), submit()]);
    assert.equal(submitted.data.score, 1);
    assert.equal(submitted.data.attemptId, retry.data.attemptId);
    const attempts = await pool.query('SELECT COUNT(*)::int AS count FROM quiz_attempts WHERE quiz_id = $1 AND user_id = $2', [quiz, candidate]);
    assert.equal(attempts.rows[0].count, 1);
  });

  await t.test('50 concurrent scheduled quiz submissions are persisted for distinct learners', async () => {
    const candidates = Array.from({ length: 50 }, () => randomUUID());
    const enrollmentIds = candidates.map(() => randomUUID());
    await pool.query(`INSERT INTO users (id, full_name, email, password_hash, updated_at, role, organization_id)
                      SELECT candidate, 'Burst fixture', candidate || '@example.test', 'fixture', NOW(), 'student', 'alpha'
                      FROM unnest($1::text[]) AS candidate`, [candidates]);
    await pool.query(`INSERT INTO enrollments (id, user_id, course_id, organization_id, updated_at)
                      SELECT id, candidate, $3, 'alpha', NOW() FROM unnest($1::text[], $2::text[]) AS fixture(id, candidate)`,
      [enrollmentIds, candidates, free]);
    const endpoint = `/exams/modules/${free}`;
    const opening = await request(200, `${endpoint}/schedule`, { as: admin, method: 'POST', body: {
      startDate: new Date(Date.now() - 5000).toISOString(), endDate: new Date(Date.now() + 120000).toISOString()
    } });
    const scheduleId = opening.data.id;
    await Promise.all(candidates.map(as => request(200, `${endpoint}/sessions/${scheduleId}/conduct`, { as, method: 'POST', body: {} })));
    const submissions = await Promise.all(candidates.map(as => request(200, `${endpoint}/quiz/${quiz}/submit`, {
      as, method: 'POST', body: { scheduleId, answers: {}, timeSpentSeconds: 30 }
    })));
    assert.equal(new Set(submissions.map(result => result.data.attemptId)).size, 50);
    const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM quiz_attempts WHERE exam_schedule_id = $1', [scheduleId]);
    assert.equal(rows[0].count, 50);
  });

  await t.test('live exam resumes the same attempt, saves revisions and reconnects proctor presence across servers', async st => {
    const quizResponse = await request(201, `/lms/courses/${free}/quizzes`, { as: admin, method: 'POST', body: { title: 'Live exam fixture' } });
    const liveQuiz = quizResponse.data.id;
    await request(200, '/exams/import-set', { as: admin, method: 'POST', body: {
      quizId: liveQuiz, questions: [{ questionText: 'Select B', options: ['A', 'B'], correctAnswerIndex: 1 }]
    } });
    const course = `/exams/modules/${free}`;
    const { data: schedule } = await request(200, `${course}/schedule`, { as: admin, method: 'POST', body: {
      live: true, quizIds: [liveQuiz], startDate: new Date(Date.now() - 1000).toISOString(), endDate: new Date(Date.now() + 120000).toISOString()
    } });
    const { data: listed } = await request(200, `${course}/sessions`, { as: student });
    assert.equal(listed.sessions.find(session => session.id === schedule.id).live, true);
    const start = (status = 200) => request(status, `${course}/sessions/${schedule.id}/conduct`, { as: student, method: 'POST', body: { quizId: liveQuiz } });
    const setStarts = enabled => request(200, '/admin/toggles', { as: platformAdmin, method: 'POST', body: { feature: 'exams', enabled } });
    await setStarts(false);
    await start(403);
    await setStarts(true);
    const [first, resumed] = await Promise.all([start(), start()]);
    assert.equal(first.data.attemptId, resumed.data.attemptId);
    const slug = `live-course-${randomUUID()}`;
    await pool.query('UPDATE courses SET slug = $1 WHERE id = $2', [slug, free]);
    const slugStart = await request(200, `/exams/modules/${slug}/sessions/${schedule.id}/conduct`, {
      as: student, method: 'POST', body: { quizId: liveQuiz },
    });
    assert.equal(slugStart.data.attemptId, first.data.attemptId);
    await setStarts(false);
    assert.equal((await start()).data.attemptId, first.data.attemptId);
    await setStarts(true);
    const id = first.data.attemptId;
    const path = `/exams/live/${id}`;
    const origin = 'https://exam-staging.example.test';
    const key = 'a'.repeat(64);
    const hash = url => createHash('sha256').update(origin + url + key).digest('hex');
    await pool.query(`CREATE TABLE seb_configs (exam_id text, browser_exam_key text, center_code text,
      is_active boolean, valid_from timestamptz, valid_until timestamptz)`);
    await pool.query('INSERT INTO seb_configs (exam_id, browser_exam_key, is_active) VALUES ($1, $2, true)', [free, key]);
    process.env.LIVE_EXAM_REQUIRE_SEB = 'true';
    process.env.SEB_PUBLIC_ORIGIN = origin;
    process.env.SEB_ALLOW_PAGE_PROOF = 'true';
    try {
      await start(403);
      await request(403, path, { as: student });
      await request(403, `${path}/submit`, { as: student, method: 'POST', body: {}, sebHeaders: {
        'X-SafeExamBrowser-RequestHash': hash(`/api${path}`),
      } });
      await request(200, path, { as: student, sebHeaders: {
        'X-SafeExamBrowser-RequestHash': hash(`/api${path}`),
      } });
      await request(200, path, { as: student, sebHeaders: {
        'X-NGLMS-SEB-Page-Hash': hash(`/student/exam/attempt/${id}`),
      } });
      const entry = `${course}/sessions/${schedule.id}/conduct`;
      const reentry = await request(200, entry, { as: student, method: 'POST', body: { quizId: liveQuiz }, sebHeaders: {
        'X-SafeExamBrowser-RequestHash': hash(`/api${entry}`),
      } });
      assert.equal(reentry.data.attemptId, id);

      const pilotStudent = randomUUID();
      await pool.query(`INSERT INTO users (id, full_name, email, password_hash, updated_at, role, organization_id)
        VALUES ($1, 'SEB pilot', $2, 'fixture', NOW(), 'student', 'alpha')`, [pilotStudent, `${pilotStudent}@example.test`]);
      await pool.query(`INSERT INTO enrollments (id, user_id, course_id, organization_id, updated_at)
        VALUES ($1, $2, $3, 'alpha', NOW())`, [randomUUID(), pilotStudent, free]);
      const begin = { as: pilotStudent, method: 'POST', body: { quizId: liveQuiz } };
      const wrong = createHash('sha256').update(origin + `/api${entry}` + 'b'.repeat(64)).digest('hex');
      await request(403, entry, begin);
      await request(403, entry, { ...begin, sebHeaders: { 'X-SafeExamBrowser-RequestHash': wrong } });
      const { data: pilot } = await request(200, entry, {
        ...begin, sebHeaders: { 'X-SafeExamBrowser-RequestHash': hash(`/api${entry}`) },
      });
      const pilotPath = `/exams/live/${pilot.attemptId}`;
      const proof = suffix => ({ 'X-SafeExamBrowser-RequestHash': hash(`/api${pilotPath}${suffix}`) });
      const { data: paper } = await request(200, pilotPath, { as: pilotStudent, sebHeaders: proof('') });
      const pilotDraft = { revision: paper.revision, answers: { [paper.questions[0].id]: ['1'] } };
      await request(403, `${pilotPath}/answers`, { as: pilotStudent, method: 'PUT', body: pilotDraft });
      const { data: autosave } = await request(200, `${pilotPath}/answers`, {
        as: pilotStudent, method: 'PUT', body: pilotDraft, sebHeaders: proof('/answers'),
      });
      assert.equal(autosave.revision, pilotDraft.revision + 1);
      const submit = { as: pilotStudent, method: 'POST', body: { draft: { ...pilotDraft, revision: autosave.revision } } };
      await request(403, `${pilotPath}/submit`, submit);
      const { data: submitted } = await request(200, `${pilotPath}/submit`, {
        ...submit, sebHeaders: { 'X-NGLMS-SEB-Page-Hash': hash(`/student/exam/attempt/${pilot.attemptId}`) },
      });
      assert.equal(submitted.attemptId, pilot.attemptId);
      assert.equal(submitted.submitted, true);
      const { rows: [persisted] } = await pool.query(
        'SELECT answers FROM quiz_attempts WHERE id = $1', [pilot.attemptId]
      );
      assert.deepEqual(persisted.answers, pilotDraft.answers);
    } finally {
      delete process.env.LIVE_EXAM_REQUIRE_SEB;
      delete process.env.SEB_PUBLIC_ORIGIN;
      delete process.env.SEB_ALLOW_PAGE_PROOF;
    }
    const opened = await request(200, path, { as: student });
    await request(403, path, { as: other });
    const foreignStudent = randomUUID();
    await pool.query(`INSERT INTO users (id, full_name, email, password_hash, updated_at, role, organization_id)
                      VALUES ($1, 'Foreign candidate', $2, 'fixture', NOW(), 'student', 'beta')`, [foreignStudent, `${foreignStudent}@example.test`]);
    await request(404, path, { as: foreignStudent });
    await request(403, `/quizzes/${liveQuiz}`, { as: student });
    await request(403, `${course}/quiz/${liveQuiz}/submit`, { as: student, method: 'POST', body: { answers: {} } });
    assert.equal(opened.data.questions[0].correct, undefined);
    const draft = { answers: { [opened.data.questions[0].id]: ['1'] }, revision: 0 };
    const saved = await request(200, `${path}/answers`, { as: student, method: 'PUT', body: draft });
    assert.equal(saved.data.revision, 1);
    await request(409, `${path}/answers`, { as: student, method: 'PUT', body: { ...draft, answers: {} } });
    assert.deepEqual((await request(200, path, { as: student })).data.answers, draft.answers);
    const { createServer } = require('node:http');
    const { Server } = require('socket.io');
    const { io } = require('../../frontend/node_modules/socket.io-client');
    const { attachLiveExamSocket } = require('../socket/liveExam');
    const token = signAccessToken({ userId: student, sessionId: 'live-exam-regression' });
    const event = { id: randomUUID(), kind: 'tab_hidden' };
    for (let replica = 0; replica < 2; replica++) {
      const node = createServer();
      const sockets = new Server(node);
      attachLiveExamSocket(sockets);
      await new Promise(resolve => node.listen(0, '127.0.0.1', resolve));
      const client = io(`http://127.0.0.1:${node.address().port}/live-exam`, {
        transports: ['websocket'], forceNew: true, reconnection: false, timeout: 5000, auth: { token, attemptId: id }
      });
      try {
        await new Promise((resolve, reject) => { client.once('connect', resolve); client.once('connect_error', reject); });
        const ack = await client.timeout(5000).emitWithAck('presence', [event]);
        assert.deepEqual(ack.data.acknowledged, [event.id]);
      } finally {
        client.disconnect();
        await sockets.close();
      }
    }
    const recorded = await pool.query('SELECT COUNT(*)::int AS count FROM live_exam_proctor_events WHERE attempt_id = $1', [id]);
    assert.equal(recorded.rows[0].count, 1);
    await pool.query("UPDATE live_exam_attempts SET deadline = NOW() - interval '1 second' WHERE id = $1", [id]);
    const submitEvent = { id: randomUUID(), kind: 'camera_restored' };
    const submit = () => request(200, `${path}/submit`, { as: student, method: 'POST', body: {
      draft: { revision: 1, answers: {} }, events: [event, submitEvent],
    } });
    const [receipt, retry] = await Promise.all([submit(), submit()]);
    assert.deepEqual(receipt.data, retry.data);
    assert.equal(receipt.data.usedSavedDraft, true);
    assert.equal(receipt.data.score, 1);
    const grades = await pool.query('SELECT answers FROM quiz_attempts WHERE id = $1', [id]);
    assert.deepEqual(grades.rows, [{ answers: draft.answers }]);
    assert.equal((await pool.query('SELECT COUNT(*)::int AS count FROM live_exam_proctor_events WHERE attempt_id = $1', [id])).rows[0].count, 2);

    const queuedCandidate = randomUUID();
    await pool.query(`INSERT INTO users (id, full_name, email, password_hash, updated_at, role, organization_id)
      VALUES ($1, 'Queued candidate', $2, 'fixture', NOW(), 'student', 'alpha')`,
    [queuedCandidate, `${queuedCandidate}@example.test`]);
    await pool.query(`INSERT INTO enrollments (id, user_id, course_id, organization_id, updated_at)
      VALUES ($1, $2, $3, 'alpha', NOW())`, [randomUUID(), queuedCandidate, free]);
    const queued = await request(200, `${course}/sessions/${schedule.id}/conduct`, {
      as: queuedCandidate, method: 'POST', body: { quizId: liveQuiz },
    });
    const receivedBeforeDeadline = new Date(Date.now() - 1000);
    await pool.query(`UPDATE live_exam_attempts
      SET started_at = NOW() - interval '3 seconds', deadline = NOW() - interval '500 milliseconds'
      WHERE id = $1`, [queued.data.attemptId]);
    const { submitLiveExam } = require('../services/liveExam');
    const queuedId = queued.data.attemptId;
    const queuedUser = { userId: queuedCandidate, organizationId: 'alpha' };
    const query = pool.query.bind(pool);
    const concurrentSave = st.mock.method(pool, 'query', async (sql, args) => {
      if (sql.includes('UPDATE live_exam_attempts target') && args[0] === queuedId) {
        await query('UPDATE live_exam_attempts SET revision = 1 WHERE id = $1', [queuedId]);
      }
      return query(sql, args);
    });
    try {
      await assert.rejects(submitLiveExam(queuedId, queuedUser, draft, [], receivedBeforeDeadline), { status: 409 });
    } finally {
      concurrentSave.mock.restore();
    }
    const queuedReceipt = await submitLiveExam(queuedId, queuedUser, { ...draft, revision: 1 }, [], receivedBeforeDeadline);
    assert.equal(queuedReceipt.usedSavedDraft, false);
    assert.equal(queuedReceipt.score, 1);
    const queuedStored = await pool.query('SELECT answers FROM live_exam_attempts WHERE id = $1', [queuedId]);
    assert.deepEqual(queuedStored.rows[0].answers, draft.answers);

    const candidates = Array.from({ length: 100 }, () => randomUUID());
    const enrollmentIds = candidates.map(() => randomUUID());
    await pool.query(`INSERT INTO users (id, full_name, email, password_hash, updated_at, role, organization_id)
                      SELECT candidate, 'Live burst fixture', candidate || '@example.test', 'fixture', NOW(), 'student', 'alpha'
                      FROM unnest($1::text[]) AS candidate`, [candidates]);
    await pool.query(`INSERT INTO enrollments (id, user_id, course_id, organization_id, updated_at)
                      SELECT id, candidate, $3, 'alpha', NOW() FROM unnest($1::text[], $2::text[]) AS fixture(id, candidate)`,
      [enrollmentIds, candidates, free]);
    const livePath = `${course}/sessions/${schedule.id}/conduct`;
    const entries = await Promise.all(candidates.map(as => request(200, livePath, { as, method: 'POST', body: { quizId: liveQuiz } })));
    const attempts = entries.map(entry => `/exams/live/${entry.data.attemptId}`);
    await Promise.all(attempts.map((url, i) => request(200, url, { as: candidates[i] })));
    await Promise.all(attempts.map((url, i) => request(200, `${url}/answers`, { as: candidates[i], method: 'PUT', body: draft })));

    const paperScope = [schedule.id, liveQuiz];
    const { rows: [paper] } = await pool.query('SELECT questions FROM live_exam_papers WHERE schedule_id = $1 AND quiz_id = $2', paperScope);
    const question = paper.questions.find(q => Object.hasOwn(draft.answers, q.id));
    const replacement = question.options.find(option => !draft.answers[question.id].includes(option.id));
    const changedPaper = paper.questions.map(q => q.id === question.id ? { ...q, correct: [replacement.id] } : q);
    const changedAttempt = entries[0].data.attemptId;
    const updatePaper = 'UPDATE live_exam_papers SET questions = $3 WHERE schedule_id = $1 AND quiz_id = $2';
    let changed = false;
    const concurrentPaperUpdate = st.mock.method(pool, 'query', async (sql, args) => {
      if (!changed && sql.includes('UPDATE live_exam_attempts target') && args[0] === changedAttempt) {
        changed = true;
        await query(updatePaper, [...paperScope, JSON.stringify(changedPaper)]);
      }
      return query(sql, args);
    });
    try {
      const receipt = await submitLiveExam(changedAttempt, { userId: candidates[0], organizationId: 'alpha' },
        { ...draft, revision: 1 });
      assert.equal(changed, true);
      assert.equal(receipt.score, 0 - question.penalty);
    } finally {
      concurrentPaperUpdate.mock.restore();
      if (changed) await pool.query(updatePaper, [...paperScope, JSON.stringify(paper.questions)]);
    }

    const accepted = await Promise.all(attempts.map((url, i) => request(200, `${url}/submit`, { as: candidates[i], method: 'POST', body: {
      draft: { ...draft, revision: 1 }
    } })));
    assert.equal(new Set(accepted.map(row => row.data.attemptId)).size, 100);
    const totals = await pool.query(`SELECT COUNT(*)::int AS count FROM live_exam_attempts a JOIN quiz_attempts q ON q.id = a.id::text
      WHERE a.schedule_id = $1 AND a.user_id = ANY($2::varchar[]) AND a.completed_at IS NOT NULL`, [schedule.id, candidates]);
    assert.equal(totals.rows[0].count, 100);
  });

  await t.test('certificates are issued and revoked by the learner organization', async () => {
    const body = { userId: student, courseId: free };
    await request(409, '/lms/certificates', { as: other, method: 'POST', body });
    const { data: issued } = await request(201, '/lms/certificates', { as: admin, method: 'POST', body });
    const path = `/lms/certificates/verify/${issued.id}`;
    const verified = await request(200, path);
    assert.equal(verified.data.organizationName, 'Alpha Learning');
    assert.equal(verified.data.learnerName, student);
    const list = await request(200, '/lms/certificates/me', { as: student });
    assert.equal(list.data[0].id, issued.id);
    await request(404, `/lms/certificates/${issued.id}`, { as: other, method: 'DELETE' });
    await request(200, `/lms/certificates/${issued.id}`, { as: admin, method: 'DELETE' });
    await request(404, path);
    await request(404, `/lms/certificates/verify/${randomUUID()}`);
  });

  await t.test('curriculum reorder is atomic and scoped to one course or section', async () => {
    const first = randomUUID();
    const second = randomUUID();
    const outside = randomUUID();
    await pool.query(`INSERT INTO sections (id, course_id, title, order_index, updated_at)
                      VALUES ($1, $4, 'First', 1, NOW()), ($2, $4, 'Second', 2, NOW()), ($3, $5, 'External', 1, NOW())`,
      [first, second, outside, free, foreign]);
    const endpoint = `/lms/courses/${free}/reorder`;
    await request(403, endpoint, { as: other, method: 'PUT', body: { kind: 'sections', ids: [second, first] } });
    await request(409, endpoint, { as: admin, method: 'PUT', body: { kind: 'sections', ids: [first, outside] } });
    await request(200, endpoint, { as: admin, method: 'PUT', body: { kind: 'sections', ids: [second, first] } });
    const { rows } = await pool.query('SELECT id FROM sections WHERE course_id = $1 ORDER BY order_index', [free]);
    assert.deepEqual(rows.map(row => row.id), [second, first]);
    const lessons = [randomUUID(), randomUUID()];
    await pool.query(`INSERT INTO lessons (id, course_id, section_id, title, order_index, updated_at)
                      VALUES ($1, $3, $4, 'First', 1, NOW()), ($2, $3, $4, 'Second', 2, NOW())`, [...lessons, free, second]);
    await request(409, endpoint, { as: admin, method: 'PUT', body: { kind: 'lessons', sectionId: first, ids: lessons } });
    const reversed = [...lessons].reverse();
    await request(200, endpoint, { as: admin, method: 'PUT', body: { kind: 'lessons', sectionId: second, ids: reversed } });
    const sorted = await pool.query('SELECT id FROM lessons WHERE section_id = $1 ORDER BY order_index', [second]);
    assert.deepEqual(sorted.rows.map(row => row.id), reversed);
  });

  await t.test('provisioning is restricted to platform admins and paid plans cannot self-activate', async () => {
    const body = { name: 'Gamma Learning', slug: 'gamma', adminName: 'Gamma Admin', adminEmail: 'gamma@example.test', adminPassword: 'Gamma-fixture-2026' };
    await request(403, '/admin/organizations', { as: admin, method: 'POST', body });
    const { data: organization } = await request(201, '/admin/organizations', { as: platformAdmin, method: 'POST', body });
    const profile = await request(200, '/admin/organization', { as: organization.adminId });
    assert.equal(profile.data.slug, 'gamma');
    const renamed = await request(200, '/admin/organization', { as: organization.adminId, method: 'PATCH', body: { name: 'Gamma Academy', id: 'alpha' } });
    assert.equal(renamed.data.id, organization.id);
    const alpha = await request(200, '/admin/organization', { as: admin });
    assert.equal(alpha.data.name, 'Alpha Learning');
    const catalog = await request(200, '/plans');
    const paidPlan = catalog.data.plans.find(plan => plan.price && plan.price !== 'Custom');
    for (const route of ['/plans/checkout', '/plans/select']) {
      await request(409, route, { as: student, method: 'POST', body: { planId: paidPlan.id } });
    }
    await pool.query('UPDATE organizations SET is_active = false WHERE id = $1', [organization.id]);
    await request(403, '/admin/organization', { as: organization.adminId });
  });

  await t.test('organization signup persists business sessions and gates institution access on platform approval', async () => {
    const path = '/onboarding/register-org';
    const body = { organizationName: 'Fixture Business', slug: 'fixture-business', adminName: 'Fixture Admin', adminEmail: 'workspace@example.test', adminPassword: 'Fixture-password-2026' };
    await request(200, '/admin/toggles', { as: platformAdmin, method: 'POST', body: { feature: 'registration', enabled: false } });
    await request(503, path, { method: 'POST', body });
    await request(200, '/admin/toggles', { as: platformAdmin, method: 'POST', body: { feature: 'registration', enabled: true } });
    const response = await fetch(`${base}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    assert.equal(response.status, 201);
    assert.match(response.headers.get('set-cookie'), /refreshToken=.*HttpOnly/i);
    const { data: business } = await response.json();
    assert.equal(business.pendingApproval, false);
    assert.ok(business.accessToken);
    assert.equal(business.refreshToken, undefined);
    assert.equal((await pool.query('SELECT COUNT(*)::int AS total FROM sessions WHERE user_id = $1', [business.user.id])).rows[0].total, 1);
    await request(409, path, { method: 'POST', body: { ...body, slug: 'duplicate-email' } });
    assert.equal((await pool.query("SELECT id FROM organizations WHERE slug = 'duplicate-email'")).rowCount, 0);

    const institutionData = { ...body, kind: 'institution', slug: 'fixture-institution', adminEmail: 'institution@example.test' };
    const { data: institution } = await request(201, path, { method: 'POST', body: institutionData });
    assert.equal(institution.pendingApproval, true);
    assert.equal(institution.accessToken, null);
    await request(403, '/admin/organization', { as: institution.user.id });
    const login = { method: 'POST', body: { email: institutionData.adminEmail, password: institutionData.adminPassword } };
    await request(403, '/auth/login', login);
    const statusPath = `/admin/organizations/${institution.organization.id}/status`;
    await request(403, statusPath, { as: admin, method: 'PATCH', body: { isActive: true } });
    const { data: approved } = await request(200, statusPath, { as: platformAdmin, method: 'PATCH', body: { isActive: true } });
    assert.equal(approved.pendingApproval, false);
    await request(200, '/auth/login', login);
  });

  await t.test('recurring checkout grants access only after a verified matching charge', async () => {
    const { data: { plans } } = await request(200, '/plans');
    const plan = plans.find(item => item.period === 'per year');
    const amount = Number(plan.price.replace(/[₹,]/g, '')) * 100;
    process.env.RAZORPAY_RECURRING_PLANS = JSON.stringify({ [plan.slug]: { id: 'plan_fixture', cycles: 12 } });
    const providerOptions = { id: 'sub_fixture', short_url: 'https://rzp.io/i/fixture' };
    let reference;
    t.mock.method(razorpay.plans, 'fetch', async () => ({ item: { amount, currency: 'INR' } }));
    const create = t.mock.method(razorpay.subscriptions, 'create', async options => {
      reference = options.notes.ng_lms_checkout;
      return providerOptions;
    });
    t.mock.method(razorpay.subscriptions, 'cancel', async () => providerOptions);
    const checkout = { as: student, method: 'POST', body: { planId: plan.id } };
    await request(200, '/plans/checkout', checkout);
    await request(200, '/plans/checkout', checkout);
    assert.equal(create.mock.callCount(), 1);
    assert.equal((await request(200, '/plans/my-access', { as: student })).data.subscription.paidUntil, null);
    const now = Math.floor(Date.now() / 1000);
    const event = (paid, created = now) => ({
      event: 'subscription.charged', created_at: created, payload: {
        subscription: { entity: { id: 'sub_fixture', plan_id: 'plan_fixture', status: 'active', current_end: now + 86400, notes: { ng_lms_checkout: reference } } },
        payment: { entity: { status: 'captured', currency: 'INR', amount: paid } },
      },
    });
    const send = (payload, code = 200, valid = true) => {
      const body = JSON.stringify(payload);
      const signature = valid ? createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex') : 'invalid';
      return request(code, '/payments/webhook', { method: 'POST', body, signature });
    };
    await send(event(amount), 400, false);
    await send(event(amount - 1));
    assert.equal((await request(200, '/plans/my-access', { as: student })).data.subscription.paidUntil, null);
    await send(event(amount));
    await send(event(amount));
    assert.equal((await request(200, '/plans/my-access', { as: student })).data.plan.id, plan.id);
    assert.equal((await request(200, '/plans/my-access', { as: other })).data.subscription, null);
    await request(404, '/plans/subscription/cancel', { as: other, method: 'POST' });
    await request(200, '/plans/subscription/cancel', { as: student, method: 'POST' });
    assert.equal((await request(200, '/plans/my-access', { as: student })).data.subscription.cancelRequested, true);
    await pool.query("UPDATE recurring_subscriptions SET paid_until = NOW() - interval '1 second'");
    assert.notEqual((await request(200, '/plans/my-access', { as: student })).data.plan?.id, plan.id);
    delete process.env.RAZORPAY_RECURRING_PLANS;
  });

  await t.test('outbound webhook retries keep the same signed message and are claimed once', async st => {
    process.env.WEBHOOK_ALLOWED_ORIGINS = 'https://hooks.example.test';
    const { data: hook } = await request(201, '/integrations/webhooks', {
      as: admin, method: 'POST', body: { name: 'Fixture hook', url: 'https://hooks.example.test/events', events: ['exam.submitted'] },
    });
    const nativeFetch = global.fetch;
    const calls = [];
    st.mock.method(global, 'fetch', async (url, options) => {
      if (url !== 'https://hooks.example.test/events') return nativeFetch(url, options);
      calls.push(options);
      return new Response(null, { status: calls.length === 1 ? 503 : 204 });
    });
    const { dispatchOrgWebhook, workWebhookQueue } = require('../routes/integrations');
    await dispatchOrgWebhook('alpha', 'exam.submitted', { fixture: true });
    await workWebhookQueue();
    const first = await request(200, `/integrations/webhooks/${hook.id}/deliveries`, { as: admin });
    assert.equal(first.data[0].statusCode, 503);
    assert.ok(first.data[0].nextAttemptAt);
    await pool.query('UPDATE org_webhook_deliveries SET next_attempt_at = NOW() WHERE id = $1', [first.data[0].id]);
    await Promise.all([workWebhookQueue(), workWebhookQueue()]);
    const second = await request(200, `/integrations/webhooks/${hook.id}/deliveries`, { as: admin });
    assert.equal(second.data[0].success, true);
    assert.equal(second.data[0].attempts, 2);
    assert.equal(second.data[0].nextAttemptAt, null);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].body, calls[1].body);
    assert.equal(calls[0].headers['X-NGLMS-Signature'], calls[1].headers['X-NGLMS-Signature']);
    assert.equal(calls[0].headers['X-NGLMS-Delivery'], calls[1].headers['X-NGLMS-Delivery']);
    delete process.env.WEBHOOK_ALLOWED_ORIGINS;
  });
});
