"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const database_1 = require("../config/database");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
async function runMigration(migrationFile) {
    try {
        const sqlPath = path_1.default.join(process.cwd(), 'migrations', migrationFile);
        console.log(`Running migration: ${migrationFile}`);
        const sql = fs_1.default.readFileSync(sqlPath, 'utf8');
        await database_1.pool.query(sql);
        console.log(`✅ Migration ${migrationFile} completed successfully!`);
        // Verify tables created
        const result = await database_1.pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name");
        console.log('\nTables in database:');
        result.rows.forEach((r) => console.log(' -', r.table_name));
    }
    catch (err) {
        console.error(`❌ Migration ${migrationFile} failed:`, err.message);
        throw err;
    }
    finally {
        await database_1.pool.end();
    }
}
const migrationFile = process.argv[2] || '002_btech_admission_system.sql';
runMigration(migrationFile).catch(console.error);
