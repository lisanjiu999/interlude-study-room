import {escapeSqlLike, maskPhone} from '../security.js';

function mapRecordDto(row, tasks = []) {
  if (!row) return null;
  const dto = {
    id: Number(row.id),
    uid: row.record_uid,
    userId: Number(row.user_id),
    kind: row.kind,
    note: row.note,
    started: Number(row.started_at),
    ended: Number(row.ended_at),
    ms: Number(row.duration_ms),
    pauses: Number(row.pause_count),
    completed: Boolean(row.is_completed),
    status: row.record_status,
    voidReason: row.void_reason || '',
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    tasks: tasks.map(t => ({
      id: t.task_uid,
      text: t.task_text,
      done: Boolean(t.is_done)
    }))
  };
  if (row.username) {
    dto.owner = {
      username: row.username,
      displayName: row.display_name,
      phoneMasked: maskPhone(row.phone)
    };
  }
  return dto;
}

export function createStudyRepo(db) {
  const stmtGetState = db.prepare('SELECT * FROM user_study_states WHERE user_id = ? LIMIT 1');
  const stmtUpsertState = db.prepare(`
    INSERT INTO user_study_states (
      user_id, active_session_json, draft_tasks_json, preferences_json, decor_slots_json, seat, revision, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      active_session_json = excluded.active_session_json,
      draft_tasks_json = excluded.draft_tasks_json,
      preferences_json = excluded.preferences_json,
      decor_slots_json = excluded.decor_slots_json,
      seat = excluded.seat,
      revision = user_study_states.revision + 1,
      updated_at = excluded.updated_at
  `);

  const stmtFindById = db.prepare(`
    SELECT r.*, u.username, u.display_name, u.phone
    FROM study_records r
    JOIN users u ON u.id = r.user_id
    WHERE r.id = ?
    LIMIT 1
  `);
  const stmtFindByUid = db.prepare(`
    SELECT r.*, u.username, u.display_name, u.phone
    FROM study_records r
    JOIN users u ON u.id = r.user_id
    WHERE r.user_id = ? AND r.record_uid = ?
    LIMIT 1
  `);
  const stmtFindByRequestId = db.prepare(`
    SELECT r.*, u.username, u.display_name, u.phone
    FROM study_records r
    JOIN users u ON u.id = r.user_id
    WHERE r.user_id = ? AND r.client_request_id = ?
    LIMIT 1
  `);
  const stmtInsertRecord = db.prepare(`
    INSERT INTO study_records (
      record_uid, user_id, client_request_id, kind, note,
      started_at, ended_at, duration_ms, pause_count, is_completed,
      record_status, void_reason, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'normal', '', ?, ?)
  `);
  const stmtInsertTask = db.prepare(`
    INSERT INTO study_record_tasks (record_id, task_uid, task_text, is_done, sort_order)
    VALUES (?, ?, ?, ?, ?)
  `);
  const stmtDeleteTasks = db.prepare('DELETE FROM study_record_tasks WHERE record_id = ?');
  const stmtTasksForRecord = db.prepare(`
    SELECT * FROM study_record_tasks
    WHERE record_id = ?
    ORDER BY sort_order ASC, id ASC
  `);
  const stmtTouchRecord = db.prepare('UPDATE study_records SET updated_at = ? WHERE id = ?');
  const stmtVoidRecord = db.prepare(`
    UPDATE study_records
    SET record_status = 'voided', void_reason = ?, updated_at = ?
    WHERE id = ? AND record_status = 'normal'
  `);

  function hydrateRecords(rows) {
    if (!rows.length) return [];
    const ids = rows.map(r => Number(r.id));
    const placeholders = ids.map(() => '?').join(',');
    const taskRows = db.prepare(`
      SELECT * FROM study_record_tasks
      WHERE record_id IN (${placeholders})
      ORDER BY sort_order ASC, id ASC
    `).all(...ids);

    const grouped = new Map();
    for (const t of taskRows) {
      const key = Number(t.record_id);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(t);
    }
    return rows.map(row => mapRecordDto(row, grouped.get(Number(row.id)) || []));
  }

  return {
    getUserStudyState(userId) {
      const row = stmtGetState.get(Number(userId));
      if (!row) {
        return {
          activeSession: null,
          draftTasks: [],
          preferences: {},
          decorSlots: {},
          seat: 'sofa',
          revision: 0
        };
      }
      const safeParse = (raw, fallback) => {
        if (!raw) return fallback;
        try { return JSON.parse(raw); } catch { return fallback; }
      };
      return {
        activeSession: safeParse(row.active_session_json, null),
        draftTasks: safeParse(row.draft_tasks_json, []),
        preferences: safeParse(row.preferences_json, {}),
        decorSlots: safeParse(row.decor_slots_json, {}),
        seat: row.seat || 'sofa',
        revision: Number(row.revision || 1),
        updatedAt: Number(row.updated_at || 0)
      };
    },

    saveUserStudyState(userId, {activeSession = null, draftTasks = [], preferences = {}, decorSlots = {}, seat = 'sofa'}) {
      const now = Date.now();
      stmtUpsertState.run(
        Number(userId),
        activeSession ? JSON.stringify(activeSession) : null,
        JSON.stringify(draftTasks || []),
        JSON.stringify(preferences || {}),
        JSON.stringify(decorSlots || {}),
        seat === 'computer' ? 'computer' : 'sofa',
        now
      );
      return this.getUserStudyState(userId);
    },

    findRecordById(id) {
      const row = stmtFindById.get(Number(id));
      if (!row) return null;
      return mapRecordDto(row, stmtTasksForRecord.all(Number(row.id)));
    },

    findRecordByUid(userId, recordUid) {
      const row = stmtFindByUid.get(Number(userId), String(recordUid));
      if (!row) return null;
      return mapRecordDto(row, stmtTasksForRecord.all(Number(row.id)));
    },

    findRecordByRequestId(userId, clientRequestId) {
      if (!clientRequestId) return null;
      const row = stmtFindByRequestId.get(Number(userId), String(clientRequestId));
      if (!row) return null;
      return mapRecordDto(row, stmtTasksForRecord.all(Number(row.id)));
    },

    createRecordWithTasks({
      userId,
      recordUid,
      clientRequestId = null,
      kind,
      note = '',
      startedAt,
      endedAt,
      durationMs,
      pauseCount = 0,
      isCompleted = false,
      tasks = []
    }) {
      const now = Date.now();
      db.exec('BEGIN IMMEDIATE');
      try {
        const res = stmtInsertRecord.run(
          String(recordUid),
          Number(userId),
          clientRequestId ? String(clientRequestId) : null,
          String(kind),
          String(note),
          Number(startedAt),
          Number(endedAt),
          Number(durationMs),
          Number(pauseCount),
          isCompleted ? 1 : 0,
          now,
          now
        );
        const recordId = Number(res.lastInsertRowid);
        for (let i = 0; i < tasks.length; i++) {
          const t = tasks[i];
          stmtInsertTask.run(
            recordId,
            String(t.id || `${recordUid}-task-${i}`),
            String(t.text),
            t.done ? 1 : 0,
            i
          );
        }
        db.exec('COMMIT');
        return this.findRecordById(recordId);
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },

    replaceRecordTasks(recordId, tasks) {
      const now = Date.now();
      db.exec('BEGIN IMMEDIATE');
      try {
        stmtDeleteTasks.run(Number(recordId));
        for (let i = 0; i < tasks.length; i++) {
          const t = tasks[i];
          stmtInsertTask.run(
            Number(recordId),
            String(t.id || `task-${i}`),
            String(t.text),
            t.done ? 1 : 0,
            i
          );
        }
        stmtTouchRecord.run(now, Number(recordId));
        db.exec('COMMIT');
        return this.findRecordById(recordId);
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },

    voidRecord(recordId, reason) {
      const now = Date.now();
      const res = stmtVoidRecord.run(String(reason || ''), now, Number(recordId));
      return Number(res.changes) > 0 ? this.findRecordById(recordId) : null;
    },

    queryRecords({
      userId = null,
      keyword = '',
      kind = '',
      status = '',
      startMs = null,
      endMs = null,
      page = 1,
      pageSize = 30
    } = {}) {
      const conditions = [];
      const params = [];

      if (userId !== null && userId !== undefined) {
        conditions.push('r.user_id = ?');
        params.push(Number(userId));
      }
      if (kind) {
        conditions.push('r.kind = ?');
        params.push(String(kind));
      }
      if (status) {
        conditions.push('r.record_status = ?');
        params.push(String(status));
      }
      if (startMs !== null) {
        conditions.push('r.ended_at >= ?');
        params.push(Number(startMs));
      }
      if (endMs !== null) {
        conditions.push('r.ended_at < ?');
        params.push(Number(endMs));
      }
      if (keyword) {
        const pattern = `%${escapeSqlLike(keyword)}%`;
        conditions.push(`(
          r.note LIKE ? ESCAPE '\\'
          OR u.display_name LIKE ? ESCAPE '\\'
          OR EXISTS (
            SELECT 1 FROM study_record_tasks st
            WHERE st.record_id = r.id AND st.task_text LIKE ? ESCAPE '\\'
          )
        )`);
        params.push(pattern, pattern, pattern);
      }

      const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const countRow = db.prepare(`
        SELECT COUNT(*) AS total
        FROM study_records r
        JOIN users u ON u.id = r.user_id
        ${whereSql}
      `).get(...params);

      const offset = (Number(page) - 1) * Number(pageSize);
      const rows = db.prepare(`
        SELECT r.*, u.username, u.display_name, u.phone
        FROM study_records r
        JOIN users u ON u.id = r.user_id
        ${whereSql}
        ORDER BY r.ended_at DESC, r.id DESC
        LIMIT ? OFFSET ?
      `).all(...params, Number(pageSize), offset);

      return {
        total: Number(countRow?.total ?? 0),
        page: Number(page),
        pageSize: Number(pageSize),
        items: hydrateRecords(rows)
      };
    },

    listAllActiveForBootstrap(userId, limit = 1000) {
      const rows = db.prepare(`
        SELECT r.*, u.username, u.display_name, u.phone
        FROM study_records r
        JOIN users u ON u.id = r.user_id
        WHERE r.user_id = ? AND r.record_status = 'normal'
        ORDER BY r.ended_at DESC, r.id DESC
        LIMIT ?
      `).all(Number(userId), Number(limit));
      return hydrateRecords(rows);
    },

    computeDayStudyStats(userId, dayStartMs, dayEndMs) {
      const summary = db.prepare(`
        SELECT
          COUNT(*) AS record_count,
          COALESCE(SUM(r.duration_ms), 0) AS total_ms
        FROM study_records r
        WHERE r.user_id = ?
          AND r.record_status = 'normal'
          AND r.kind IN ('focus', 'free')
          AND r.ended_at >= ?
          AND r.ended_at < ?
      `).get(Number(userId), Number(dayStartMs), Number(dayEndMs));

      const taskRow = db.prepare(`
        SELECT COUNT(*) AS done_tasks
        FROM study_record_tasks t
        JOIN study_records r ON r.id = t.record_id
        WHERE r.user_id = ?
          AND r.record_status = 'normal'
          AND r.kind IN ('focus', 'free')
          AND r.ended_at >= ?
          AND r.ended_at < ?
          AND t.is_done = 1
      `).get(Number(userId), Number(dayStartMs), Number(dayEndMs));

      const totalMs = Number(summary?.total_ms ?? 0);
      const recordCount = Number(summary?.record_count ?? 0);
      return {
        recordCount,
        totalMs,
        // Any valid study session >= 15s counts as at least 1 minute when records exist, or floor(ms/60000)
        actualMinutes: recordCount > 0 ? Math.max(1, Math.round(totalMs / 60000)) : 0,
        completedTasks: Number(taskRow?.done_tasks ?? 0)
      };
    }
  };
}
