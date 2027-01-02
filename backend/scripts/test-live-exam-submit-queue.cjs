const assert = require('node:assert/strict');
const { test } = require('node:test');
const { EventEmitter } = require('node:events');
const { AsyncLocalStorage } = require('node:async_hooks');
const { performance } = require('node:perf_hooks');
const { LiveExamBusy, LiveExamQueue, withLiveExamAdmission } = require('../services/liveExamAdmission');

test('submit queue admits FIFO and frees capacity when a waiting request disconnects', async () => {
  const queue = new LiveExamQueue(1, 2, 5000);
  const signal = new AbortController().signal;
  const disconnected = new AbortController();
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const order = [];
  const first = queue.run(signal, () => held);
  const canceled = queue.run(disconnected.signal, () => assert.fail('A canceled waiter reached the database'));
  const next = queue.run(signal, async () => order.push('next'));
  await assert.rejects(queue.run(signal, () => assert.fail('Queue accepted more than its capacity')), LiveExamBusy);
  const cancellation = assert.rejects(canceled, { name: 'AbortError' });
  disconnected.abort();
  await cancellation;
  const last = queue.run(signal, async () => order.push('last'));
  release();
  await Promise.all([first, next, last]);
  assert.deepEqual(order, ['next', 'last']);
});

test('a timed-out waiter is never admitted when the active submission finishes', async () => {
  const queue = new LiveExamQueue(1, 1, 20);
  const signal = new AbortController().signal;
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const first = queue.run(signal, () => held);
  await assert.rejects(queue.run(signal, () => assert.fail('An expired waiter reached the database')), LiveExamBusy);
  release();
  await first;
  assert.equal(await queue.run(signal, async () => 'receipt'), 'receipt');
});

test('submission retries only the checkout and never repeats attempted work', async t => {
  const { pool, withDatabaseConnection } = require('../config/database');
  let checkouts = 0;
  let releases = 0;
  let calls = 0;
  t.mock.method(pool, 'connect', async () => {
    if (++checkouts === 1) throw new Error('checkout timed out');
    return { release: () => { releases++; } };
  });
  const failure = new Error('transaction outcome unavailable');
  await assert.rejects(withDatabaseConnection(async () => {
    calls++;
    throw failure;
  }), failure);
  assert.equal(checkouts, 2);
  assert.equal(calls, 1);
  assert.equal(releases, 1);
});

test('start, autosave and submit share the checkout budget and drop disconnected waiters', async t => {
  const { pool } = require('../config/database');
  const budget = Math.max(1, Math.floor(pool.options.max * 2 / 3));
  let checkouts = 0;
  t.mock.method(pool, 'connect', async () => {
    checkouts++;
    return { release() {} };
  });
  let finishStarts;
  const hold = new Promise(resolve => { finishStarts = resolve; });
  const starts = Array.from({ length: budget }, () => withLiveExamAdmission(new EventEmitter(), 'start', () => hold));
  const saveResponse = new EventEmitter();
  const save = withLiveExamAdmission(saveResponse, 'save', () => assert.fail('Disconnected autosave entered the DB pool'));
  const submit = withLiveExamAdmission(new EventEmitter(), 'submit', async () => 'receipt');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(checkouts, budget);
  const canceled = assert.rejects(save, { name: 'AbortError' });
  saveResponse.emit('close');
  await canceled;
  finishStarts();
  await Promise.all(starts);
  assert.equal(await submit, 'receipt');
  assert.equal(checkouts, budget + 1);
});

test('a rate-limit identity check does not keep an expired JWT valid across clock ticks', t => {
  const jwt = require('../services/jwt');
  const { requiredAccessIdentity } = require('../middleware/auth');
  const originalVerify = jwt.verifyAccessToken;
  const now = Math.floor(Date.now() / 1000) * 1000;
  let current = now;
  t.mock.method(Date, 'now', () => current);
  const token = require('jsonwebtoken').sign({ userId: 'fixture' },
    process.env.JWT_ACCESS_SECRET || 'twelve_edu_access_secret_change_in_production_64chars', { expiresIn: 1 });
  const verification = t.mock.method(jwt, 'verifyAccessToken', originalVerify);
  const req = { headers: { authorization: `Bearer ${token}` } };
  assert.equal(requiredAccessIdentity(req).payload.userId, 'fixture');
  assert.equal(requiredAccessIdentity(req).payload.userId, 'fixture');
  assert.equal(verification.mock.callCount(), 1);
  current += 1000;
  assert.throws(() => requiredAccessIdentity(req), { code: 'AUTH_TOKEN_EXPIRED' });
  assert.equal(verification.mock.callCount(), 2);
});

test('exam intake yields in bounded batches and preserves parsed submit arrival time', async () => {
  const { createExamIntake, examSubmitReceivedAt } = require('../middleware/examIntake');
  const admit = createExamIntake(2, 1);
  const start = { method: 'POST', path: '/api/exams/modules/course/sessions/session/conduct' };
  const submit = { method: 'POST', path: '/api/exams/live/attempt/submit' };
  const disconnected = new EventEmitter();
  const response = new EventEmitter();
  const calls = [];
  const context = new AsyncLocalStorage();
  admit(start, disconnected, () => assert.fail('Disconnected request was dispatched'));
  context.run('submit', () => admit(submit, response, () => calls.push(context.getStore())));
  const receivedAt = examSubmitReceivedAt(submit);
  const limited = new EventEmitter();
  limited.setHeader = (key, value) => assert.deepEqual([key, value], ['Retry-After', '2']);
  limited.status = status => { assert.equal(status, 503); return limited; };
  limited.json = payload => assert.equal(payload.code, 'EXAM_INTAKE_BUSY');
  admit(start, limited, () => assert.fail('Intake exceeded its pending limit'));
  disconnected.emit('close');
  context.run('start', () => admit(start, new EventEmitter(), () => calls.push(context.getStore())));
  admit({ method: 'GET', path: '/api/exams/live/attempt' }, new EventEmitter(), () => calls.push('paper'));
  assert.deepEqual(calls, ['paper']);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ['paper', 'submit']);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ['paper', 'submit', 'start']);
  assert.equal(examSubmitReceivedAt(submit), receivedAt);
});

test('exam intake releases downstream slots when responses end or disconnect', async () => {
  const { createExamIntake } = require('../middleware/examIntake');
  const admit = createExamIntake(4, 4, 1);
  const req = { method: 'POST', path: '/api/exams/live/attempt/submit' };
  const results = [];
  const replies = Array.from({ length: 4 }, () => new EventEmitter());
  replies[0].end = function (body) { assert.equal(this, replies[0]); assert.equal(body, 'receipt'); return this; };
  replies.forEach((res, index) => admit(req, res, () => results.push(index)));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(results, [0]);
  replies[1].emit('close');
  assert.equal(replies[0].end('receipt'), replies[0]);
  replies[0].emit('close');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(results, [0, 2]);
  replies[2].emit('close');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(results, [0, 2, 3]);
  replies[3].emit('finish');
  const fresh = new EventEmitter();
  admit(req, fresh, () => results.push(4));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(results, [0, 2, 3, 4]);
  fresh.emit('finish');
});

test('expensive intake callbacks yield before the count limit', async t => {
  const { createExamIntake } = require('../middleware/examIntake');
  const admit = createExamIntake(4, 4, 4);
  const req = { method: 'POST', path: '/api/exams/live/attempt/submit' };
  let clock = 0;
  t.mock.method(performance, 'now', () => clock);
  const results = [];
  for (let index = 0; index < 3; index++) {
    const res = new EventEmitter();
    admit(req, res, () => {
      results.push(index);
      clock += 3;
      res.emit('finish');
    });
  }
  for (let count = 1; count <= 3; count++) {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(results.length, count);
  }
  assert.deepEqual(results, [0, 1, 2]);
});

test('exam body buffering limits pending bytes and releases capacity after a response', async t => {
  const express = require('express');
  const { createExamBodyParser, decodeExamBody } = require('../middleware/examIntake');
  const app = express();
  const route = '/api/exams/live/attempt/answers';
  app.use(createExamBodyParser(express.json({ limit: 10 * 1024 }), 10 * 1024, 20));
  let markReady;
  let release;
  const ready = new Promise(resolve => { markReady = resolve; });
  const hold = new Promise(resolve => { release = resolve; });
  app.put(route, async (req, res, next) => {
    try {
      assert.equal(Buffer.isBuffer(req.body), req.headers['transfer-encoding'] === undefined);
      if (req.headers['x-hold']) { markReady(); await hold; }
      res.json(decodeExamBody(req));
    } catch (error) { next(error); }
  });
  app.post('/other', (req, res) => res.json(req.body));
  app.use((err, _req, res, _next) => res.status(err.status || 500).json({ error: err.message }));
  const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  t.after(() => { release(); server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const url = `http://127.0.0.1:${server.address().port}`;
  const call = (body, headers = {}, path = route, method = 'PUT') => fetch(url + path, {
    method, headers: { 'Content-Type': 'application/json', ...headers }, body,
  });
  const first = call('{"revision":1}', { 'x-hold': '1' });
  await ready;
  const second = await call('{"revision":2}');
  assert.equal(second.status, 503);
  assert.equal((await second.json()).code, 'EXAM_INTAKE_BUSY');
  release();
  assert.deepEqual(await (await first).json(), { revision: 1 });
  assert.deepEqual(await (await call('{"revision":3}')).json(), { revision: 3 });
  const split = (contentLength) => new Promise((resolve, reject) => {
    const request = require('node:http').request(url + route, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', ...contentLength },
    }, response => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { text += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, text }));
      response.on('error', reject);
    });
    request.on('error', reject);
    request.write('{"revision":');
    setTimeout(() => request.end('4}'), 10);
  });
  assert.deepEqual(await split({ 'Content-Length': '14' }), { status: 200, text: '{"revision":4}' });
  assert.deepEqual(await split({}), { status: 200, text: '{"revision":4}' });
  assert.equal((await call('"not an object"')).status, 400);
  assert.deepEqual(await (await call('{"other":true}', {}, '/other', 'POST')).json(), { other: true });
});
