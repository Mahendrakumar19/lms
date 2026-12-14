import 'dotenv/config';
import { pool } from '../config/database';
import fs from 'fs';
import path from 'path';

async function runMigration(migrationFile: string) {
  try {
    const sqlPath = path.join(process.cwd(), 'migrations', migrationFile);
    console.log(`Running migration: ${migrationFile}`);
    const sql = fs.readFileSync(sqlPath, 'utf8');
    await pool.query(sql);
    console.log(`✅ Migration ${migrationFile} completed successfully!`);

    // Verify tables created
    const result = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name"
    );
    console.log('\nTables in database:');
    result.rows.forEach((r: any) => console.log(' -', r.table_name));
  } catch (err: any) {
    console.error(`❌ Migration ${migrationFile} failed:`, err.message);
    throw err;
  } finally {
    await pool.end();
  }
}

const migrationFile = process.argv[2] || '002_btech_admission_system.sql';
runMigration(migrationFile).catch(console.error);