import {AppError, Validators} from '../security.js';
import {dayBoundsFromDateKey} from './study-service.js';

const ALLOWED_STATUS = ['pending', 'approved', 'returned', 'voided'];

export function createCheckinService({checkinRepo, studyRepo, userRepo, logger}) {
  function assertCheckinAccess(checkin, actor, {allowSupervisor = false, ipAddress = ''} = {}) {
    if (!checkin) {
      throw new AppError(404, 'NOT_FOUND', '未找到对应的学习打卡单。');
    }
    if (checkin.userId === actor.id) return;
    if (allowSupervisor && actor.role === 'supervisor') return;

    userRepo.appendAuditLog({
      userId: actor.id,
      action: 'security.idor_blocked',
      targetType: 'study_checkins',
      targetId: String(checkin.id),
      detail: `用户 ${actor.username}(#${actor.id}) 尝试越权访问用户 #${checkin.userId} 的打卡单 #${checkin.id}`,
      ipAddress
    });
    logger.warn('security.idor_checkin_blocked', {
      actorId: actor.id,
      checkinId: checkin.id,
      ownerId: checkin.userId
    });
    throw new AppError(403, 'FORBIDDEN', '禁止越权查看或操作他人的学习打卡单。');
  }

  return {
    submitCheckin(actor, payload = {}, {ipAddress = ''} = {}) {
      const clientRequestId = Validators.requestId(payload.clientRequestId);
      if (!clientRequestId) {
        throw new AppError(400, 'VALIDATION_ERROR', '缺少请求幂等标识 clientRequestId。');
      }

      // 1. Idempotency check: rapid double-click returns the exact existing record without duplicate insert
      const existingByReq = checkinRepo.findByRequestId(actor.id, clientRequestId);
      if (existingByReq) {
        return {checkin: existingByReq, idempotent: true};
      }

      const checkinDate = Validators.dateKey(payload.checkinDate, '打卡日期');
      const targetMinutes = Validators.positiveInt(payload.targetMinutes, '目标专注时长(分钟)', {min: 5, max: 720});
      const reflection = Validators.text(payload.reflection, '今日学习复盘总结', {min: 5, max: 500, allowEmpty: false});

      // 2. System-computed duration & completed tasks from real non-voided study_records (never manually faked!)
      const {startMs, endMs} = dayBoundsFromDateKey(checkinDate);
      const stats = studyRepo.computeDayStudyStats(actor.id, startMs, endMs);

      if (stats.recordCount <= 0) {
        throw new AppError(
          400,
          'BUSINESS_RULE_VIOLATION',
          `${checkinDate} 尚无有效学习手记记录，请先完成至少一段专注或自由计时后再提交打卡。`
        );
      }

      // 3. Check per-day uniqueness & state machine transitions
      const existingForDate = checkinRepo.findNonVoidedByDate(actor.id, checkinDate);
      if (existingForDate) {
        if (existingForDate.status === 'pending' || existingForDate.status === 'approved') {
          throw new AppError(
            409,
            'CONFLICT_STATE',
            `${checkinDate} 已有${existingForDate.status === 'approved' ? '已审核通过' : '待审核'}的打卡单，请勿重复提交。`
          );
        }
        if (existingForDate.status === 'returned') {
          const resubmitted = checkinRepo.resubmitReturned(existingForDate.id, {
            clientRequestId,
            targetMinutes,
            actualMinutes: stats.actualMinutes,
            recordCount: stats.recordCount,
            completedTasks: stats.completedTasks,
            reflection
          });
          userRepo.appendAuditLog({
            userId: actor.id,
            action: 'checkin.resubmit',
            targetType: 'study_checkins',
            targetId: String(existingForDate.id),
            detail: `修改后重新提交 ${checkinDate} 打卡单（实学 ${stats.actualMinutes} 分钟）`,
            ipAddress
          });
          return {checkin: resubmitted, idempotent: false};
        }
      }

      let created;
      try {
        created = checkinRepo.create({
          userId: actor.id,
          clientRequestId,
          checkinDate,
          targetMinutes,
          actualMinutes: stats.actualMinutes,
          recordCount: stats.recordCount,
          completedTasks: stats.completedTasks,
          reflection
        });
      } catch (err) {
        if (/UNIQUE constraint failed/i.test(String(err?.message))) {
          const winner = checkinRepo.findByRequestId(actor.id, clientRequestId);
          if (winner) return {checkin: winner, idempotent: true};
        }
        throw err;
      }

      userRepo.appendAuditLog({
        userId: actor.id,
        action: 'checkin.submit',
        targetType: 'study_checkins',
        targetId: String(created.id),
        detail: `提交 ${checkinDate} 学习打卡（目标 ${targetMinutes} 分钟 / 实学 ${stats.actualMinutes} 分钟）`,
        ipAddress
      });

      return {checkin: created, idempotent: false};
    },

    getCheckinDetail(actor, idParam, {ipAddress = ''} = {}) {
      const id = Validators.positiveInt(idParam, '打卡单 ID');
      const checkin = checkinRepo.findById(id);
      assertCheckinAccess(checkin, actor, {allowSupervisor: true, ipAddress});
      return checkin;
    },

    listMyCheckins(actor, queryParams = {}) {
      const status = queryParams.status ? Validators.enumValue(queryParams.status, ALLOWED_STATUS, '打卡状态') : '';
      const keyword = Validators.text(queryParams.keyword ?? '', '搜索关键词', {min: 0, max: 80});
      const page = queryParams.page ? Validators.positiveInt(queryParams.page, '页码', {min: 1, max: 1000}) : 1;
      const pageSize = queryParams.pageSize ? Validators.positiveInt(queryParams.pageSize, '每页条数', {min: 1, max: 100}) : 20;

      return checkinRepo.query({
        userId: actor.id,
        status,
        keyword,
        page,
        pageSize
      });
    },

    voidMyCheckin(actor, idParam, {ipAddress = ''} = {}) {
      const id = Validators.positiveInt(idParam, '打卡单 ID');
      const checkin = checkinRepo.findById(id);
      assertCheckinAccess(checkin, actor, {allowSupervisor: false, ipAddress});

      if (checkin.status === 'voided') {
        throw new AppError(409, 'CONFLICT_STATE', '该打卡单已作废，请勿重复操作。');
      }
      if (checkin.status === 'approved') {
        throw new AppError(409, 'CONFLICT_STATE', '督学已审核通过的打卡单不可作废。');
      }

      const updated = checkinRepo.voidCheckin(id);
      if (!updated) {
        throw new AppError(409, 'CONFLICT_STATE', '打卡单当前状态不允许作废。');
      }

      userRepo.appendAuditLog({
        userId: actor.id,
        action: 'checkin.void',
        targetType: 'study_checkins',
        targetId: String(id),
        detail: `学员作废 ${checkin.checkinDate} 打卡单 #${id}`,
        ipAddress
      });
      return updated;
    },

    listAllForSupervisor(actor, queryParams = {}) {
      const status = queryParams.status ? Validators.enumValue(queryParams.status, ALLOWED_STATUS, '打卡状态') : '';
      const keyword = Validators.text(queryParams.keyword ?? '', '搜索关键词', {min: 0, max: 80});
      const page = queryParams.page ? Validators.positiveInt(queryParams.page, '页码', {min: 1, max: 1000}) : 1;
      const pageSize = queryParams.pageSize ? Validators.positiveInt(queryParams.pageSize, '每页条数', {min: 1, max: 100}) : 20;
      const userId = queryParams.userId ? Validators.positiveInt(queryParams.userId, '学员 ID') : null;

      return checkinRepo.query({
        userId,
        status,
        keyword,
        page,
        pageSize
      });
    },

    reviewCheckin(actor, idParam, payload = {}, {ipAddress = ''} = {}) {
      const id = Validators.positiveInt(idParam, '打卡单 ID');
      const checkin = checkinRepo.findById(id);
      if (!checkin) {
        throw new AppError(404, 'NOT_FOUND', '未找到对应的学习打卡单。');
      }
      if (checkin.status !== 'pending') {
        throw new AppError(409, 'CONFLICT_STATE', `当前打卡单状态为「${checkin.status}」，仅待审核单据可执行审批。`);
      }

      const decision = Validators.enumValue(payload.decision, ['approved', 'returned'], '审批结论');
      const reviewComment = Validators.text(
        payload.reviewComment,
        '督学评语',
        {min: 2, max: 300, allowEmpty: false}
      );

      const updated = checkinRepo.review(id, {
        status: decision,
        reviewerId: actor.id,
        reviewComment
      });
      if (!updated) {
        throw new AppError(409, 'CONFLICT_STATE', '该打卡单已被处理，请刷新后查看最新状态。');
      }

      userRepo.appendAuditLog({
        userId: actor.id,
        action: `supervisor.review_${decision}`,
        targetType: 'study_checkins',
        targetId: String(id),
        detail: `督学审批打卡单 #${id}（结论：${decision}）：${reviewComment}`,
        ipAddress
      });

      return updated;
    }
  };
}
