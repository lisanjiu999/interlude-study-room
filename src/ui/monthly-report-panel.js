import {$} from '../core/dom.js';
import {
  computeMonthlyReport,
  drawMonthlyReportCanvas,
  monthKey,
  shiftMonthKey
} from '../core/monthly-report.js';

export function createMonthlyReportPanel({
  getState,
  getPref,
  getRoomGrowth,
  toast = () => {}
}) {
  let selectedMonth = monthKey();
  let lastReport = null;

  const monthLabelEl = $('monthly-report-label');
  const prevBtn = $('monthly-report-prev');
  const nextBtn = $('monthly-report-next');
  const canvas = $('monthly-report-canvas');
  const downloadBtn = $('monthly-report-download');
  const copyBtn = $('monthly-report-copy');

  function render() {
    if (!canvas) return null;
    const state = getState();
    const pref = getPref();
    const growth = getRoomGrowth();

    const report = computeMonthlyReport(state.history, {
      month: selectedMonth,
      almanac: pref.bayAlmanac,
      totalStudyDays: growth.actualDays
    });
    lastReport = report;

    if (monthLabelEl) monthLabelEl.textContent = report.monthLabel;
    if (nextBtn) nextBtn.disabled = selectedMonth >= monthKey();

    drawMonthlyReportCanvas(canvas, report);
    return report;
  }

  prevBtn?.addEventListener('click', () => {
    selectedMonth = shiftMonthKey(selectedMonth, -1);
    render();
  });

  nextBtn?.addEventListener('click', () => {
    const next = shiftMonthKey(selectedMonth, 1);
    if (next <= monthKey()) {
      selectedMonth = next;
      render();
    }
  });

  downloadBtn?.addEventListener('click', () => {
    const report = render();
    if (!report || !canvas) return;
    try {
      const link = document.createElement('a');
      link.download = `interlude-monthly-${report.month}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      toast(`已保存 ${report.monthLabel} 月报分享卡片（PNG）。`);
    } catch {
      toast('导出图片遇到浏览器限制，请稍后重试。');
    }
  });

  copyBtn?.addEventListener('click', async () => {
    const report = lastReport || render();
    if (!report) return;
    const hrs = Math.floor(report.totalMinutes / 60);
    const mins = report.totalMinutes % 60;
    const timeText = hrs > 0 ? `${hrs} 小时 ${mins} 分钟` : `${mins} 分钟`;
    const summary = [
      `✦ 间奏 · 鲸歌花房 ${report.monthLabel} 共读月报`,
      `相伴 ${report.studyDays} 天 · 累计专注 ${timeText} · 共 ${report.sessionCount} 段`,
      `最常相伴时段：${report.favoriteSlot} ｜ 海湾图鉴：${report.bayWondersCount}/${report.bayWondersTotal}`,
      `小深寄语：${report.xiaoshenClosing}`
    ].join('\n');
    try {
      await navigator.clipboard.writeText(summary);
      toast('已复制月报文字摘要，可直接粘贴分享。');
    } catch {
      toast('浏览器未开放剪贴板权限，你可以直接点「保存 PNG 卡片」。');
    }
  });

  return {render};
}
