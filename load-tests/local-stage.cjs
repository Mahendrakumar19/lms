// Exam-only rehearsal service. No production environment file, URL or credentials are used.
const { randomBytes, randomUUID } = require('node:crypto');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { readFileSync, writeFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { monitorEventLoopDelay, performance, PerformanceObserver } = require('node:perf_hooks');
const https = require('node:https');
const express = require('../backend/node_modules/express');
const compression = require('../backend/node_modules/compression');
const { createArrivalAudit } = require('./arrival-audit.cjs');

const work = resolve(__dirname, '../.local-exam-staging');
const backendModules = resolve(__dirname, process.argv[6] === 'compiled' ? '../backend/node_modules/.cache/ng-lms-stage' : '../backend');
const backend = name => require(join(backendModules, name));
const sebPilot = process.argv[3] === 'seb-https';
const browserPilot = process.argv[3] === 'browser-pilot';
const preseedAttempts = process.argv[3] === 'distributed-preseed';
const distributedPilot = process.argv[3] === 'distributed-pilot' || preseedAttempts;
const pilotOrigin = 'https://127.0.0.1:55443';
const poolLimit = Number(process.argv[4] ?? 24);
if (!Number.isInteger(poolLimit) || poolLimit < 1 || poolLimit > 56) throw new Error('Invalid isolated database pool limit.');
const apiCount = Number(process.argv[5] ?? 1);
const apiIndex = typeof process.send === 'function' ? Number(process.env.EXAM_STAGE_REPLICA || 0) : 0;
const isReplica = apiIndex > 0;
if (!Number.isInteger(apiCount) || apiCount < 1 || apiCount > 6 || (apiCount > 1 && (!distributedPilot || poolLimit < apiCount)) ||
    !Number.isInteger(apiIndex) || apiIndex < 0 || apiIndex >= apiCount) {
  throw new Error('Multiple isolated APIs require a distributed fixture and at least one database connection per API.');
}
const processPoolLimit = Math.floor(poolLimit / apiCount) + Number(apiIndex < poolLimit % apiCount);
const apiTargets = Array.from({ length: apiCount }, (_, index) => `http://127.0.0.1:${55445 + index}`);
const intakeDiagnostic = process.argv[8] === 'intake-diagnostic';
const compareIntakeWindow = process.argv[8] === 'window-diagnostic';
const traceSocketReceive = distributedPilot && process.argv.slice(8).includes('trace-socket-receive');
const timingSampleEvery = intakeDiagnostic ? (apiIndex % 2 ? 16 : 1) : Number(process.argv[7] ?? 16);
if (!Number.isInteger(timingSampleEvery) || timingSampleEvery < 1 || timingSampleEvery > 64) throw new Error('Invalid timing sample interval.');
const semiSpaceMiB = Number(process.execArgv.find(arg => arg.startsWith('--max-semi-space-size='))?.split('=')[1] ?? 0);
const downstreamLimit = compareIntakeWindow && apiIndex % 2 ? Infinity : processPoolLimit * 4;
Object.assign(process.env, {
  DOTENV_CONFIG_PATH: join(work, 'no-environment-file'),
  DB_HOST: '127.0.0.1', DB_PORT: '55489', DB_NAME: 'exam_stage', DB_USER: 'exam_stage', DB_PASSWORD: '',
  DB_POOL_MIN: '0', DB_POOL_MAX: String(processPoolLimit), PGOPTIONS: '', NODE_ENV: 'production',
  REDIS_URL: 'redis://127.0.0.1:56389/0', ADMIN_MASTER_KEY: '',
  JWT_ACCESS_SECRET: isReplica ? process.env.JWT_ACCESS_SECRET : randomBytes(48).toString('hex'),
  JWT_REFRESH_SECRET: randomBytes(48).toString('hex'), JWT_ACCESS_EXPIRY: '1h',
  LIVE_EXAM_REQUIRE_SEB: sebPilot ? 'true' : 'false',
  SEB_PUBLIC_ORIGIN: sebPilot ? pilotOrigin : '',
  SEB_ALLOW_PAGE_PROOF: 'false',
});

const { pool, withTransaction } = backend('config/database');
const { requestTiming } = backend('config/requestTiming');
const { redis, initRedis } = backend('config/redis');
const { signAccessToken } = backend('services/jwt');
const { generalApiRateLimit } = backend('middleware/rateLimiter');
const { createExamBodyParser, createExamIntake } = backend('middleware/examIntake');
const { authenticate } = backend('middleware/auth');
const { snapshotLivePapers } = backend('services/liveExam');
const exams = backend('routes/exams').default;

async function seed(total) {
  // The regular backend startup adds this column after Prisma bootstrap.
  await pool.query('ALTER TABLE courses ADD COLUMN IF NOT EXISTS instructor_id VARCHAR(64)');
  // Older disposable fixtures created only key and value for the exam toggle.
  const { rows: [settings] } = await pool.query(`SELECT EXISTS (
    SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'system_settings' AND column_name = 'label'
  ) AS complete, to_regclass('public.system_settings') IS NOT NULL AS present`);
  if (settings.present && !settings.complete) {
    await pool.query(`ALTER TABLE system_settings
      ADD COLUMN IF NOT EXISTS value_type VARCHAR(20) NOT NULL DEFAULT 'boolean',
      ADD COLUMN IF NOT EXISTS category VARCHAR(50) NOT NULL DEFAULT 'general',
      ADD COLUMN IF NOT EXISTS label VARCHAR(255) NOT NULL DEFAULT 'Setting',
      ADD COLUMN IF NOT EXISTS description TEXT,
      ADD COLUMN IF NOT EXISTS is_sensitive BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS updated_by VARCHAR(255),
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`);
  }
  for (const migration of ['003_system_control.sql', '007_exam_runtime_tables.sql', '009_scheduled_quiz_attempts.sql', '010_live_exam_runtime.sql']) {
    await pool.query(readFileSync(join(__dirname, '../backend/migrations', migration), 'utf8'));
  }
  const org = randomUUID();
  const course = randomUUID();
  const quiz = randomUUID();
  const schedule = randomUUID();
  const candidates = Array.from({ length: total }, () => randomUUID());
  const questions = Array.from({ length: 100 }, () => randomUUID());
  const answers = Object.fromEntries(questions.map(id => [id, ['0']]));
  const attemptIds = preseedAttempts ? candidates.map(() => randomUUID()) : undefined;

  await withTransaction(async client => {
    await client.query(`INSERT INTO organizations (id,name,slug) VALUES ($1,'Synthetic staging',$1)`, [org]);
    await client.query(`INSERT INTO courses (id,title,slug,type,organization_id,is_published,updated_at)
      VALUES ($1,'Synthetic live exam',$1,'exam',$2,true,NOW())`, [course, org]);
    await client.query(`INSERT INTO quizzes (id,title,course_id,duration,updated_at) VALUES ($1,'Synthetic question paper',$2,30,NOW())`, [quiz, course]);
    await client.query(`INSERT INTO questions (id,quiz_id,question_text,options,correct_answer,order_index,updated_at)
      SELECT id,$2,'Synthetic question ' || pos || '. Read the example prompt and choose the best answer from the four synthetic options.',
        '["Option 0","Option 1","Option 2","Option 3"]','0',pos,NOW()
      FROM unnest($1::varchar[]) WITH ORDINALITY AS q(id,pos)`, [questions, quiz]);
    await client.query(`INSERT INTO users (id,full_name,email,password_hash,role,organization_id,updated_at)
      SELECT id,'Synthetic candidate',id || '@example.test','invalid-login','student',$2,NOW() FROM unnest($1::varchar[]) AS fixture(id)`, [candidates, org]);
    await client.query(`INSERT INTO enrollments (id,user_id,course_id,organization_id,status,updated_at)
      SELECT id,id,$2,$3,'ACTIVE',NOW() FROM unnest($1::varchar[]) AS fixture(id)`, [candidates, course, org]);
    await client.query(`INSERT INTO exam_schedules (id,course_id,title,start_date,end_date,is_active,live_enabled,quiz_ids)
      VALUES ($1,$2,'Isolated rehearsal',NOW() - interval '1 second',NOW() + interval '30 minutes',true,true,ARRAY[$3]::text[])`, [schedule, course, quiz]);
    await snapshotLivePapers(client, schedule, course, [quiz]);
    if (attemptIds) {
      await client.query(`INSERT INTO live_exam_attempts (id,schedule_id,quiz_id,user_id,deadline,answers)
        SELECT candidate.attempt_id,$3,$4,candidate.user_id,NOW() + interval '25 minutes',$5
        FROM unnest($1::uuid[], $2::varchar[]) AS candidate(attempt_id,user_id)`,
      [attemptIds, candidates, schedule, quiz, JSON.stringify(answers)]);
    }
  });
  await pool.query('ANALYZE');
  if (sebPilot) {
    const keys = JSON.parse(readFileSync(join(work, 'seb-pilot-keys.json'), 'utf8'));
    if (!Array.isArray(keys) || !keys.length || !keys.every(key => typeof key === 'string' && /^[a-f0-9]{64}$/i.test(key))) {
      throw new Error('Supply approved Windows Browser Exam Keys in the isolated pilot key file.');
    }
    await pool.query(`CREATE TABLE IF NOT EXISTS seb_configs (
      id text PRIMARY KEY, exam_id text, center_code text, browser_exam_key text,
      is_active boolean NOT NULL, valid_from timestamptz, valid_until timestamptz
    )`);
    await pool.query(`INSERT INTO seb_configs (id, exam_id, browser_exam_key, is_active)
      SELECT gen_random_uuid()::text, $1, key, true FROM unnest($2::text[]) AS key`, [course, keys]);
  }
  if (!(await backend('dbPostgres').lmsDB.getCourseById(course))) throw new Error('Course route preflight failed.');
  const tokens = candidates.map(userId => signAccessToken({ userId, sessionId: randomUUID(), role: 'student' }));
  return { course, quiz, schedule, candidates, tokens, answers, attemptIds };
}

async function main() {
  const total = Number(process.argv[2] ?? 30000);
  if (!Number.isSafeInteger(total) || total < apiCount || total > 30000) throw new Error('Use 1 to 30,000 local synthetic students.');
  const replicaInput = isReplica ? once(process, 'message') : null;
  const serverAddress = (await pool.query('SELECT host(inet_server_addr()) AS ip, inet_server_port() AS port, current_database() AS db')).rows[0];
  if (serverAddress.ip !== '127.0.0.1' || serverAddress.port !== 55489 || serverAddress.db !== 'exam_stage') throw new Error('Isolated database assertion failed.');
  await initRedis();
  const fixture = isReplica ? (await replicaInput)[0] : await seed(total);
  const { course, quiz, schedule, candidates, tokens, answers, attemptIds } = fixture;
  const partition = index => Math.floor(index * tokens.length / apiCount);
  const localTokens = isReplica ? tokens : tokens.slice(0, partition(1));

  const sockets = new Set();
  const app = express();
  const arrivalAudit = distributedPilot ? createArrivalAudit({ course, schedule, tokens: localTokens }) : null;
  let arrivalPlan;
  if (arrivalAudit) {
    app.post('/__stage/arrival-plan', express.json({ limit: '2kb' }), (req, res) => {
      try {
        arrivalAudit.configure(req.body);
        arrivalPlan = req.body;
        res.sendStatus(204);
      } catch (error) {
        res.status(400).json({ error: error.message });
      }
    });
    app.get('/__stage/arrivals', (_req, res) => res.json(arrivalAudit.snapshot()));
  }
  const timings = { start: {}, save: {}, submit: {} };
  const observed = { start: 0, save: 0, submit: 0 };
  const gc = Object.fromEntries(Object.keys(timings).map(phase => [phase, { firstSecondMs: 0, firstFiveSecondsMs: 0, events: 0, maxPauseMs: 0 }]));
  const httpPauses = { start: 0, save: 0, submit: 0 };
  const gcObserver = new PerformanceObserver(list => {
    if (!arrivalPlan) return;
    for (const entry of list.getEntries()) {
      const began = performance.timeOrigin + entry.startTime;
      const ended = began + entry.duration;
      for (const [phase, totals] of Object.entries(gc)) {
        const release = arrivalPlan[phase];
        const overlap = Math.min(release + 5000, ended) - Math.max(release, began);
        if (overlap <= 0) continue;
        totals.firstFiveSecondsMs += overlap;
        totals.firstSecondMs += Math.max(0, Math.min(release + 1000, ended) - Math.max(release, began));
        totals.events++;
        totals.maxPauseMs = Math.max(totals.maxPauseMs, entry.duration);
      }
    }
  });
  if (distributedPilot) gcObserver.observe({ entryTypes: ['gc'] });
  const lag = monitorEventLoopDelay({ resolution: 20 });
  lag.enable();
  const resources = { poolWaiting: 0, rss: 0, cpu: process.cpuUsage(), began: performance.now(), elu: performance.eventLoopUtilization() };
  const sample = setInterval(() => {
    resources.poolWaiting = Math.max(resources.poolWaiting, pool.waitingCount);
    resources.rss = Math.max(resources.rss, process.memoryUsage.rss());
  }, 25).unref();
  app.post('/__stage/begin', (_req, res) => {
    resources.poolWaiting = 0;
    resources.rss = 0;
    resources.cpu = process.cpuUsage();
    resources.began = performance.now();
    resources.elu = performance.eventLoopUtilization();
    lag.reset();
    res.sendStatus(204);
  });
  app.get('/__stage/reconcile', async (_req, res) => {
    const { rows: [counts] } = await pool.query(`SELECT COUNT(*)::int AS started,
      COUNT(a.saved_at)::int AS saved, COUNT(a.completed_at)::int AS submitted, COUNT(q.id)::int AS grade_rows,
      COUNT(DISTINCT a.user_id)::int AS distinct_candidates,
      COUNT(*) FILTER (WHERE a.result->>'usedSavedDraft' = 'true')::int AS deadline_fallback
      FROM live_exam_attempts a LEFT JOIN quiz_attempts q ON q.id = a.id::text WHERE a.schedule_id = $1`, [schedule]);
    const cpu = process.cpuUsage(resources.cpu);
    const timing = Object.fromEntries(Object.entries(timings).map(([phase, metrics]) => [phase,
      Object.fromEntries(Object.entries(metrics).map(([name, samples]) => {
        samples.sort((a, b) => a - b);
        const at = percentile => Math.round(samples[Math.floor((samples.length - 1) * percentile)] * 100) / 100;
        return [name, { count: samples.length, p50: at(.50), p95: at(.95), p99: at(.99) }];
      }))]));
    res.json({ counts, timing, api: {
      elapsedMs: performance.now() - resources.began, cpuMs: (cpu.user + cpu.system) / 1000,
      eventLoopUtilization: performance.eventLoopUtilization(resources.elu).utilization,
      eventLoopP99Ms: lag.percentile(99) / 1e6, maxPoolWaiters: resources.poolWaiting,
      maxRssMiB: resources.rss / 1048576, connectionLimit: pool.options.max,
      timingSampleEvery, semiSpaceMiB, downstreamLimit: Number.isFinite(downstreamLimit) ? downstreamLimit : null, gc, httpPauses,
    } });
  });
  app.use((req, res, next) => {
    const arrival = Date.now();
    res.setHeader('X-Stage-Ingress-Ms', String(arrival));
    arrivalAudit?.record(req.method, req.path, req.headers.authorization, arrival);
    const phase = req.method === 'PUT' && req.path.endsWith('/answers') ? 'save'
      : req.method === 'POST' && (req.path.endsWith('/conduct') ? 'start' : req.path.endsWith('/submit') ? 'submit' : null);
    if (!phase || observed[phase]++ % timingSampleEvery !== 0) return next();
    const started = performance.now();
    const timing = {};
    res.on('finish', () => {
      if (res.statusCode !== 200) return;
      timing.apiTotal = performance.now() - started;
      for (const [key, value] of Object.entries(timing)) (timings[phase][key] ??= []).push(value);
    });
    requestTiming.run(timing, next);
  });
  app.use(compression());
  const jsonLimit = 256 * 1024;
  app.use(createExamBodyParser(express.json({ limit: jsonLimit }), jsonLimit));
  app.use(createExamIntake(undefined, undefined, downstreamLimit));
  app.use(generalApiRateLimit);
  if (distributedPilot) {
    app.use('/api/exams', (_req, res, next) => {
      res.setHeader('X-Stage-Routes-Ms', String(Date.now()));
      next();
    });
  }
  app.use('/api/exams', exams);
  if (browserPilot) {
    app.get('/api/auth/profile', authenticate, (req, res) => {
      if (!candidates.includes(req.user.userId)) return res.sendStatus(404);
      res.json({ success: true, data: { id: req.user.userId, role: 'student', fullName: 'Synthetic candidate' } });
    });
    app.get('/__stage/proctor-events', async (_req, res) => {
      const { rows } = await pool.query(`SELECT e.kind, COUNT(*)::int AS count FROM live_exam_proctor_events e
        JOIN live_exam_attempts a ON a.id = e.attempt_id WHERE a.schedule_id = $1 GROUP BY e.kind`, [schedule]);
      res.json(Object.fromEntries(rows.map(row => [row.kind, row.count])));
    });
  }
  app.use((err, _req, res, _next) => {
    console.error(err.code ?? err.name, err.message);
    res.status(err.status ?? 500).json({ success: false, error: 'Stage request failed.' });
  });
  if (sebPilot) {
    app.get('/seb-pilot', (_req, res) => {
      res.set('Cache-Control', 'no-store').type('html').send(`<!doctype html><html lang="en"><meta charset="utf-8">
        <title>SEB staging pilot</title><main><h1>SEB staging pilot</h1>
        <p>This loopback fixture uses one synthetic candidate.</p>
        <button id="run">Start, autosave and submit</button><pre id="status" role="status"></pre>
        </main><script>
        const button = document.querySelector('#run');
        const status = document.querySelector('#status');
        const fixture = ${JSON.stringify({ token: tokens[0], course, schedule, quiz })};
        async function call(method, path, body) {
          const response = await fetch('/api/exams' + path, { method, headers: {
            Authorization: 'Bearer ' + fixture.token, 'Content-Type': 'application/json'
          }, body: body === undefined ? undefined : JSON.stringify(body) });
          const result = await response.json();
          if (!response.ok) throw new Error(response.status + ' ' + (result.error || 'Request failed'));
          return result.data;
        }
        button.onclick = async () => {
          button.disabled = true;
          status.textContent = '';
          try {
            const started = await call('POST', '/modules/' + fixture.course + '/sessions/' + fixture.schedule + '/conduct', { quizId: fixture.quiz });
            status.textContent += 'Start accepted\\n';
            const attempt = '/live/' + started.attemptId;
            const paper = await call('GET', attempt);
            const draft = { revision: paper.revision, answers: { [paper.questions[0].id]: [paper.questions[0].options[0].id] } };
            const saved = await call('PUT', attempt + '/answers', draft);
            if (saved.revision !== draft.revision + 1) throw new Error('Autosave did not advance the revision');
            draft.revision = saved.revision;
            status.textContent += 'Autosave revision ' + saved.revision + '\\n';
            const result = await call('POST', attempt + '/submit', { draft });
            if (!result.submitted || result.attemptId !== started.attemptId) throw new Error('Submit receipt mismatch');
            status.textContent += 'Submit accepted';
          } catch (error) {
            status.textContent += error.message;
            button.disabled = false;
          }
        };
        </script></html>`);
    });
  }
  const server = await new Promise((resolve, reject) => {
    const listener = sebPilot
      ? https.createServer({
        key: readFileSync(join(work, 'seb-pilot-tls.key')),
        cert: readFileSync(join(work, 'seb-pilot-tls.pem')),
      }, app).listen(55443, '127.0.0.1')
      : app.listen(browserPilot || distributedPilot ? 55445 + apiIndex : 0, '127.0.0.1');
    listener.once('error', reject);
    listener.once('listening', () => resolve(listener));
  });
  server.keepAliveTimeout = 30000;
  server.on('connection', socket => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); });
  if (distributedPilot) {
    const socketReceiveTimes = new WeakMap();
    server.on('connection', socket => socket.on('pause', () => {
      if (!arrivalPlan) return;
      const at = Date.now();
      for (const phase of Object.keys(httpPauses)) {
        if (at >= arrivalPlan[phase] && at < arrivalPlan[phase] + 1000) httpPauses[phase]++;
      }
    }));
    if (traceSocketReceive) {
      // Listening to data uses Node's JavaScript stream delivery path rather
      // than its native parser's direct socket consumption. Keep this opt-in.
      server.on('connection', socket => socket.prependListener('data', () => {
        socketReceiveTimes.set(socket, Date.now());
      }));
    }
    server.prependListener('request', (req, res) => {
      const headersAt = Date.now();
      res.setHeader('X-Stage-Headers-Ms', String(headersAt));
      if (traceSocketReceive) {
        const receivedAt = socketReceiveTimes.get(req.socket);
        if (receivedAt !== undefined) res.setHeader('X-Stage-Socket-Receive-Ms', String(receivedAt));
      }
    });
  }
  const replicas = [];
  let stopping = false;
  async function stopStage() {
    if (stopping) return;
    stopping = true;
    clearInterval(sample);
    gcObserver.disconnect();
    for (const socket of sockets) socket.destroy();
    server.close();
    for (const replica of replicas) {
      if (replica.connected) replica.disconnect();
    }
    await Promise.all([pool.end(), redis.quit()]);
  }
  app.post('/__stage/stop', (_req, res) => {
    res.sendStatus(204);
    setTimeout(() => void stopStage(), 100);
  });
  if (isReplica) {
    process.once('disconnect', () => void stopStage());
    process.send('ready');
    return;
  }
  if (apiCount > 1) {
    try {
      await Promise.all(apiTargets.slice(1).map(async (_target, offset) => {
        const index = offset + 1;
        const execArgv = intakeDiagnostic ? process.execArgv.filter(arg => !arg.startsWith('--max-semi-space-size='))
          .concat(`--max-semi-space-size=${index >= 2 ? 24 : 8}`) : process.execArgv;
        const replica = fork(__filename, process.argv.slice(2), { execArgv, env: { ...process.env, EXAM_STAGE_REPLICA: String(index) } });
        replicas.push(replica);
        const ready = once(replica, 'message', { signal: AbortSignal.timeout(45000) });
        const exited = once(replica, 'exit').then(() => { throw new Error(`Isolated API ${index + 1} exited.`); });
        replica.send({ course, quiz, schedule, tokens: tokens.slice(partition(index), partition(index + 1)) });
        const [message] = await Promise.race([ready, exited]);
        if (message !== 'ready') throw new Error(`Isolated API ${index + 1} did not report readiness.`);
      }));
    } catch (error) {
      await stopStage();
      console.error(error.message);
      process.exitCode = 1;
      return;
    }
  }
  const fixtureFile = sebPilot ? 'seb-pilot-fixture.json' : browserPilot ? 'browser-pilot-fixture.json'
    : distributedPilot ? 'distributed-pilot-fixture.json' : 'fixture.json';
  writeFileSync(join(work, fixtureFile), JSON.stringify({
    base: sebPilot ? pilotOrigin : `http://127.0.0.1:${server.address().port}`, course, quiz, schedule, tokens, seededAt: new Date().toISOString(),
    answers, attemptIds, apiTargets: apiCount > 1 ? apiTargets : undefined,
  }), { mode: 0o600 });
  console.log(`Stage ready. Seeded ${total} candidates, ${Object.keys(answers).length} questions, ${apiCount} loopback API process(es).`);
}

main().catch(async err => {
  console.error(err.message);
  await pool.end();
  redis.disconnect();
  process.exitCode = 1;
});
