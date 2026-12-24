import {mkdirSync, readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {hashPassword} from './security.js';

const SERVER_DIR = dirname(fileURLToPath(import.meta.url));
const SCHEMA_SQL = readFileSync(resolve(SERVER_DIR, 'schema.sql'), 'utf8');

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
  db.exec(SCHEMA_SQL);

  if (config.seedDemoAccounts) {
    seedInitialAccounts(db, config, logger);
  }
  return db;
}

function seedInitialAccounts(db, config, logger) {
  const countRow = db.prepare('SELECT COUNT(*) AS total FROM users').get();
  if (Number(countRow?.total ?? 0) > 0) return;

  // Fallback bootstrap passwords come from config/env or deterministic local demo defaults documented in .env.example & README.md
  const learnerPass = config.demoLearnerPass || 'Study@2026';
  const supervisorPass = config.demoSupervisorPass || 'Mentor@2026';
  const now = Date.now();

  const insertUser = db.prepare(`
    INSERT INTO users (username, display_name, phone, password_hash, role, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'active', ?, ?)
  `);

  const insertState = db.prepare(`
    INSERT INTO user_study_states (user_id, active_session_json, draft_tasks_json, preferences_json, decor_slots_json, seat, revision, updated_at)
    VALUES (?, NULL, '[]', '{}', '{}', 'sofa', 1, ?)
  `);

  db.exec('BEGIN IMMEDIATE');
  try {
    const learnerRes = insertUser.run(
      config.demoLearnerUsername,
      '林溪（自习学员）',
      '13810248801',
      hashPassword(learnerPass),
      'learner',
      now,
      now
    );
    insertState.run(Number(learnerRes.lastInsertRowid), now);

    const supRes = insertUser.run(
      config.demoSupervisorUsername,
      '沈老师（督学管理员）',
      '13910249902',
      hashPassword(supervisorPass),
      'supervisor',
      now,
      now
    );
    insertState.run(Number(supRes.lastInsertRowid), now);

    db.prepare(`
      INSERT INTO audit_logs (user_id, action, target_type, target_id, detail, ip_address, created_at)
      VALUES (?, 'system.seed_accounts', 'users', 'init', '初始化双角色演示账号（learner + supervisor）', '127.0.0.1', ?)
    `).run(Number(supRes.lastInsertRowid), now);

    db.exec('COMMIT');
    logger?.info('db.seeded_demo_accounts', {
      learner: config.demoLearnerUsername,
      supervisor: config.demoSupervisorUsername
    });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
