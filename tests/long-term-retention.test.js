import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEASONAL_CHAPTERS,
  computeSeasonalChapters,
  currentSeasonId,
  renderSeasonalSvg
} from '../src/core/seasonal-chapters.js';
import {
  COMPANION_OUTFITS,
  COMPANION_UNLOCK_LINES,
  XIAOSHEN_STUDY_STORY,
  computeCompanionProgression,
  normalizeOutfitId
} from '../src/core/companion-progression.js';
import {
  computeMonthlyReport,
  monthKey,
  shiftMonthKey
} from '../src/core/monthly-report.js';

function makeStudy(id, iso, ms = 25 * 60000, note = '高数复习') {
  const ended = new Date(iso).getTime();
  return {id, kind: 'focus', started: ended - ms, ended, ms, status: 'normal', note};
}

test('Seasonal chapters map calendar months accurately and track 3 stages per season', () => {
  assert.equal(SEASONAL_CHAPTERS.length, 4);
  assert.equal(currentSeasonId(new Date(2026, 3, 10)), 'spring');
  assert.equal(currentSeasonId(new Date(2026, 6, 10)), 'summer');
  assert.equal(currentSeasonId(new Date(2026, 9, 10)), 'autumn');
  assert.equal(currentSeasonId(new Date(2026, 11, 30)), 'winter');

  const history = [
    makeStudy('w1', '2026-12-05T14:00:00+08:00'),
    makeStudy('w2', '2026-12-12T15:00:00+08:00'),
    makeStudy('w3', '2026-12-20T20:00:00+08:00'),
    makeStudy('s1', '2026-04-02T10:00:00+08:00')
  ];

  const res = computeSeasonalChapters(history, {now: new Date(2026, 11, 30)});
  assert.equal(res.activeSeasonId, 'winter');
  const winter = res.chapters.find(c => c.id === 'winter');
  const spring = res.chapters.find(c => c.id === 'spring');
  assert.equal(winter.stage, 3);
  assert.equal(winter.completed, true);
  assert.equal(spring.stage, 1);

  for (const s of SEASONAL_CHAPTERS) {
    assert.match(renderSeasonalSvg(s.id, 3), /<svg/);
  }
});

test('Companion progression unlocks outfits, milestone lines, and Xiaoshen study stories cleanly', () => {
  assert.equal(COMPANION_OUTFITS.length, 4);
  assert.equal(COMPANION_UNLOCK_LINES.length, 6);
  assert.equal(XIAOSHEN_STUDY_STORY.length, 6);
  assert.equal(normalizeOutfitId('invalid-id'), 'coastal-navy');

  // Day 0 cannot wear Day 6 outfit — falls back safely to coastal-navy
  const day0 = computeCompanionProgression(0, {selectedOutfit: 'sage-tea'});
  assert.equal(day0.activeOutfit.id, 'coastal-navy');
  assert.equal(day0.unlockedLinesCount, 0);
  assert.equal(day0.unlockedStoriesCount, 0);

  // Day 6 unlocks oat-knit & sage-tea + 3 lines + 3 stories
  const day6 = computeCompanionProgression(6, {selectedOutfit: 'sage-tea'});
  assert.equal(day6.activeOutfit.id, 'sage-tea');
  assert.equal(day6.unlockedLinesCount, 3);
  assert.equal(day6.unlockedStoriesCount, 3);

  // Preview mode allows trying starlight-plum on Day 0 without mutating actualUnlocked
  const preview9 = computeCompanionProgression(0, {effectiveDays: 9, selectedOutfit: 'starlight-plum'});
  assert.equal(preview9.activeOutfit.id, 'starlight-plum');
  assert.equal(preview9.activeOutfit.unlocked, true);
  assert.equal(preview9.activeOutfit.actualUnlocked, false);
});

test('Monthly report computes study days, total minutes, favorite slot, top topics, and bay almanac summary', () => {
  assert.equal(monthKey(new Date(2026, 11, 30)), '2026-12');
  assert.equal(shiftMonthKey('2026-12', -1), '2026-11');
  assert.equal(shiftMonthKey('2026-12', 1), '2027-01');

  const history = [
    makeStudy('m1', '2026-12-03T14:25:00+08:00', 25 * 60000, '高数第三章'),
    makeStudy('m2', '2026-12-03T15:10:00+08:00', 45 * 60000, '高数第三章'),
    makeStudy('m3', '2026-12-10T20:30:00+08:00', 30 * 60000, '英语精读'),
    // Different month must be excluded
    makeStudy('other', '2026-11-28T14:00:00+08:00', 60 * 60000, '旧月份')
  ];

  const report = computeMonthlyReport(history, {
    month: '2026-12',
    almanac: {entries: {rainbow: {count: 1, firstSeenDate: '2026-12-03'}}},
    totalStudyDays: 5
  });

  assert.equal(report.month, '2026-12');
  assert.equal(report.studyDays, 2);
  assert.equal(report.sessionCount, 3);
  assert.equal(report.totalMinutes, 100);
  assert.equal(report.longestSessionMin, 45);
  assert.equal(report.favoriteSlot, '午后');
  assert.equal(report.topTopics[0].topic, '高数第三章');
  assert.equal(report.topTopics[0].minutes, 70);
  assert.equal(report.bayWondersCount, 1);
  assert.equal(report.seasonTitle, '初雪围炉');
  assert.match(report.xiaoshenClosing, /12 月/);
});
