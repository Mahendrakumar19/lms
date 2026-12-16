// Exam-only rehearsal service. No production environment file, URL or credentials are used.
const { randomBytes, randomUUID } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { monitorEventLoopDelay, performance } = require('node:perf_hooks');
const express = require('../backend/node_modules/express');
const compression = require('../backend/node_modules/compression');

const work = resolve(__dirname, '../.local-exam-staging');
Object.assign(process.env, {
  DOTENV_CONFIG_PATH: join(work, 'no-environment-file'),
  DB_HOST: '127.0.0.1', DB_PORT: '55489', DB_NAME: 'exam_stage', DB_USER: 'exam_stage', DB_PASSWORD: '',
  DB_POOL_MIN: '0', DB_POOL_MAX: '24', PGOPTIONS: '', NODE_ENV: 'production',
  REDIS_URL: 'redis://127.0.0.1:56389/0', ADMIN_MASTER_KEY: '',
  JWT_ACCESS_SECRET: randomBytes(48).toString('hex'), JWT_REFRESH_SECRET: randomBytes(48).toString('hex'), JWT_ACCESS_EXPIRY: '1h',
});

const { pool, withTransaction } = require('../backend/config/database');
const { redis, initRedis } = require('../backend/config/redis');
const { signAccessToken } = require('../backend/services/jwt');
const { generalApiRateLimit } = require('../backend/middleware/rateLimiter');
const { snapshotLivePapers } = require('../backend/services/liveExam');
const exams = require('../backend/routes/exams').default;

async function main() {
  const total = Number(process.argv[2] ?? 30000);
  if (!Number.isSafeInteger(total) || total < 1 || total > 30000) throw new Error('Use 1 to 30,000 local synthetic students.');
  const serverAddress = (await pool.query('SELECT host(inet_server_addr()) AS ip, inet_server_port() AS port, current_database() AS db')).rows[0];
  if (serverAddress.ip !== '127.0.0.1' || serverAddress.port !== 55489 || serverAddress.db !== 'exam_stage') throw new Error('Isolated database assertion failed.');
  await initRedis();
  // The regular backend startup adds this column after Prisma bootstrap.
  await pool.query('ALTER TABLE courses ADD COLUMN IF NOT EXISTS instructor_id VARCHAR(64)');
  await pool.query(`CREATE TABLE IF NOT EXISTS system_settings (key VARCHAR(100) PRIMARY KEY, value JSONB NOT NULL)`);
  for (const migration of ['007_exam_runtime_tables.sql', '009_scheduled_quiz_attempts.sql', '010_live_exam_runtime.sql']) {
    await pool.query(readFileSync(join(__dirname, '../backend/migrations', migration), 'utf8'));
  }
  const org = randomUUID();
  const course = randomUUID();
  const quiz = randomUUID();
  const schedule = randomUUID();
  const candidates = Array.from({ length: total }, () => randomUUID());
  const questions = Array.from({ length: 100 }, () => randomUUID());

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
  });
  await pool.query('ANALYZE');
  if (!(await require('../backend/dbPostgres').lmsDB.getCourseById(course))) throw new Error('Course route preflight failed.');

  const sockets = new Set();
  const app = express();
  const lag = monitorEventLoopDelay({ resolution: 20 });
  lag.enable();
  const resources = { poolWaiting: 0, rss: 0, cpu: process.cpuUsage(), began: performance.now(), elu: performance.eventLoopUtilization() };
  const sample = setInterval(() => {
    resources.poolWaiting = Math.max(resources.poolWaiting, pool.waitingCount);
    resources.rss = Math.max(resources.rss, process.memoryUsage().rss);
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
    res.json({ counts, api: {
      elapsedMs: performance.now() - resources.began, cpuMs: (cpu.user + cpu.system) / 1000,
      eventLoopUtilization: performance.eventLoopUtilization(resources.elu).utilization,
      eventLoopP99Ms: lag.percentile(99) / 1e6, maxPoolWaiters: resources.poolWaiting,
      maxRssMiB: resources.rss / 1048576, connectionLimit: pool.options.max,
    } });
  });
  app.use((req, res, next) => { res.setHeader('X-Stage-Ingress-Ms', Date.now().toString()); next(); });
  app.use(compression());
  app.use(express.json({ limit: '256kb' }));
  app.use(generalApiRateLimit);
  app.use('/api/exams', exams);
  app.use((err, _req, res, _next) => {
    console.error(err.code ?? err.name, err.message);
    res.status(err.status ?? 500).json({ success: false, error: 'Stage request failed.' });
  });
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  server.keepAliveTimeout = 30000;
  server.on('connection', socket => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); });
  app.post('/__stage/stop', (_req, res) => {
    res.sendStatus(204);
    setTimeout(async () => {
      clearInterval(sample);
      for (const socket of sockets) socket.destroy();
      server.close();
      await Promise.all([pool.end(), redis.quit()]);
    }, 100);
  });
  const tokens = candidates.map(userId => signAccessToken({ userId, sessionId: randomUUID(), role: 'student' }));
  writeFileSync(join(work, 'fixture.json'), JSON.stringify({
    base: `http://127.0.0.1:${server.address().port}`, course, quiz, schedule, tokens, seededAt: new Date().toISOString(),
    answers: Object.fromEntries(questions.map(id => [id, ['0']])),
  }), { mode: 0o600 });
  console.log(`Stage ready. Seeded ${total} candidates, ${questions.length} questions, API at loopback port ${server.address().port}.`);
}

main().catch(async err => {
  console.error(err.message);
  await pool.end();
  redis.disconnect();
  process.exitCode = 1;
});
