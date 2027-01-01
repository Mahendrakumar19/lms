// Loopback-only transport control. It never reaches Express, Redis or PostgreSQL.
const { createServer: tcpServer, createConnection } = require('node:net');
const { createServer: httpServer } = require('node:http');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const { once } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');

const socketsPerRun = 512;
const depth = 6;
const total = socketsPerRun * depth;
const body = JSON.stringify({ draft: { revision: 1, answers: Object.fromEntries(Array.from({ length: 100 }, (_, index) =>
  [`00000000-0000-0000-0000-${String(index).padStart(12, '0')}`, ['0']])) } });
const request = Buffer.from('POST /api/exams/live/00000000-0000-0000-0000-000000000000/submit HTTP/1.1\r\n' +
  'Host: 127.0.0.1\r\nAuthorization: Bearer ' + 'x'.repeat(250) + '\r\nContent-Type: application/json\r\n' +
  `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
const batch = Buffer.concat(Array(depth).fill(request));

async function sendBurst() {
  const sockets = [];
  try {
    for (let offset = 0; offset < socketsPerRun; offset += 16) {
      await Promise.all(Array.from({ length: 16 }, async () => {
        const socket = createConnection(workerData.port, '127.0.0.1');
        sockets.push(socket);
        socket.resume();
        await once(socket, 'connect');
        socket.setNoDelay(true);
      }));
      await sleep(20);
    }
    parentPort.postMessage('ready');
    const [barrier] = await once(parentPort, 'message');
    while (Date.now() <= barrier) await sleep(Math.max(1, barrier + 1 - Date.now()));
    let writtenFirstSecond = 0;
    await Promise.all(sockets.map(socket => new Promise((resolve, reject) => {
      socket.write(batch, error => {
        if (error) return reject(error);
        if (Date.now() < barrier + 1000) writtenFirstSecond += depth;
        resolve();
      });
    })));
    parentPort.postMessage(writtenFirstSecond);
    await once(parentPort, 'message');
  } finally {
    for (const socket of sockets) socket.destroy();
  }
}

async function measure(mode) {
  const arrivals = [];
  const response = Buffer.from('HTTP/1.1 204 No Content\r\nConnection: keep-alive\r\n\r\n');
  const server = mode === 'tcp' ? tcpServer(socket => {
    let bytes = 0;
    socket.on('data', chunk => {
      bytes += chunk.length;
      const now = Date.now();
      while (bytes >= request.length) {
        arrivals.push(now);
        bytes -= request.length;
        socket.write(response);
      }
    });
  }) : httpServer((req, res) => {
    arrivals.push(Date.now());
    req.resume();
    res.writeHead(204).end();
  });
  const sockets = new Set();
  server.on('connection', socket => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const worker = new Worker(__filename, { workerData: { port: server.address().port } });
  try {
    await once(worker, 'message', { signal: AbortSignal.timeout(15000) });
    const barrier = Date.now() + 500;
    worker.postMessage(barrier);
    const [writtenFirstSecond] = await once(worker, 'message', { signal: AbortSignal.timeout(8000) });
    const timeout = barrier + 7000;
    while (arrivals.length < total && Date.now() < timeout) await sleep(10);
    if (arrivals.length !== total) throw new Error(`${mode} received ${arrivals.length} of ${total} requests`);
    const offsets = arrivals.map(at => at - barrier).sort((a, b) => a - b);
    console.log(JSON.stringify({ mode, sockets: socketsPerRun, depth, total, writtenFirstSecond,
      receivedFirstSecond: offsets.filter(ms => ms >= 0 && ms < 1000).length,
      p95Ms: offsets[Math.floor((total - 1) * .95)], maxMs: offsets.at(-1) }));
  } finally {
    await worker.terminate();
    for (const socket of sockets) socket.destroy();
    await new Promise(resolve => server.close(resolve));
  }
}

(isMainThread ? (async () => { await measure('tcp'); await measure('http-headers'); })() : sendBurst())
  .catch(error => { console.error(error.message); process.exitCode = 1; });
