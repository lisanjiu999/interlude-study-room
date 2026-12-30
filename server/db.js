import {mkdirSync, readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {hashPassword} from './security.js';

const SERVER_DIR = dirname(fileURLToPath(import.meta.url));
const SCHEMA_SQL = readFileSync(resolve(SERVER_DIR, 'schema.sql'), 'utf8');

function tableColumns(db, tableName) {
  try {
    return db.prepare(`PRAGMA table_info(${tableName})`).all().map(c => c.name);
  } catch {
    return [];
  }
}

function migrateLegacySchema(db, logger) {
  const userCols = tableColumns(db, 'users');
  const recordCols = tableColumns(db, 'study_records');
  const checkinCols = tableColumns(db, 'study_checkins');
  const hasAuditLogs = tableColumns(db, 'audit_logs').length > 0;

  const needsUserMig = userCols.includes('phone') || userCols.includes('role');
  const needsRecordMig = recordCols.includes('record_status') || recordCols.includes('void_reason');
  const needsCheckinMig = checkinCols.includes('status') || checkinCols.includes('reviewer_id') || checkinCols.includes('target_minutes');

  if (!needsUserMig && !needsRecordMig && !needsCheckinMig && !hasAuditLogs) return;

  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN IMMEDIATE');
  try {
    if (hasAuditLogs) {
      db.exec('DROP TABLE IF EXISTS audit_logs;');
    }

    if (needsUserMig) {
      db.exec(`
        CREATE TABLE users_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT NOT NULL UNIQUE,
          display_name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('active', 'disabled')) DEFAULT 'active',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        INSERT INTO users_new (id, username, display_name, password_hash, status, created_at, updated_at)
        SELECT id, username, REPLACE(display_name, '（自习学员）', ''), password_hash, status, created_at, updated_at
        FROM users
        WHERE role != 'supervisor';
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
        DELETE FROM auth_sessions WHERE user_id NOT IN (SELECT id FROM users);
        DELETE FROM user_study_states WHERE user_id NOT IN (SELECT id FROM users);
      `);
    }

    if (needsRecordMig) {
      db.exec(`
        CREATE TABLE study_records_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          record_uid TEXT NOT NULL,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          client_request_id TEXT,
          kind TEXT NOT NULL CHECK (kind IN ('focus', 'break', 'free')),
          note TEXT NOT NULL DEFAULT '',
          started_at INTEGER NOT NULL,
          ended_at INTEGER NOT NULL,
          duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
          pause_count INTEGER NOT NULL DEFAULT 0 CHECK (pause_count >= 0),
          is_completed INTEGER NOT NULL DEFAULT 0 CHECK (is_completed IN (0, 1)),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          UNIQUE (user_id, record_uid),
          UNIQUE (user_id, client_request_id)
        );
        INSERT INTO study_records_new (
          id, record_uid, user_id, client_request_id, kind, note,
          started_at, ended_at, duration_ms, pause_count, is_completed, created_at, updated_at
        )
        SELECT
          id, record_uid, user_id, client_request_id, kind, note,
          started_at, ended_at, duration_ms, pause_count, is_completed, created_at, updated_at
        FROM study_records
        WHERE record_status != 'voided' AND user_id IN (SELECT id FROM users);
        DROP TABLE study_records;
        ALTER TABLE study_records_new RENAME TO study_records;
        DELETE FROM study_record_tasks WHERE record_id NOT IN (SELECT id FROM study_records);
        CREATE INDEX IF NOT EXISTS idx_study_records_user_ended ON study_records(user_id, ended_at DESC);
      `);
    }

    if (needsCheckinMig) {
      db.exec(`
        CREATE TABLE study_checkins_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          client_request_id TEXT,
          checkin_date TEXT NOT NULL,
          actual_minutes INTEGER NOT NULL DEFAULT 0 CHECK (actual_minutes >= 0),
          record_count INTEGER NOT NULL DEFAULT 0 CHECK (record_count >= 0),
          completed_tasks INTEGER NOT NULL DEFAULT 0 CHECK (completed_tasks >= 0),
          reflection TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          UNIQUE (user_id, checkin_date),
          UNIQUE (user_id, client_request_id)
        );
        INSERT OR REPLACE INTO study_checkins_new (
          id, user_id, client_request_id, checkin_date,
          actual_minutes, record_count, completed_tasks, reflection, created_at, updated_at
        )
        SELECT
          id, user_id, client_request_id, checkin_date,
          actual_minutes, record_count, completed_tasks, reflection, created_at, updated_at
        FROM study_checkins
        WHERE status != 'voided' AND user_id IN (SELECT id FROM users)
        ORDER BY updated_at ASC, id ASC;
        DROP TABLE study_checkins;
        ALTER TABLE study_checkins_new RENAME TO study_checkins;
        CREATE INDEX IF NOT EXISTS idx_study_checkins_user_date ON study_checkins(user_id, checkin_date DESC);
      `);
    }

    db.exec('COMMIT');
    logger?.info('db.migrated_simplified_schema', {needsUserMig, needsRecordMig, needsCheckinMig, hasAuditLogs});
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

export function openDatabase(config, logger) {
  if (config.dbPath !== ':memory:') {
    mkdirSync(dirname(config.dbPath), {recursive: true});
  }
  const db = new DatabaseSync(config.dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (config.dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA busy_timeout = 5000;');
  migrateLegacySchema(db, logger);
  db.exec(SCHEMA_SQL);

  if (config.seedDemoAccounts) {
    seedInitialAccounts(db, config, logger);
  }
  return db;
}

function seedInitialAccounts(db, config, logger) {
  const countRow = db.prepare('SELECT COUNT(*) AS total FROM users').get();
  if (Number(countRow?.total ?? 0) > 0) return;

  const learnerPass = config.demoLearnerPass || 'Study@2026';
  const now = Date.now();

  const insertUser = db.prepare(`
    INSERT INTO users (username, display_name, password_hash, status, created_at, updated_at)
    VALUES (?, ?, ?, 'active', ?, ?)
  `);

  const insertState = db.prepare(`
    INSERT INTO user_study_states (user_id, active_session_json, draft_tasks_json, preferences_json, decor_slots_json, seat, revision, updated_at)
    VALUES (?, NULL, '[]', '{}', '{}', 'sofa', 1, ?)
  `);

  db.exec('BEGIN IMMEDIATE');
  try {
    const learnerRes = insertUser.run(
      config.demoLearnerUsername,
      '林溪',
      hashPassword(learnerPass),
      now,
      now
    );
    insertState.run(Number(learnerRes.lastInsertRowid), now);
    db.exec('COMMIT');
    logger?.info('db.seeded_default_account', {user: config.demoLearnerUsername});
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
