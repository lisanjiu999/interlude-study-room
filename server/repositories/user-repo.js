import {escapeSqlLike, maskPhone} from '../security.js';

export function toPublicUser(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    username: row.username,
    displayName: row.display_name,
    phoneMasked: maskPhone(row.phone),
    role: row.role,
    status: row.status,
    createdAt: Number(row.created_at)
  };
}

export function createUserRepo(db) {
  const stmtFindByUsername = db.prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
  const stmtFindByPhone = db.prepare('SELECT * FROM users WHERE phone = ? LIMIT 1');
  const stmtFindById = db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
  const stmtInsertUser = db.prepare(`
    INSERT INTO users (username, display_name, phone, password_hash, role, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'active', ?, ?)
  `);
  const stmtInitStudyState = db.prepare(`
    INSERT INTO user_study_states (user_id, active_session_json, draft_tasks_json, preferences_json, decor_slots_json, seat, revision, updated_at)
    VALUES (?, NULL, '[]', '{}', '{}', 'sofa', 1, ?)
  `);
  const stmtInsertSession = db.prepare(`
    INSERT INTO auth_sessions (token_hash, user_id, ip_address, user_agent, created_at, expires_at, revoked_at)
    VALUES (?, ?, ?, ?, ?, ?, NULL)
  `);
  const stmtFindSession = db.prepare(`
    SELECT
      s.id AS session_id,
      s.token_hash,
      s.user_id,
      s.created_at AS session_created_at,
      s.expires_at,
      s.revoked_at,
      u.id,
      u.username,
      u.display_name,
      u.phone,
      u.role,
      u.status,
      u.created_at
    FROM auth_sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
    LIMIT 1
  `);
  const stmtRevokeSession = db.prepare(`
    UPDATE auth_sessions
    SET revoked_at = ?
    WHERE token_hash = ? AND revoked_at IS NULL
  `);
  const stmtInsertAudit = db.prepare(`
    INSERT INTO audit_logs (user_id, action, target_type, target_id, detail, ip_address, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtListAudit = db.prepare(`
    SELECT
      a.id,
      a.user_id,
      a.action,
      a.target_type,
      a.target_id,
      a.detail,
      a.ip_address,
      a.created_at,
      u.username,
      u.display_name,
      u.role
    FROM audit_logs a
    LEFT JOIN users u ON u.id = a.user_id
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT ?
  `);

  return {
    findByUsername(username) {
      return stmtFindByUsername.get(String(username));
    },

    findByPhone(phone) {
      return stmtFindByPhone.get(String(phone));
    },

    findById(id) {
      return stmtFindById.get(Number(id));
    },

    createUser({username, displayName, phone, passwordHash, role = 'learner'}) {
      const now = Date.now();
      db.exec('BEGIN IMMEDIATE');
      try {
        const res = stmtInsertUser.run(username, displayName, phone, passwordHash, role, now, now);
        const userId = Number(res.lastInsertRowid);
        stmtInitStudyState.run(userId, now);
        db.exec('COMMIT');
        return stmtFindById.get(userId);
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },

    createSession({tokenHash, userId, ipAddress = '', userAgent = '', expiresAt}) {
      const now = Date.now();
      stmtInsertSession.run(tokenHash, Number(userId), String(ipAddress).slice(0, 64), String(userAgent).slice(0, 200), now, Number(expiresAt));
    },

    findSessionWithUser(tokenHash) {
      return stmtFindSession.get(String(tokenHash));
    },

    revokeSession(tokenHash) {
      return stmtRevokeSession.run(Date.now(), String(tokenHash));
    },

    appendAuditLog({userId = null, action, targetType = '', targetId = '', detail = '', ipAddress = ''}) {
      stmtInsertAudit.run(
        userId === null || userId === undefined ? null : Number(userId),
        String(action).slice(0, 64),
        String(targetType).slice(0, 64),
        String(targetId).slice(0, 128),
        String(detail).slice(0, 500),
        String(ipAddress).slice(0, 64),
        Date.now()
      );
    },

    listAuditLogs(limit = 30) {
      return stmtListAudit.all(Number(limit)).map(row => ({
        id: Number(row.id),
        userId: row.user_id ? Number(row.user_id) : null,
        username: row.username || '匿名访客',
        displayName: row.display_name || '未登录访客',
        role: row.role || 'guest',
        action: row.action,
        targetType: row.target_type,
        targetId: row.target_id,
        detail: row.detail,
        ipAddress: row.ip_address,
        createdAt: Number(row.created_at)
      }));
    },

    listLearnersSummary({keyword = '', limit = 50, offset = 0} = {}) {
      const params = [];
      let whereSql = 'WHERE u.id > 0';
      if (keyword) {
        const pattern = `%${escapeSqlLike(keyword)}%`;
        whereSql += " AND (u.username LIKE ? ESCAPE '\\' OR u.display_name LIKE ? ESCAPE '\\')";
        params.push(pattern, pattern);
      }

      const rows = db.prepare(`
        SELECT
          u.id,
          u.username,
          u.display_name,
          u.phone,
          u.role,
          u.status,
          u.created_at,
          COALESCE((
            SELECT SUM(r.duration_ms)
            FROM study_records r
            WHERE r.user_id = u.id AND r.record_status = 'normal' AND r.kind IN ('focus', 'free')
          ), 0) AS total_focus_ms,
          COALESCE((
            SELECT COUNT(*)
            FROM study_records r
            WHERE r.user_id = u.id AND r.record_status = 'normal' AND r.kind IN ('focus', 'free')
          ), 0) AS total_records,
          COALESCE((
            SELECT COUNT(*)
            FROM study_checkins c
            WHERE c.user_id = u.id AND c.status = 'pending'
          ), 0) AS pending_checkins,
          COALESCE((
            SELECT COUNT(*)
            FROM study_checkins c
            WHERE c.user_id = u.id AND c.status = 'approved'
          ), 0) AS approved_checkins
        FROM users u
        ${whereSql}
        ORDER BY u.role ASC, u.id ASC
        LIMIT ? OFFSET ?
      `).all(...params, Number(limit), Number(offset));

      return rows.map(row => ({
        ...toPublicUser(row),
        totalFocusMinutes: Math.floor(Number(row.total_focus_ms) / 60000),
        totalRecords: Number(row.total_records),
        pendingCheckins: Number(row.pending_checkins),
        approvedCheckins: Number(row.approved_checkins)
      }));
    }
  };
}
