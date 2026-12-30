import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {
  classifyWindowActivity,
  createFocusSupervisor,
  defaultSupervisionPref,
  extractFaceSignals,
  normalizeSupervisionPref
} from '../src/core/focus-supervision.js';
import {createDesktopServer} from '../scripts/desktop-server.js';

const ROOT = resolve(import.meta.dirname, '..');

function makeLandmarks({noseX = 0.5, noseY = 0.56} = {}) {
  const arr = Array.from({length: 468}, () => ({x: 0.5, y: 0.5, z: 0}));
  arr[1] = {x: noseX, y: noseY, z: -0.05};   // nose tip
  arr[234] = {x: 0.3, y: 0.5, z: 0.02};     // left cheek
  arr[454] = {x: 0.7, y: 0.5, z: 0.02};     // right cheek
  arr[10] = {x: 0.5, y: 0.2, z: 0};         // forehead
  arr[152] = {x: 0.5, y: 0.85, z: 0};       // chin
  return arr;
}

test('classifyWindowActivity distinguishes games, entertainment, study whitelist, and custom rules', () => {
  const cfg = defaultSupervisionPref();

  assert.equal(
    classifyWindowActivity({supported: true, processName: 'YuanShen', title: '原神'}, cfg).kind,
    'gaming'
  );
  assert.equal(
    classifyWindowActivity({supported: true, processName: 'msedge', title: '间奏 · 鲸歌花房'}, cfg).kind,
    'self'
  );
  // Bilibili with math lecture title should be exempted as study!
  assert.equal(
    classifyWindowActivity({supported: true, processName: 'chrome', title: '宋浩高等数学网课 - 哔哩哔哩'}, cfg).kind,
    'study'
  );
  // Bilibili without study keywords should be flagged as entertainment.
  assert.equal(
    classifyWindowActivity({supported: true, processName: 'chrome', title: '搞笑合集 - 哔哩哔哩'}, cfg).kind,
    'entertainment'
  );

  // Custom block and allow words
  const customCfg = normalizeSupervisionPref({
    customBlockWords: '贴吧, 摸鱼游戏',
    customAllowWords: '我的项目'
  });
  assert.equal(
    classifyWindowActivity({supported: true, processName: 'chrome', title: '百度贴吧 - 首页'}, customCfg).kind,
    'gaming'
  );
  assert.equal(
    classifyWindowActivity({supported: true, processName: 'chrome', title: '哔哩哔哩 - 我的项目演示'}, customCfg).kind,
    'study'
  );
});

test('extractFaceSignals computes head yaw, pitch, drowsiness, and gaze away accurately', () => {
  const focused = extractFaceSignals({
    faceLandmarks: [makeLandmarks({noseX: 0.5, noseY: 0.56})],
    faceBlendshapes: [{categories: [
      {categoryName: 'eyeBlinkLeft', score: 0.1},
      {categoryName: 'eyeBlinkRight', score: 0.1},
      {categoryName: 'eyeLookOutLeft', score: 0.15}
    ]}]
  });
  assert.equal(focused.facePresent, true);
  assert.ok(Math.abs(focused.yawDeg) < 5);
  assert.equal(focused.eyesClosed, false);
  assert.equal(focused.gazeAway, false);

  const turnedAndSleepy = extractFaceSignals({
    faceLandmarks: [makeLandmarks({noseX: 0.62, noseY: 0.68})],
    faceBlendshapes: [{categories: [
      {categoryName: 'eyeBlinkLeft', score: 0.82},
      {categoryName: 'eyeBlinkRight', score: 0.79},
      {categoryName: 'eyeLookOutRight', score: 0.75}
    ]}]
  });
  assert.ok(turnedAndSleepy.yawDeg > 30);
  assert.ok(turnedAndSleepy.pitchDeg > 20);
  assert.equal(turnedAndSleepy.eyesClosed, true);
  assert.equal(turnedAndSleepy.gazeAway, true);

  const missing = extractFaceSignals({faceLandmarks: []});
  assert.equal(missing.facePresent, false);
});

test('focus supervisor triggers reminders with debounce, cooldown, recovery, and background gaming detection', () => {
  const sup = createFocusSupervisor({
    sensitivity: 'normal',
    cooldownSec: 45,
    windowMonitor: true,
    onlyDuringFocus: false
  });

  // 1. Focused baseline
  let res = sup.step({
    now: 0,
    vision: {facePresent: true, yawDeg: 2, pitchDeg: 0, eyesClosed: false, gazeAway: false, phoneDetected: false},
    windowInfo: {supported: true, processName: 'msedge', title: '间奏 · 鲸歌花房'}
  });
  assert.equal(res.state, 'focused');
  assert.equal(res.shouldRemind, false);

  // 2. Sustained head turn (distracted) -> triggers at 8s
  for (let t = 1000; t <= 7000; t += 1000) {
    res = sup.step({
      now: t,
      vision: {facePresent: true, yawDeg: 35, pitchDeg: 0, eyesClosed: false, gazeAway: false, phoneDetected: false},
      windowInfo: {supported: true, processName: 'msedge', title: '间奏 · 鲸歌花房'}
    });
    assert.equal(res.shouldRemind, false);
  }
  res = sup.step({
    now: 8000,
    vision: {facePresent: true, yawDeg: 35, pitchDeg: 0, eyesClosed: false, gazeAway: false, phoneDetected: false},
    windowInfo: {supported: true, processName: 'msedge', title: '间奏 · 鲸歌花房'}
  });
  assert.equal(res.state, 'distracted');
  assert.equal(res.shouldRemind, true);
  assert.ok(res.reminder?.text.length > 5);

  // 3. Recovery back to focused after 4s
  for (let t = 9000; t <= 16000; t += 1000) {
    res = sup.step({
      now: t,
      vision: {facePresent: true, yawDeg: 0, pitchDeg: 0, eyesClosed: false, gazeAway: false, phoneDetected: false},
      windowInfo: {supported: true, processName: 'msedge', title: '间奏 · 鲸歌花房'}
    });
  }
  assert.equal(res.state, 'focused');

  // 4. Switch to background game window (pageHidden: true): should NOT falsely flag away, SHOULD catch gaming!
  let remindedGaming = false;
  for (let t = 17000; t <= 26000; t += 1000) {
    res = sup.step({
      now: t,
      vision: null,
      pageHidden: true,
      windowInfo: {supported: true, processName: 'VALORANT', title: 'VALORANT'}
    });
    assert.notEqual(res.state, 'away');
    if (res.shouldRemind && res.reminder?.type === 'gaming') {
      remindedGaming = true;
    }
  }
  assert.equal(remindedGaming, true);
  assert.equal(res.state, 'gaming');
});

test('onlyDuringFocus puts supervisor in standby when timer is idle', () => {
  const sup = createFocusSupervisor({onlyDuringFocus: true});
  const res = sup.step({
    now: 1000,
    vision: {facePresent: false},
    windowInfo: {supported: true, processName: 'YuanShen', title: '原神'},
    focusActive: false
  });
  assert.equal(res.state, 'standby');
  assert.equal(res.shouldRemind, false);
});

test('desktop server exposes /api/desktop/active-window cleanly', async () => {
  const app = createDesktopServer({
    rootDir: ROOT,
    port: 0,
    backendConfig: {INTERLUDE_DB_PATH: ':memory:', logSilent: true}
  });
  const addr = await app.listen();
  const base = `http://127.0.0.1:${addr.port}`;
  try {
    const res = await fetch(`${base}/api/desktop/active-window`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(typeof data.supported, 'boolean');
    if (process.platform === 'win32') {
      assert.equal(data.supported, true);
      assert.equal(data.error, undefined);
      assert.equal(typeof data.processName, 'string');
      assert.equal(typeof data.title, 'string');
    }
  } finally {
    await app.close();
  }
});
