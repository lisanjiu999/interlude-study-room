export function toPublicUser(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    username: row.username,
    displayName: row.display_name,
    status: row.status,
    createdAt: Number(row.created_at)
  };
}

export function createUserRepo(db) {
  const stmtFindByUsername = db.prepare('SELECT * FROM users WHERE username = ? LIMIT 1');
  const stmtFindById = db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
  const stmtInsertUser = db.prepare(`
    INSERT INTO users (username, display_name, password_hash, status, created_at, updated_at)
    VALUES (?, ?, ?, 'active', ?, ?)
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

  return {
    findByUsername(username) {
      return stmtFindByUsername.get(String(username));
    },

    findById(id) {
      return stmtFindById.get(Number(id));
    },

    createUser({username, displayName, passwordHash}) {
      const now = Date.now();
      db.exec('BEGIN IMMEDIATE');
      try {
        const res = stmtInsertUser.run(username, displayName, passwordHash, now, now);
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
    }
  };
}
