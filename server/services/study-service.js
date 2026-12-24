import {AppError, Validators} from '../security.js';

const ALLOWED_KINDS = ['focus', 'break', 'free'];
const ALLOWED_STATUS = ['normal', 'voided'];
const MAX_DURATION_MS = 24 * 60 * 60 * 1000;

function normalizeTasksPayload(tasks) {
  if (tasks === undefined || tasks === null) return [];
  if (!Array.isArray(tasks)) {
    throw new AppError(400, 'VALIDATION_ERROR', '学习清单格式不合法，应为数组。');
  }
  if (tasks.length > 50) {
    throw new AppError(400, 'VALIDATION_ERROR', '单轮学习清单最多包含 50 项任务。');
  }
  return tasks.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new AppError(400, 'VALIDATION_ERROR', `第 ${idx + 1} 项任务格式无效。`);
    }
    const text = Validators.text(item.text, `第 ${idx + 1} 项任务名称`, {min: 1, max: 120, allowEmpty: false});
    const id = item.id ? Validators.text(String(item.id), '任务 ID', {min: 1, max: 120, allowEmpty: false}) : `task-${idx + 1}`;
    return {
      id,
      text,
      done: Boolean(item.done)
    };
  });
}

export function dayBoundsFromDateKey(dateKey, tzOffsetMinutes = -480) {
  const [y, m, d] = dateKey.split('-').map(Number);
  // tzOffsetMinutes mirrors JS Date.getTimezoneOffset() (-480 for UTC+8 Beijing time)
  const utcMidnight = Date.UTC(y, m - 1, d, 0, 0, 0, 0);
  const startMs = utcMidnight + tzOffsetMinutes * 60000;
  return {
    startMs,
    endMs: startMs + 86400000
  };
}

export function createStudyService({studyRepo, checkinRepo, userRepo, logger}) {
  function assertRecordOwnership(record, actor, {allowSupervisorRead = false, ipAddress = ''} = {}) {
    if (!record) {
      throw new AppError(404, 'NOT_FOUND', '未找到对应的学习手记记录。');
    }
    if (record.userId === actor.id) return;
    if (allowSupervisorRead && actor.role === 'supervisor') return;

    userRepo.appendAuditLog({
      userId: actor.id,
      action: 'security.idor_blocked',
      targetType: 'study_records',
      targetId: String(record.id),
      detail: `用户 ${actor.username}(#${actor.id}) 尝试越权访问/操作用户 #${record.userId} 的手记 #${record.id}`,
      ipAddress
    });
    logger.warn('security.idor_blocked', {
      actorId: actor.id,
      targetRecordId: record.id,
      ownerId: record.userId
    });
    throw new AppError(403, 'FORBIDDEN', '禁止越权访问或操作他人的学习手记。');
  }

  return {
    getBootstrapData(actor) {
      const state = studyRepo.getUserStudyState(actor.id);
      const history = studyRepo.listAllActiveForBootstrap(actor.id, 500);
      const recentCheckins = checkinRepo.query({userId: actor.id, page: 1, pageSize: 20}).items;
      return {
        state,
        history,
        recentCheckins
      };
    },

    syncWorkspaceState(actor, payload = {}) {
      const seat = payload.seat === 'computer' ? 'computer' : 'sofa';
      const draftTasks = normalizeTasksPayload(payload.draftTasks ?? []);

      let activeSession = null;
      if (payload.activeSession && typeof payload.activeSession === 'object') {
        const s = payload.activeSession;
        const id = Validators.text(String(s.id || ''), '计时会话 ID', {min: 1, max: 120, allowEmpty: false});
        const kind = Validators.enumValue(s.kind, ALLOWED_KINDS, '计时类型');
        const note = Validators.text(s.note ?? '', '计时备注', {min: 0, max: 120});
        const started = Validators.positiveInt(s.started, '开始时间戳', {min: 1, max: 8640000000000000});
        const since = s.since === null || s.since === undefined
          ? null
          : Validators.positiveInt(s.since, '恢复时间戳', {min: 1, max: 8640000000000000});
        const banked = Validators.positiveInt(s.banked ?? 0, '累计毫秒', {min: 0, max: MAX_DURATION_MS});
        const limit = Validators.positiveInt(s.limit ?? 0, '计时上限', {min: 0, max: MAX_DURATION_MS});
        const pauses = Validators.positiveInt(s.pauses ?? 0, '暂停次数', {min: 0, max: 10000});
        const tasks = normalizeTasksPayload(s.tasks ?? []);
        activeSession = {
          id,
          kind,
          note,
          started,
          since,
          banked,
          limit,
          pauses,
          ...(tasks.length ? {tasks} : {}),
          ...(s.companionCues && typeof s.companionCues === 'object'
            ? {companionCues: {count: Math.max(0, Math.min(100, Number(s.companionCues.count) || 0))}}
            : {})
        };
      }

      const preferences = payload.preferences && typeof payload.preferences === 'object' && !Array.isArray(payload.preferences)
        ? payload.preferences
        : {};
      const decorSlots = payload.decorSlots && typeof payload.decorSlots === 'object' && !Array.isArray(payload.decorSlots)
        ? payload.decorSlots
        : {};

      return studyRepo.saveUserStudyState(actor.id, {
        activeSession,
        draftTasks,
        preferences,
        decorSlots,
        seat
      });
    },

    createRecord(actor, payload = {}, {ipAddress = ''} = {}) {
      const clientRequestId = Validators.requestId(payload.clientRequestId);
      if (clientRequestId) {
        const existingByReq = studyRepo.findRecordByRequestId(actor.id, clientRequestId);
        if (existingByReq) {
          return {record: existingByReq, idempotent: true};
        }
      }

      const recordUid = Validators.text(
        payload.uid || payload.id || crypto.randomUUID(),
        '手记标识',
        {min: 3, max: 120, allowEmpty: false}
      );
      const existingByUid = studyRepo.findRecordByUid(actor.id, recordUid);
      if (existingByUid) {
        return {record: existingByUid, idempotent: true};
      }

      const kind = Validators.enumValue(payload.kind, ALLOWED_KINDS, '学习模式');
      const note = Validators.text(payload.note ?? '', '学习主题备注', {min: 0, max: 200});
      const startedAt = Validators.positiveInt(payload.started, '开始时间', {min: 1000000000000, max: 8640000000000000});
      const endedAt = Validators.positiveInt(payload.ended, '结束时间', {min: startedAt, max: 8640000000000000});
      const durationMs = Validators.positiveInt(payload.ms, '有效时长(毫秒)', {min: 0, max: Math.min(MAX_DURATION_MS, endedAt - startedAt + 1000)});
      const pauseCount = Validators.positiveInt(payload.pauses ?? 0, '暂停次数', {min: 0, max: 10000});
      const isCompleted = Boolean(payload.completed);
      const tasks = normalizeTasksPayload(payload.tasks ?? []);

      let record;
      try {
        record = studyRepo.createRecordWithTasks({
          userId: actor.id,
          recordUid,
          clientRequestId,
          kind,
          note,
          startedAt,
          endedAt,
          durationMs,
          pauseCount,
          isCompleted,
          tasks
        });
      } catch (err) {
        // Handle concurrent race on UNIQUE(user_id, client_request_id) or UNIQUE(user_id, record_uid)
        if (/UNIQUE constraint failed/i.test(String(err?.message))) {
          const winner = (clientRequestId && studyRepo.findRecordByRequestId(actor.id, clientRequestId))
            || studyRepo.findRecordByUid(actor.id, recordUid);
          if (winner) return {record: winner, idempotent: true};
        }
        throw err;
      }

      userRepo.appendAuditLog({
        userId: actor.id,
        action: 'study_record.create',
        targetType: 'study_records',
        targetId: String(record.id),
        detail: `归档${kind}记录（${Math.round(durationMs / 60000)}分钟）：${note || '无标题'}`,
        ipAddress
      });

      return {record, idempotent: false};
    },

    batchImportRecords(actor, recordsPayload = [], {ipAddress = ''} = {}) {
      if (!Array.isArray(recordsPayload)) {
        throw new AppError(400, 'VALIDATION_ERROR', '导入数据必须是记录数组。');
      }
      if (recordsPayload.length > 500) {
        throw new AppError(400, 'VALIDATION_ERROR', '单次云端同步最多导入 500 条记录。');
      }
      let added = 0;
      let duplicates = 0;
      let invalid = 0;

      for (const item of recordsPayload) {
        try {
          const res = this.createRecord(actor, {
            uid: item?.uid || item?.id,
            kind: item?.kind,
            note: typeof item?.note === 'string' ? item.note.slice(0, 200) : '',
            started: item?.started,
            ended: item?.ended,
            ms: item?.ms,
            pauses: item?.pauses ?? 0,
            completed: Boolean(item?.completed),
            tasks: Array.isArray(item?.tasks) ? item.tasks.slice(0, 50) : []
          }, {ipAddress});
          if (res.idempotent) duplicates++;
          else added++;
        } catch {
          invalid++;
        }
      }

      return {added, duplicates, invalid};
    },

    getRecordDetail(actor, recordIdParam, {ipAddress = ''} = {}) {
      const id = Validators.positiveInt(recordIdParam, '手记 ID');
      const record = studyRepo.findRecordById(id);
      assertRecordOwnership(record, actor, {allowSupervisorRead: true, ipAddress});
      return record;
    },

    updateRecordTasks(actor, recordIdParam, tasksPayload, {ipAddress = ''} = {}) {
      const id = Validators.positiveInt(recordIdParam, '手记 ID');
      const record = studyRepo.findRecordById(id);
      assertRecordOwnership(record, actor, {allowSupervisorRead: false, ipAddress});

      if (record.status !== 'normal') {
        throw new AppError(409, 'CONFLICT_STATE', '该学习手记已作废，禁止再次修改任务状态。');
      }

      const tasks = normalizeTasksPayload(tasksPayload);
      const updated = studyRepo.replaceRecordTasks(id, tasks);
      userRepo.appendAuditLog({
        userId: actor.id,
        action: 'study_record.update_tasks',
        targetType: 'study_records',
        targetId: String(id),
        detail: `更新手记 #${id} 任务清单（共 ${tasks.length} 项）`,
        ipAddress
      });
      return updated;
    },

    voidRecord(actor, recordIdParam, payload = {}, {ipAddress = ''} = {}) {
      const id = Validators.positiveInt(recordIdParam, '手记 ID');
      const record = studyRepo.findRecordById(id);
      assertRecordOwnership(record, actor, {allowSupervisorRead: false, ipAddress});

      if (record.status === 'voided') {
        throw new AppError(409, 'CONFLICT_STATE', '该学习手记已处于作废状态，请勿重复作废。');
      }

      const reason = Validators.text(payload.reason ?? '用户主动申请作废', '作废原因', {min: 2, max: 120, allowEmpty: false});
      const updated = studyRepo.voidRecord(id, reason);
      if (!updated) {
        throw new AppError(409, 'CONFLICT_STATE', '手记状态已变更，无法执行作废。');
      }

      userRepo.appendAuditLog({
        userId: actor.id,
        action: 'study_record.void',
        targetType: 'study_records',
        targetId: String(id),
        detail: `作废手记 #${id}：${reason}`,
        ipAddress
      });
      return updated;
    },

    listRecords(actor, queryParams = {}, {supervisorScope = false} = {}) {
      const keyword = Validators.text(queryParams.keyword ?? '', '搜索关键词', {min: 0, max: 80});
      const kind = queryParams.kind ? Validators.enumValue(queryParams.kind, ALLOWED_KINDS, '学习模式') : '';
      const status = queryParams.status ? Validators.enumValue(queryParams.status, ALLOWED_STATUS, '记录状态') : '';
      const page = queryParams.page ? Validators.positiveInt(queryParams.page, '页码', {min: 1, max: 10000}) : 1;
      const pageSize = queryParams.pageSize ? Validators.positiveInt(queryParams.pageSize, '每页条数', {min: 1, max: 100}) : 20;

      let startMs = null;
      let endMs = null;
      if (queryParams.date) {
        const dateKey = Validators.dateKey(queryParams.date, '筛选日期');
        const bounds = dayBoundsFromDateKey(dateKey);
        startMs = bounds.startMs;
        endMs = bounds.endMs;
      }

      let targetUserId = actor.id;
      if (supervisorScope && actor.role === 'supervisor') {
        targetUserId = queryParams.userId ? Validators.positiveInt(queryParams.userId, '学员 ID') : null;
      }

      return studyRepo.queryRecords({
        userId: targetUserId,
        keyword,
        kind,
        status,
        startMs,
        endMs,
        page,
        pageSize
      });
    },

    getDayStats(actor, dateKeyParam) {
      const dateKey = Validators.dateKey(dateKeyParam, '统计日期');
      const {startMs, endMs} = dayBoundsFromDateKey(dateKey);
      return {
        date: dateKey,
        ...studyRepo.computeDayStudyStats(actor.id, startMs, endMs)
      };
    }
  };
}
