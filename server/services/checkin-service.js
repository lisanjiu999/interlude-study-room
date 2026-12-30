import {AppError, Validators} from '../security.js';
import {dayBoundsFromDateKey} from './study-service.js';

export function createCheckinService({checkinRepo, studyRepo, logger}) {
  function assertSummaryAccess(summary, actor) {
    if (!summary) {
      throw new AppError(404, 'NOT_FOUND', '未找到对应的今日小结。');
    }
    if (summary.userId === actor.id) return;

    logger.warn('security.idor_summary_blocked', {
      actorId: actor.id,
      summaryId: summary.id,
      ownerId: summary.userId
    });
    throw new AppError(403, 'FORBIDDEN', '无权查看他人的今日小结。');
  }

  return {
    saveSummary(actor, payload = {}) {
      const clientRequestId = Validators.requestId(payload.clientRequestId);
      if (clientRequestId) {
        const existingByReq = checkinRepo.findByRequestId(actor.id, clientRequestId);
        if (existingByReq) {
          return {checkin: existingByReq, idempotent: true, updated: false};
        }
      }

      const checkinDate = Validators.dateKey(payload.checkinDate, '小结日期');
      const reflection = Validators.text(payload.reflection, '今日小结内容', {min: 1, max: 500, allowEmpty: false});

      const {startMs, endMs} = dayBoundsFromDateKey(checkinDate);
      const stats = studyRepo.computeDayStudyStats(actor.id, startMs, endMs);

      const existingForDate = checkinRepo.findByDate(actor.id, checkinDate);
      if (existingForDate) {
        const updated = checkinRepo.update(existingForDate.id, {
          clientRequestId,
          actualMinutes: stats.actualMinutes,
          recordCount: stats.recordCount,
          completedTasks: stats.completedTasks,
          reflection
        });
        return {checkin: updated, idempotent: false, updated: true};
      }

      try {
        const created = checkinRepo.create({
          userId: actor.id,
          clientRequestId,
          checkinDate,
          actualMinutes: stats.actualMinutes,
          recordCount: stats.recordCount,
          completedTasks: stats.completedTasks,
          reflection
        });
        return {checkin: created, idempotent: false, updated: false};
      } catch (err) {
        if (/UNIQUE constraint failed/i.test(String(err?.message))) {
          const winner = (clientRequestId && checkinRepo.findByRequestId(actor.id, clientRequestId))
            || checkinRepo.findByDate(actor.id, checkinDate);
          if (winner) return {checkin: winner, idempotent: true, updated: false};
        }
        throw err;
      }
    },

    getSummaryDetail(actor, idParam) {
      const id = Validators.positiveInt(idParam, '小结 ID');
      const summary = checkinRepo.findById(id);
      assertSummaryAccess(summary, actor);
      return summary;
    },

    listMySummaries(actor, queryParams = {}) {
      const keyword = Validators.text(queryParams.keyword ?? '', '搜索关键词', {min: 0, max: 80});
      const page = queryParams.page ? Validators.positiveInt(queryParams.page, '页码', {min: 1, max: 1000}) : 1;
      const pageSize = queryParams.pageSize ? Validators.positiveInt(queryParams.pageSize, '每页条数', {min: 1, max: 100}) : 30;

      return checkinRepo.query({
        userId: actor.id,
        keyword,
        page,
        pageSize
      });
    }
  };
}
