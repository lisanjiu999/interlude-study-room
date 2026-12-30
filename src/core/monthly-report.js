import {dayKey} from '../journal-review.js';
import {isEffectiveStudyRecord} from './lighthouse-book.js';
import {summarizeBayAlmanac} from './bay-almanac.js';
import {getSeasonalChapterDef} from './seasonal-chapters.js';

export function monthKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftMonthKey(key, delta = 0) {
  const [yStr, mStr] = String(key || monthKey()).split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = (Number(mStr) || 1) - 1 + delta;
  const d = new Date(y, m, 1);
  return monthKey(d);
}

function slotLabelForHour(hour) {
  if (hour >= 5 && hour < 8) return '清晨';
  if (hour >= 8 && hour < 11) return '上午';
  if (hour >= 11 && hour < 16) return '午后';
  if (hour >= 16 && hour < 19) return '黄昏';
  if (hour >= 19 && hour < 23) return '夜晚';
  return '深夜';
}

function seasonForMonthNumber(monthNum) {
  if (monthNum >= 3 && monthNum <= 5) return 'spring';
  if (monthNum >= 6 && monthNum <= 8) return 'summer';
  if (monthNum >= 9 && monthNum <= 11) return 'autumn';
  return 'winter';
}

export function computeMonthlyReport(history = [], {
  month = monthKey(),
  almanac = null,
  totalStudyDays = 0
} = {}) {
  const [yStr, mStr] = String(month).split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const monthNum = Math.max(1, Math.min(12, Number(mStr) || (new Date().getMonth() + 1)));
  const normalizedMonth = `${year}-${String(monthNum).padStart(2, '0')}`;
  const daysInMonth = new Date(year, monthNum, 0).getDate();

  const seenIds = new Set();
  const records = [];
  for (const r of Array.isArray(history) ? history : []) {
    if (!isEffectiveStudyRecord(r)) continue;
    if (seenIds.has(r.id)) continue;
    const endDate = new Date(r.ended);
    if (endDate.getFullYear() !== year || endDate.getMonth() + 1 !== monthNum) continue;
    seenIds.add(r.id);
    records.push(r);
  }

  const dailyMinutes = {};
  const slotCounts = new Map();
  const topicMinutes = new Map();
  let totalMs = 0;
  let longestMs = 0;

  for (const r of records) {
    const endDate = new Date(r.ended);
    const dk = dayKey(endDate);
    const mins = Math.max(1, Math.round(r.ms / 60000));
    dailyMinutes[dk] = (dailyMinutes[dk] || 0) + mins;
    totalMs += r.ms;
    if (r.ms > longestMs) longestMs = r.ms;

    const slot = slotLabelForHour(endDate.getHours());
    slotCounts.set(slot, (slotCounts.get(slot) || 0) + 1);

    const note = typeof r.note === 'string' ? r.note.trim() : '';
    if (note) {
      topicMinutes.set(note, (topicMinutes.get(note) || 0) + mins);
    }
  }

  const studyDays = Object.keys(dailyMinutes).length;
  const totalMinutes = Math.floor(totalMs / 60000);
  const longestSessionMin = Math.round(longestMs / 60000);

  let favoriteSlot = '午后';
  let bestSlotCount = 0;
  for (const [slot, count] of slotCounts) {
    if (count > bestSlotCount) {
      bestSlotCount = count;
      favoriteSlot = slot;
    }
  }

  const topTopics = [...topicMinutes.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([topic, minutes]) => ({topic, minutes}));

  const almanacSummary = summarizeBayAlmanac(almanac);
  const bayWonderLabels = almanacSummary.items.filter(i => i.discovered).map(i => i.shortLabel);
  const seasonDef = getSeasonalChapterDef(seasonForMonthNumber(monthNum));

  let xiaoshenClosing;
  if (studyDays === 0) {
    xiaoshenClosing = `${monthNum} 月的画纸还留着白，不管什么时候坐回花房，我都给你留好温水。`;
  } else if (studyDays >= 15) {
    xiaoshenClosing = `${monthNum} 月你在花房留下了 ${studyDays} 个脚印，最常在${favoriteSlot}并肩共读。这样稳稳走下去，一定能到达想去的地方。`;
  } else if (studyDays >= 5) {
    xiaoshenClosing = `这个月一共相伴了 ${studyDays} 天、${totalMinutes} 分钟，${favoriteSlot}的海风记住了你的节奏。下个月也慢慢来呀。`;
  } else {
    xiaoshenClosing = `${monthNum} 月坐下来学了 ${studyDays} 天，每一段专注都算数。不用和别人比快慢，按自己的步伐就很好。`;
  }

  return {
    month: normalizedMonth,
    year,
    monthNum,
    monthLabel: `${year} 年 ${monthNum} 月`,
    daysInMonth,
    studyDays,
    sessionCount: records.length,
    totalMinutes,
    longestSessionMin,
    favoriteSlot: studyDays > 0 ? favoriteSlot : '待点亮',
    topTopics,
    dailyMinutes,
    totalStudyDays,
    bayWondersCount: almanacSummary.discoveredCount,
    bayWondersTotal: almanacSummary.total,
    bayWonderLabels,
    seasonName: seasonDef.seasonName,
    seasonTitle: seasonDef.title,
    xiaoshenClosing
  };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapLines(ctx, text, maxWidth) {
  const chars = [...String(text || '')];
  const lines = [];
  let line = '';
  for (const ch of chars) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Renders a crisp 900x1200 stationery-style shareable PNG monthly study card onto a <canvas>.
 */
export function drawMonthlyReportCanvas(canvas, report) {
  if (!canvas || !report) return;
  const W = 900;
  const H = 1200;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Cotton paper gradient background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#fcf7ec');
  bg.addColorStop(1, '#f1e6d2');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative sky wash header band
  const sky = ctx.createLinearGradient(44, 44, W - 44, 240);
  sky.addColorStop(0, '#d8ecee');
  sky.addColorStop(1, '#f6ebd5');
  drawRoundedRect(ctx, 44, 44, W - 88, 210, 22);
  ctx.fillStyle = sky;
  ctx.fill();

  // Outer & inner brass frame
  drawRoundedRect(ctx, 26, 26, W - 52, H - 52, 28);
  ctx.strokeStyle = 'rgba(180, 142, 86, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  drawRoundedRect(ctx, 38, 38, W - 76, H - 76, 22);
  ctx.strokeStyle = 'rgba(180, 142, 86, 0.28)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Header typography
  ctx.fillStyle = '#1d5666';
  ctx.font = '600 22px "Microsoft YaHei", sans-serif';
  ctx.fillText('✦ 间奏 · 鲸歌花房 月度共读手账', 76, 98);

  ctx.fillStyle = '#183442';
  ctx.font = '700 54px "Georgia", "Microsoft YaHei", serif';
  ctx.fillText(report.monthLabel, 76, 172);

  ctx.fillStyle = '#7c5334';
  ctx.font = '500 22px "Microsoft YaHei", sans-serif';
  ctx.fillText(`${report.seasonName}季特辑 · ${report.seasonTitle}`, 76, 218);

  // Right wax-seal stamp
  ctx.save();
  ctx.translate(W - 140, 148);
  ctx.beginPath();
  ctx.arc(0, 0, 52, 0, Math.PI * 2);
  ctx.fillStyle = '#a24e35';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 245, 226, 0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#fff8ea';
  ctx.textAlign = 'center';
  ctx.font = '700 26px "Microsoft YaHei", sans-serif';
  ctx.fillText(`${report.studyDays} 天`, 0, 2);
  ctx.font = '400 14px "Microsoft YaHei", sans-serif';
  ctx.fillText('本月相伴', 0, 24);
  ctx.restore();
  ctx.textAlign = 'left';

  // 4 Key Stat Cards
  const hrs = Math.floor(report.totalMinutes / 60);
  const remMin = report.totalMinutes % 60;
  const timeStr = hrs > 0 ? `${hrs}h ${remMin}m` : `${remMin} 分钟`;
  const stats = [
    {label: '本月累计专注', value: timeStr},
    {label: '完成专注段数', value: `${report.sessionCount} 段`},
    {label: '最常相伴时段', value: report.favoriteSlot},
    {label: '单次最长专注', value: `${report.longestSessionMin} 分钟`}
  ];

  stats.forEach((st, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 64 + col * 396;
    const y = 286 + row * 124;
    drawRoundedRect(ctx, x, y, 376, 104, 16);
    ctx.fillStyle = 'rgba(255, 252, 244, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(180, 148, 102, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#607882';
    ctx.font = '500 19px "Microsoft YaHei", sans-serif';
    ctx.fillText(st.label, x + 24, y + 38);

    ctx.fillStyle = '#1b3a4b';
    ctx.font = '700 34px "Georgia", "Microsoft YaHei", sans-serif';
    ctx.fillText(st.value, x + 24, y + 82);
  });

  // Monthly Calendar Heat Strip
  const calY = 556;
  drawRoundedRect(ctx, 64, calY, W - 128, 178, 16);
  ctx.fillStyle = 'rgba(255, 252, 244, 0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(180, 148, 102, 0.36)';
  ctx.stroke();

  ctx.fillStyle = '#1d5666';
  ctx.font = '600 20px "Microsoft YaHei", sans-serif';
  ctx.fillText('本月共读足迹', 88, calY + 38);

  const cols = 11;
  for (let day = 1; day <= report.daysInMonth; day++) {
    const dk = `${report.month}-${String(day).padStart(2, '0')}`;
    const mins = report.dailyMinutes[dk] || 0;
    const c = (day - 1) % cols;
    const r = Math.floor((day - 1) / cols);
    const cx = 92 + c * 66;
    const cy = calY + 58 + r * 36;
    drawRoundedRect(ctx, cx, cy, 52, 26, 7);
    ctx.fillStyle = mins >= 90 ? '#1d5a6d'
      : mins >= 45 ? '#4c90a0'
        : mins >= 20 ? '#8ec0c5'
          : mins > 0 ? '#c5dedd'
            : '#ebe3d3';
    ctx.fill();
    ctx.fillStyle = mins >= 45 ? '#fffaf0' : '#4f646e';
    ctx.font = '600 13px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(day), cx + 26, cy + 18);
  }
  ctx.textAlign = 'left';

  // Top Study Topics + Bay Wonders Row
  const midY = 760;
  drawRoundedRect(ctx, 64, midY, 444, 152, 16);
  ctx.fillStyle = 'rgba(255, 252, 244, 0.84)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(180, 148, 102, 0.36)';
  ctx.stroke();

  ctx.fillStyle = '#1d5666';
  ctx.font = '600 20px "Microsoft YaHei", sans-serif';
  ctx.fillText('本月最常翻开的主题', 88, midY + 36);
  if (report.topTopics.length === 0) {
    ctx.fillStyle = '#6c7f88';
    ctx.font = '400 18px "Microsoft YaHei", sans-serif';
    ctx.fillText('静待写下本月第一条学习主题', 88, midY + 86);
  } else {
    report.topTopics.forEach((item, idx) => {
      const ty = midY + 72 + idx * 30;
      ctx.fillStyle = '#244150';
      ctx.font = '500 18px "Microsoft YaHei", sans-serif';
      const label = item.topic.length > 15 ? item.topic.slice(0, 15) + '…' : item.topic;
      ctx.fillText(`· ${label}`, 88, ty);
      ctx.fillStyle = '#8b5e3b';
      ctx.textAlign = 'right';
      ctx.fillText(`${item.minutes} 分`, 484, ty);
      ctx.textAlign = 'left';
    });
  }

  drawRoundedRect(ctx, 528, midY, 308, 152, 16);
  ctx.fillStyle = 'rgba(255, 252, 244, 0.84)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(180, 148, 102, 0.36)';
  ctx.stroke();

  ctx.fillStyle = '#1d5666';
  ctx.font = '600 20px "Microsoft YaHei", sans-serif';
  ctx.fillText(`海湾图鉴 ${report.bayWondersCount}/${report.bayWondersTotal}`, 552, midY + 36);
  ctx.fillStyle = '#4e6672';
  ctx.font = '400 18px "Microsoft YaHei", sans-serif';
  const wonderLine = report.bayWonderLabels.length
    ? report.bayWonderLabels.join(' · ')
    : '静候专注时的窗外奇观';
  wrapLines(ctx, wonderLine, 260).slice(0, 2).forEach((ln, idx) => {
    ctx.fillText(ln, 552, midY + 76 + idx * 28);
  });
  ctx.fillStyle = '#8b5e3b';
  ctx.font = '500 16px "Microsoft YaHei", sans-serif';
  ctx.fillText(`累计有效学习日：${report.totalStudyDays} 天`, 552, midY + 132);

  // Xiaoshen's Monthly Closing Letter
  const letterY = 938;
  drawRoundedRect(ctx, 64, letterY, W - 128, 164, 16);
  ctx.fillStyle = 'rgba(241, 228, 204, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(180, 142, 86, 0.5)';
  ctx.stroke();

  ctx.fillStyle = '#8c4c34';
  ctx.font = '600 19px "Microsoft YaHei", sans-serif';
  ctx.fillText('小深的月度寄语', 92, letterY + 38);

  ctx.fillStyle = '#253f4e';
  ctx.font = '400 21px "Microsoft YaHei", sans-serif';
  wrapLines(ctx, report.xiaoshenClosing, W - 190).slice(0, 3).forEach((ln, idx) => {
    ctx.fillText(ln, 92, letterY + 76 + idx * 32);
  });

  ctx.fillStyle = '#6c7c85';
  ctx.font = 'italic 18px "Georgia", "Microsoft YaHei", serif';
  ctx.textAlign = 'right';
  ctx.fillText('— 小深 · 写于鲸歌花房', W - 92, letterY + 144);
  ctx.textAlign = 'left';

  // Footer
  ctx.fillStyle = '#7e8c92';
  ctx.font = '400 15px "Microsoft YaHei", sans-serif';
  ctx.fillText('间奏 · 鲸歌花房 · 不连签不扣进度，按自己的节奏慢慢学', 64, H - 56);
}
