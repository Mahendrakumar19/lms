require('dotenv').config();
const { Pool } = require('pg');
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'twelve_edu',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
});

(async () => {
  const views = await pool.query("SELECT matviewname FROM pg_matviews WHERE schemaname='public'");
  console.log('Materialized views:', views.rows.map(r => r.matviewname).join(', ') || 'NONE');

  const funcs = await pool.query(
    "SELECT routine_name FROM information_schema.routines WHERE routine_schema='public' AND (routine_name LIKE '%admission%' OR routine_name LIKE '%refresh%' OR routine_name LIKE '%allot%' OR routine_name LIKE '%generate%') GROUP BY routine_name"
  );
  console.log('Functions:', funcs.rows.map(r => r.routine_name).join(', ') || 'NONE');

  const trigs = await pool.query(
    "SELECT trigger_name, event_object_table FROM information_schema.triggers WHERE trigger_schema='public' AND event_object_table IN ('admission_forms','exam_results','online_exam_sessions','seat_allotments') "
  );
  console.log('Triggers on admission tables:');
  trigs.rows.forEach(t => console.log(` - ${t.event_object_table}: ${t.trigger_name}`));

  const partitions = await pool.query(
    "SELECT count(*)::int AS n FROM pg_inherits WHERE inhparent = 'online_exam_answers'::regclass"
  );
  console.log('online_exam_answers partitions:', partitions.rows[0].n);

  const uniqueIdx = await pool.query(
    "SELECT indexname FROM pg_indexes WHERE tablename='online_exam_answers' AND indexdef LIKE '%UNIQUE%'"
  );
  console.log('Unique indexes on online_exam_answers:', uniqueIdx.rows.map(r => r.indexname).join(', ') || 'NONE');

  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });
