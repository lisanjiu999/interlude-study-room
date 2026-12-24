import {escapeSqlLike, maskPhone} from '../security.js';

function mapCheckinDto(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    checkinDate: row.checkin_date,
    targetMinutes: Number(row.target_minutes),
    actualMinutes: Number(row.actual_minutes),
    recordCount: Number(row.record_count),
    completedTasks: Number(row.completed_tasks),
    qualified: Number(row.actual_minutes) >= Number(row.target_minutes),
    reflection: row.reflection,
    status: row.status,
    reviewComment: row.review_comment || '',
    reviewedAt: row.reviewed_at ? Number(row.reviewed_at) : null,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    learner: {
      id: Number(row.user_id),
      username: row.learner_username,
      displayName: row.learner_display_name,
      phoneMasked: maskPhone(row.learner_phone)
    },
    reviewer: row.reviewer_id
      ? {
          id: Number(row.reviewer_id),
          displayName: row.reviewer_display_name || '督学老师'
        }
      : null
  };
}

const BASE_SELECT = `
  SELECT
    c.*,
    u.username AS learner_username,
    u.display_name AS learner_display_name,
    u.phone AS learner_phone,
    rv.display_name AS reviewer_display_name
  FROM study_checkins c
  JOIN users u ON u.id = c.user_id
  LEFT JOIN users rv ON rv.id = c.reviewer_id
`;

export function createCheckinRepo(db) {
  const stmtFindById = db.prepare(`${BASE_SELECT} WHERE c.id = ? LIMIT 1`);
  const stmtFindByReqId = db.prepare(`${BASE_SELECT} WHERE c.user_id = ? AND c.client_request_id = ? LIMIT 1`);
  const stmtFindByDate = db.prepare(`
    ${BASE_SELECT}
    WHERE c.user_id = ? AND c.checkin_date = ? AND c.status != 'voided'
    ORDER BY c.id DESC
    LIMIT 1
  `);
  const stmtInsert = db.prepare(`
    INSERT INTO study_checkins (
      user_id, client_request_id, checkin_date, target_minutes,
      actual_minutes, record_count, completed_tasks, reflection,
      status, reviewer_id, review_comment, reviewed_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, '', NULL, ?, ?)
  `);
  const stmtResubmit = db.prepare(`
    UPDATE study_checkins
    SET
      client_request_id = ?,
      target_minutes = ?,
      actual_minutes = ?,
      record_count = ?,
      completed_tasks = ?,
      reflection = ?,
      status = 'pending',
      updated_at = ?
    WHERE id = ? AND status = 'returned'
  `);
  const stmtReview = db.prepare(`
    UPDATE study_checkins
    SET
      status = ?,
      reviewer_id = ?,
      review_comment = ?,
      reviewed_at = ?,
      updated_at = ?
    WHERE id = ? AND status = 'pending'
  `);
  const stmtVoid = db.prepare(`
    UPDATE study_checkins
    SET
      status = 'voided',
      updated_at = ?
    WHERE id = ? AND status IN ('pending', 'returned')
  `);

  return {
    findById(id) {
      return mapCheckinDto(stmtFindById.get(Number(id)));
    },

    findByRequestId(userId, clientRequestId) {
      if (!clientRequestId) return null;
      return mapCheckinDto(stmtFindByReqId.get(Number(userId), String(clientRequestId)));
    },

    findNonVoidedByDate(userId, checkinDate) {
      return mapCheckinDto(stmtFindByDate.get(Number(userId), String(checkinDate)));
    },

    create({
      userId,
      clientRequestId,
      checkinDate,
      targetMinutes,
      actualMinutes,
      recordCount,
      completedTasks,
      reflection
    }) {
      const now = Date.now();
      const res = stmtInsert.run(
        Number(userId),
        String(clientRequestId),
        String(checkinDate),
        Number(targetMinutes),
        Number(actualMinutes),
        Number(recordCount),
        Number(completedTasks),
        String(reflection),
        now,
        now
      );
      return this.findById(Number(res.lastInsertRowid));
    },

    resubmitReturned(id, {
      clientRequestId,
      targetMinutes,
      actualMinutes,
      recordCount,
      completedTasks,
      reflection
    }) {
      const now = Date.now();
      const res = stmtResubmit.run(
        String(clientRequestId),
        Number(targetMinutes),
        Number(actualMinutes),
        Number(recordCount),
        Number(completedTasks),
        String(reflection),
        now,
        Number(id)
      );
      return Number(res.changes) > 0 ? this.findById(id) : null;
    },

    review(id, {status, reviewerId, reviewComment}) {
      const now = Date.now();
      const res = stmtReview.run(
        String(status),
        Number(reviewerId),
        String(reviewComment),
        now,
        now,
        Number(id)
      );
      return Number(res.changes) > 0 ? this.findById(id) : null;
    },

    voidCheckin(id) {
      const now = Date.now();
      const res = stmtVoid.run(now, Number(id));
      return Number(res.changes) > 0 ? this.findById(id) : null;
    },

    query({userId = null, status = '', keyword = '', page = 1, pageSize = 20} = {}) {
      const conditions = [];
      const params = [];

      if (userId !== null && userId !== undefined) {
        conditions.push('c.user_id = ?');
        params.push(Number(userId));
      }
      if (status) {
        conditions.push('c.status = ?');
        params.push(String(status));
      }
      if (keyword) {
        const pattern = `%${escapeSqlLike(keyword)}%`;
        conditions.push(`(
          c.reflection LIKE ? ESCAPE '\\'
          OR c.review_comment LIKE ? ESCAPE '\\'
          OR c.checkin_date LIKE ? ESCAPE '\\'
          OR u.display_name LIKE ? ESCAPE '\\'
          OR u.username LIKE ? ESCAPE '\\'
        )`);
        params.push(pattern, pattern, pattern, pattern, pattern);
      }

      const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const countRow = db.prepare(`
        SELECT COUNT(*) AS total
        FROM study_checkins c
        JOIN users u ON u.id = c.user_id
        ${whereSql}
      `).get(...params);

      const offset = (Number(page) - 1) * Number(pageSize);
      const rows = db.prepare(`
        ${BASE_SELECT}
        ${whereSql}
        ORDER BY
          CASE c.status WHEN 'pending' THEN 0 ELSE 1 END ASC,
          c.created_at DESC,
          c.id DESC
        LIMIT ? OFFSET ?
      `).all(...params, Number(pageSize), offset);

      return {
        total: Number(countRow?.total ?? 0),
        page: Number(page),
        pageSize: Number(pageSize),
        items: rows.map(mapCheckinDto)
      };
    }
  };
}
