import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MINI_DEFAULT_SIZE,
  computeMiniCrop,
  detectMiniModeSupport,
  formatMiniStatus
} from '../src/core/mini-companion.js';

test('detectMiniModeSupport prioritizes Document PiP, falls back to dock overlay safely', () => {
  assert.equal(
    detectMiniModeSupport({documentPictureInPicture: {requestWindow: () => {}}}, {}),
    'document-pip'
  );
  assert.equal(
    detectMiniModeSupport({}, {pictureInPictureEnabled: false}),
    'dock-overlay'
  );
});

test('computeMiniCrop stays bounded inside main stage and zooms closer on companion when enabled', () => {
  const close = computeMiniCrop({
    view: 'sofa',
    stageW: 1600,
    stageH: 900,
    targetW: MINI_DEFAULT_SIZE.width,
    targetH: MINI_DEFAULT_SIZE.height,
    focusCompanion: true
  });
  const wide = computeMiniCrop({
    view: 'sofa',
    stageW: 1600,
    stageH: 900,
    targetW: MINI_DEFAULT_SIZE.width,
    targetH: MINI_DEFAULT_SIZE.height,
    focusCompanion: false
  });

  assert.ok(close.sx >= 0 && close.sy >= 0);
  assert.ok(close.sx + close.sw <= 1600.01);
  assert.ok(close.sy + close.sh <= 900.01);
  assert.ok(close.sw < wide.sw && close.sh < wide.sh);
  // Preserves target aspect ratio closely
  const targetRatio = MINI_DEFAULT_SIZE.width / MINI_DEFAULT_SIZE.height;
  assert.ok(Math.abs(close.sw / close.sh - targetRatio) < 0.02);

  const desk = computeMiniCrop({
    view: 'computer',
    stageW: 1280,
    stageH: 720,
    targetW: 400,
    targetH: 260,
    focusCompanion: true
  });
  assert.ok(desk.sx >= 0 && desk.sy >= 0 && desk.sx + desk.sw <= 1280.01 && desk.sy + desk.sh <= 720.01);
});

test('formatMiniStatus formats timer controls, seat atmosphere badge, and strips caption quotes', () => {
  const focusing = formatMiniStatus({
    mode: 'focus',
    clock: '24:18',
    note: '高数习题',
    slotLabel: '深夜',
    weatherLabel: '暴雨',
    caption: '「外面雨声很轻，我们慢慢来。」',
    muted: false,
    seat: 'sofa'
  });
  assert.equal(focusing.stateLabel, '专注中');
  assert.equal(focusing.primaryLabel, '暂停');
  assert.equal(focusing.atmoBadge, '花房 · 深夜 · 暴雨');
  assert.equal(focusing.caption, '外面雨声很轻，我们慢慢来。');
  assert.equal(focusing.isRunning, true);

  const paused = formatMiniStatus({mode: 'paused', seat: 'computer', slotLabel: '午后', weatherLabel: '晴空'});
  assert.equal(paused.primaryLabel, '继续');
  assert.equal(paused.atmoBadge, '书桌 · 午后 · 晴空');

  const idle = formatMiniStatus({mode: 'idle', muted: true});
  assert.equal(idle.primaryLabel, '开始专注');
  assert.equal(idle.muted, true);
});
