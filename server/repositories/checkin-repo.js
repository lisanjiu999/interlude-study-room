import {escapeSqlLike} from '../security.js';

function mapSummaryDto(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    checkinDate: row.checkin_date,
    actualMinutes: Number(row.actual_minutes),
    recordCount: Number(row.record_count),
    completedTasks: Number(row.completed_tasks),
    reflection: row.reflection,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at)
  };
}

export function createCheckinRepo(db) {
  const stmtFindById = db.prepare('SELECT * FROM study_checkins WHERE id = ? LIMIT 1');
  const stmtFindByReqId = db.prepare('SELECT * FROM study_checkins WHERE user_id = ? AND client_request_id = ? LIMIT 1');
  const stmtFindByDate = db.prepare('SELECT * FROM study_checkins WHERE user_id = ? AND checkin_date = ? LIMIT 1');
  const stmtInsert = db.prepare(`
    INSERT INTO study_checkins (
      user_id, client_request_id, checkin_date,
      actual_minutes, record_count, completed_tasks, reflection,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtUpdate = db.prepare(`
    UPDATE study_checkins
    SET
      client_request_id = ?,
      actual_minutes = ?,
      record_count = ?,
      completed_tasks = ?,
      reflection = ?,
      updated_at = ?
    WHERE id = ?
  `);

  return {
    findById(id) {
      return mapSummaryDto(stmtFindById.get(Number(id)));
    },

    findByRequestId(userId, clientRequestId) {
      if (!clientRequestId) return null;
      return mapSummaryDto(stmtFindByReqId.get(Number(userId), String(clientRequestId)));
    },

    findByDate(userId, checkinDate) {
      return mapSummaryDto(stmtFindByDate.get(Number(userId), String(checkinDate)));
    },

    create({
      userId,
      clientRequestId = null,
      checkinDate,
      actualMinutes,
      recordCount,
      completedTasks,
      reflection
    }) {
      const now = Date.now();
      const res = stmtInsert.run(
        Number(userId),
        clientRequestId ? String(clientRequestId) : null,
        String(checkinDate),
        Number(actualMinutes),
        Number(recordCount),
        Number(completedTasks),
        String(reflection),
        now,
        now
      );
      return this.findById(Number(res.lastInsertRowid));
    },

    update(id, {
      clientRequestId = null,
      actualMinutes,
      recordCount,
      completedTasks,
      reflection
    }) {
      const now = Date.now();
      stmtUpdate.run(
        clientRequestId ? String(clientRequestId) : null,
        Number(actualMinutes),
        Number(recordCount),
        Number(completedTasks),
        String(reflection),
        now,
        Number(id)
      );
      return this.findById(Number(id));
    },

    query({userId, keyword = '', page = 1, pageSize = 30} = {}) {
      const conditions = ['user_id = ?'];
      const params = [Number(userId)];

      if (keyword) {
        const pattern = `%${escapeSqlLike(keyword)}%`;
        conditions.push(`(reflection LIKE ? ESCAPE '\\' OR checkin_date LIKE ? ESCAPE '\\')`);
        params.push(pattern, pattern);
      }

      const whereSql = `WHERE ${conditions.join(' AND ')}`;
      const countRow = db.prepare(`SELECT COUNT(*) AS total FROM study_checkins ${whereSql}`).get(...params);

      const offset = (Number(page) - 1) * Number(pageSize);
      const rows = db.prepare(`
        SELECT * FROM study_checkins
        ${whereSql}
        ORDER BY checkin_date DESC, updated_at DESC, id DESC
        LIMIT ? OFFSET ?
      `).all(...params, Number(pageSize), offset);

      return {
        total: Number(countRow?.total ?? 0),
        page: Number(page),
        pageSize: Number(pageSize),
        items: rows.map(mapSummaryDto)
      };
    }
  };
}
