import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOOD_PRESETS,
  TIME_SLOTS,
  WEATHER_MODES,
  computeAtmosphere
} from '../src/core/atmosphere-state.js';
import {
  appendFieldNote,
  computeObservationBook,
  renderChapterSvg
} from '../src/core/lighthouse-book.js';

test('M19 six time slots and auto schedule produce distinct continuous states across 05/08/11/16/19/23h', () => {
  assert.equal(TIME_SLOTS.length, 6);
  const dawn = computeAtmosphere({lightingMode: 'dawn', weatherMode: 'clear'});
  const dusk = computeAtmosphere({lightingMode: 'dusk', weatherMode: 'clear'});
  const midnight = computeAtmosphere({lightingMode: 'midnight', weatherMode: 'clear'});

  assert.ok(dawn.dawn > 0.6, 'dawn slot should carry morning rose-mist glow');
  assert.ok(dusk.dusk > 0.8 && dusk.night > 0.3 && dusk.night < 0.6, 'dusk slot should blend golden sunset & warm interior');
  assert.equal(midnight.night, 1);
  assert.ok(midnight.beacon > 0.8, 'midnight should enable distant lighthouse beacon sweep');

  const autoAt5 = computeAtmosphere({lightingMode: 'auto', now: new Date(2026, 5, 12, 5, 30)});
  const autoAt17 = computeAtmosphere({lightingMode: 'auto', now: new Date(2026, 5, 12, 17, 30)});
  const autoAt23 = computeAtmosphere({lightingMode: 'auto', now: new Date(2026, 5, 12, 23, 15)});
  assert.equal(autoAt5.slotId, 'dawn');
  assert.equal(autoAt17.slotId, 'dusk');
  assert.equal(autoAt23.slotId, 'midnight');
});

test('M20 five layered weather modes stay independent of muted audio and honor reduceFlash', () => {
  assert.equal(WEATHER_MODES.length, 5);
  assert.equal(MOOD_PRESETS.length, 4);

  // Visual drizzle works even when audio is muted/stopped ("静音不强制放晴")
  const mutedDrizzle = computeAtmosphere({
    lightingMode: 'dusk',
    weatherMode: 'drizzle',
    soundPlaying: false
  });
  assert.ok(mutedDrizzle.rain > 0.4, 'drizzle must render rain even when sound is off');
  assert.equal(mutedDrizzle.weatherLabel, '细雨');

  // Storm with reduceFlash=true keeps rain & cloud but disables lightning flashes
  const safeStorm = computeAtmosphere({
    lightingMode: 'midnight',
    weatherMode: 'storm',
    reduceFlash: true,
    soundPlaying: false
  });
  assert.ok(safeStorm.rain > 0.8, 'storm keeps rain');
  assert.equal(safeStorm.storm, 0, 'reduceFlash must suppress lightning storm intensity');

  const seaMist = computeAtmosphere({lightingMode: 'dawn', weatherMode: 'mist', soundPlaying: false});
  assert.ok(seaMist.mist > 0.7, 'mist mode should render coastal sea mist');
});

test('M15/M21 multi-chapter observation book unlocks Chapters 2 & 3 across 9 days and persists field notes', () => {
  const days9 = Array.from({length: 9}, (_, i) => {
    const ended = new Date(2026, 5, 1 + i * 2, 18, 0).getTime();
    return {id: `rec-${i}`, kind: 'focus', started: ended - 1500000, ended, ms: 1500000, status: 'normal'};
  });

  const book6 = computeObservationBook(days9.slice(0, 6), {pinnedToWall: true, pinnedChapter: 2});
  assert.equal(book6.chapters[0].completed, true);
  assert.equal(book6.chapters[1].completed, true);
  assert.equal(book6.chapters[2].completed, false);
  assert.equal(book6.wallChapter.id, 2, 'player should be able to hang completed Chapter 2 on the wall');

  const book9 = computeObservationBook(days9, {pinnedToWall: true, pinnedChapter: 3});
  assert.equal(book9.chapters[2].completed, true);
  assert.equal(book9.wallChapter.id, 3);
  assert.match(renderChapterSvg(2, 3), /obs-layer-butterfly/);
  assert.match(renderChapterSvg(3, 3, {isNight: true}), /obs-layer-whale/);

  const notes1 = appendFieldNote([], {id: 's1', stampId: 'smooth', slotLabel: '黄昏', weatherLabel: '细雨', note: '第 47 页'});
  const notes2 = appendFieldNote(notes1, {id: 's1', stampId: 'breakthrough', slotLabel: '黄昏', weatherLabel: '细雨', note: '更新'});
  assert.equal(notes2.length, 1, 'same stamp id should update instead of duplicating');
  assert.equal(notes2[0].stampLabel, '攻克难点');
});

test('Producer retention helpers: mood presets ship audio mixes, study summary tracks next stroke, and window note adapts warmly', async () => {
  const {composeWindowNote, computeStudySummary} = await import('../src/core/lighthouse-book.js');

  for (const preset of MOOD_PRESETS) {
    assert.ok(preset.audioMix && typeof preset.audioMix.rain === 'number', `${preset.id} should define audioMix`);
  }

  const days3 = Array.from({length: 3}, (_, i) => {
    const ended = new Date(2026, 5, 10 + i * 2, 18, 0).getTime();
    return {id: `sum-${i}`, kind: 'focus', started: ended - 1500000, ended, ms: 1500000, status: 'normal'};
  });
  const book3 = computeObservationBook(days3, {pinnedToWall: true});
  const summary3 = computeStudySummary(days3, book3);
  assert.equal(summary3.totalStudyDays, 3);
  assert.equal(summary3.totalFocusMinutes, 75);
  assert.match(summary3.nextMilestoneText, /窗台绣球花/);

  const duskRainNote = composeWindowNote({book: book3, atmo: {slotId: 'dusk', weatherId: 'drizzle'}, seat: 'sofa'});
  assert.match(duskRainNote, /雨丝|灯芯/);

  const deskNote = composeWindowNote({book: book3, atmo: {slotId: 'afternoon', weatherId: 'clear'}, seat: 'computer'});
  assert.match(deskNote, /拱龛书桌/);
});
