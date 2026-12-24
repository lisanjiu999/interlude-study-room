import test from 'node:test';
import assert from 'node:assert/strict';
import {computeAtmosphere, formatContextCaption, resolveNightFactor} from '../src/core/atmosphere-state.js';

test('resolveNightFactor handles explicit modes and smooth auto dusk/dawn transitions', () => {
  assert.equal(resolveNightFactor('day', new Date(2026, 5, 1, 22, 0)), 0);
  assert.equal(resolveNightFactor('night', new Date(2026, 5, 1, 12, 0)), 1);
  assert.equal(resolveNightFactor('auto', new Date(2026, 5, 1, 14, 0)), 0);
  assert.equal(resolveNightFactor('auto', new Date(2026, 5, 1, 18, 30)), 0.5);
  assert.equal(resolveNightFactor('auto', new Date(2026, 5, 1, 21, 0)), 1);
  assert.equal(resolveNightFactor('auto', new Date(2026, 5, 1, 6, 30)), 0.5);
});

test('computeAtmosphere ties visual rain, storm, and wind to live audio playback', () => {
  const paused = computeAtmosphere({
    lightingMode: 'night',
    soundPlaying: false,
    levels: {master: 80, rain: 60, wind: 40, storm: 50}
  });
  assert.equal(paused.night, 1);
  assert.equal(paused.rain, 0);
  assert.equal(paused.storm, 0);
  assert.ok(paused.wind > 0 && paused.wind <= 0.25);

  const playing = computeAtmosphere({
    lightingMode: 'night',
    soundPlaying: true,
    levels: {master: 100, rain: 54, wind: 45, storm: 20}
  });
  assert.equal(playing.night, 1);
  assert.ok(playing.rain > 0.5);
  assert.ok(playing.wind > 0.4);
  assert.ok(playing.storm > 0.15);
});

test('formatContextCaption weaves session note and night care naturally into captions', () => {
  const focusWithNote = formatContextCaption('focusDone', '到点啦，辛苦啦。', {note: '线性代数第三章', night: 1});
  assert.match(focusWithNote, /线性代数第三章/);
  assert.match(focusWithNote, /夜深/);

  const fallback = formatContextCaption('wave', '你来啦。', {note: '线性代数', night: 0});
  assert.equal(fallback, '你来啦。');
});
