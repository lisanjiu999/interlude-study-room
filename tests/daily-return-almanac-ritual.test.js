import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calendarDaysBetween,
  composeDeskStickyNote,
  evaluateWelcomeBack
} from '../src/core/daily-return.js';
import {
  BAY_WONDERS,
  evaluateBayWonderConditions,
  normalizeBayAlmanac,
  pickFocusBayWonder,
  recordBayWonder,
  renderBayWonderSvg,
  summarizeBayAlmanac
} from '../src/core/bay-almanac.js';
import {
  BREAK_RITUALS,
  computeBreathState,
  getBreakRitual
} from '../src/core/break-ritual.js';
import {
  furnishingCatalog,
  isFurnishingUnlocked,
  validateDecor
} from '../src/room-furnishing.js';

test('Guilt-free welcome back triggers only after >= 2 calendar days away and respects daily dismissal', () => {
  const now = new Date(2026, 6, 10, 14, 0);
  const yesterday = new Date(2026, 6, 9, 18, 0).getTime();
  const threeDaysAgo = new Date(2026, 6, 7, 18, 0).getTime();
  const twentyDaysAgo = new Date(2026, 5, 20, 18, 0).getTime();

  assert.equal(calendarDaysBetween(yesterday, now), 1);
  assert.equal(calendarDaysBetween(threeDaysAgo, now), 3);

  const recent = evaluateWelcomeBack({
    history: [{id: 'r1', kind: 'focus', ended: yesterday, ms: 1500000, status: 'normal'}],
    now
  });
  assert.equal(recent.shouldShow, false);

  const gap3 = evaluateWelcomeBack({
    history: [{id: 'r2', kind: 'focus', ended: threeDaysAgo, ms: 1500000, status: 'normal', note: '英语精读'}],
    now
  });
  assert.equal(gap3.shouldShow, true);
  assert.equal(gap3.gapDays, 3);
  assert.equal(gap3.gentleMinutes, 15);
  assert.equal(gap3.lastTopic, '英语精读');
  assert.doesNotMatch(gap3.message, /断签|失败|惩罚/);

  // Dismissing today suppresses repeat display today
  const dismissed = evaluateWelcomeBack({
    history: [{id: 'r2', kind: 'focus', ended: threeDaysAgo, ms: 1500000, status: 'normal'}],
    now,
    dismissedDate: gap3.todayKey
  });
  assert.equal(dismissed.shouldShow, false);

  // Long break stays warm and welcoming
  const longGap = evaluateWelcomeBack({
    history: [{id: 'r3', kind: 'focus', ended: twentyDaysAgo, ms: 1500000, status: 'normal'}],
    now
  });
  assert.equal(longGap.shouldShow, true);
  assert.match(longGap.headline, /欢迎/);
});

test('Daily desk sticky note adapts to weather, memory, and cycles variants cleanly', () => {
  const rainy = composeDeskStickyNote({
    now: new Date(2026, 6, 10, 15, 0),
    atmo: {slotId: 'afternoon', weatherId: 'drizzle'}
  });
  assert.match(rainy.title, /雨天/);
  assert.equal(rainy.signature, '— 小深');

  const withMemory = composeDeskStickyNote({
    now: new Date(2026, 6, 10, 15, 0),
    atmo: {slotId: 'afternoon', weatherId: 'clear'},
    memory: ['近期专注：考研政治']
  });
  assert.match(withMemory.body, /考研政治/);

  const flipped = composeDeskStickyNote({
    now: new Date(2026, 6, 10, 15, 0),
    atmo: {slotId: 'afternoon', weatherId: 'drizzle'},
    variantOffset: 2
  });
  assert.notEqual(flipped.body, rainy.body);
});

test('Bay Almanac records wonders, tracks encounter counts, evaluates combo conditions, picks wonders, and renders SVGs', () => {
  assert.equal(BAY_WONDERS.length, 12);
  const empty = normalizeBayAlmanac(null);
  assert.equal(summarizeBayAlmanac(empty).discoveredCount, 0);

  const r1 = recordBayWonder(empty, 'rainbow', {
    now: new Date(2026, 6, 10, 16, 0),
    weatherLabel: '细雨',
    slotLabel: '午后',
    studyNote: '高数习题'
  });
  assert.equal(r1.isFirstDiscovery, true);
  assert.equal(r1.entry.count, 1);

  const r2 = recordBayWonder(r1.almanac, 'rainbow', {
    now: new Date(2026, 6, 12, 16, 0),
    weatherLabel: '晴空',
    slotLabel: '午后',
    studyNote: '线代'
  });
  assert.equal(r2.isFirstDiscovery, false);
  assert.equal(r2.entry.count, 2);
  assert.equal(r2.entry.firstSeenDate, '2026-07-10');

  const summary = summarizeBayAlmanac(r2.almanac);
  assert.equal(summary.discoveredCount, 1);
  assert.equal(summary.total, 12);

  // Combo recipe check: Starlight Blue Tears (midnight + clear + stream audio playing)
  const missBlue = evaluateBayWonderConditions('blue-tears', {
    atmo: {slotId: 'midnight', weatherId: 'clear', night: 1},
    soundPlaying: false,
    soundLevels: {master: 70, stream: 45}
  });
  assert.equal(missBlue.matched, false);
  assert.equal(missBlue.metCount, 2);

  const hitBlue = evaluateBayWonderConditions('blue-tears', {
    atmo: {slotId: 'midnight', weatherId: 'clear', night: 1},
    soundPlaying: true,
    soundLevels: {master: 70, stream: 45}
  });
  assert.equal(hitBlue.matched, true);

  // Legendary combo check: Aurora Veil (midnight + clear + music/wind + keepsake-cup/lighthouse)
  const auroraEnv = {
    atmo: {slotId: 'midnight', weatherId: 'clear', night: 1},
    soundPlaying: true,
    soundLevels: {master: 70, music: 50, stream: 40},
    decorSlots: {'sofa-table': 'keepsake-cup'}
  };
  const hitAurora = evaluateBayWonderConditions('aurora-veil', auroraEnv);
  assert.equal(hitAurora.matched, true);
  assert.equal(hitAurora.totalCount, 4);

  const envSummary = summarizeBayAlmanac(r2.almanac, auroraEnv);
  assert.ok(envSummary.readyCount >= 3);
  assert.ok(envSummary.readyUndiscoveredCount >= 3);

  const picked = pickFocusBayWonder({atmo: {slotId: 'afternoon', night: 0, weatherId: 'drizzle'}, almanac: r2.almanac, rand: () => 0.4});
  assert.ok(BAY_WONDERS.some(w => w.id === picked.id));

  // Verify matched combo wonder can be picked when environment satisfies its recipe
  const pickedNight = pickFocusBayWonder({...auroraEnv, almanac: empty, rand: () => 0.85});
  assert.ok(['whale', 'blue-tears', 'aurora-veil'].includes(pickedNight.id));

  for (const w of BAY_WONDERS) {
    assert.match(renderBayWonderSvg(w.id), /<svg/);
  }
});

test('Break rituals define 3 restorative rituals and smooth 4-2-6 breath cycle math', () => {
  assert.equal(BREAK_RITUALS.length, 3);
  assert.equal(getBreakRitual('water').companionAction, 'drink');
  assert.equal(getBreakRitual('horizon').durationSec, 20);

  const inhale = computeBreathState(1.5);
  assert.equal(inhale.phase, 'inhale');
  assert.equal(inhale.cycle, 1);
  assert.ok(inhale.scale > 0.65 && inhale.scale < 1);

  const hold = computeBreathState(4.5);
  assert.equal(hold.phase, 'hold');
  assert.equal(hold.scale, 1);

  const exhale = computeBreathState(9);
  assert.equal(exhale.phase, 'exhale');
  assert.ok(exhale.scale < 1 && exhale.scale > 0.65);

  const cycle2 = computeBreathState(13);
  assert.equal(cycle2.cycle, 2);
  assert.equal(cycle2.phase, 'inhale');
});

test('Keepsake 3D decor props validate cleanly and respect cumulative study day unlocks', () => {
  const lighthouse = furnishingCatalog.find(i => i.type === 'keepsake-lighthouse');
  const hydrangea = furnishingCatalog.find(i => i.type === 'keepsake-hydrangea');
  assert.ok(lighthouse && hydrangea);

  assert.equal(isFurnishingUnlocked(lighthouse, 2), false);
  assert.equal(isFurnishingUnlocked(lighthouse, 3), true);
  assert.equal(isFurnishingUnlocked(hydrangea, 5), false);
  assert.equal(isFurnishingUnlocked(hydrangea, 6), true);

  const validated = validateDecor({
    'sofa-table': 'keepsake-hydrangea',
    'shelf-top': 'keepsake-lighthouse',
    'desk-corner': 'keepsake-chime'
  });
  assert.equal(validated['sofa-table'], 'keepsake-hydrangea');
  assert.equal(validated['shelf-top'], 'keepsake-lighthouse');
  assert.equal(validated['desk-corner'], 'keepsake-chime');
});
