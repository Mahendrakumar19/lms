const assert = require('node:assert/strict');
const { test } = require('node:test');
const { LiveExamSubmitBusy, LiveExamSubmitQueue } = require('../services/liveExamSubmitQueue');

test('submit queue admits FIFO and frees capacity when a waiting request disconnects', async () => {
  const queue = new LiveExamSubmitQueue(1, 2, 5000);
  const signal = new AbortController().signal;
  const disconnected = new AbortController();
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const order = [];
  const first = queue.run(signal, () => held);
  const canceled = queue.run(disconnected.signal, () => assert.fail('A canceled waiter reached the database'));
  const next = queue.run(signal, async () => order.push('next'));
  await assert.rejects(queue.run(signal, () => assert.fail('Queue accepted more than its capacity')), LiveExamSubmitBusy);
  const cancellation = assert.rejects(canceled, { name: 'AbortError' });
  disconnected.abort();
  await cancellation;
  const last = queue.run(signal, async () => order.push('last'));
  release();
  await Promise.all([first, next, last]);
  assert.deepEqual(order, ['next', 'last']);
});

test('a timed-out waiter is never admitted when the active submission finishes', async () => {
  const queue = new LiveExamSubmitQueue(1, 1, 20);
  const signal = new AbortController().signal;
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const first = queue.run(signal, () => held);
  await assert.rejects(queue.run(signal, () => assert.fail('An expired waiter reached the database')), LiveExamSubmitBusy);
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
