import test from 'node:test';
import assert from 'node:assert/strict';
import {waveGesture} from '../src/wave-gesture.js';

const palm = (x, y = 80, score = .9) => ({x, y, width: 40, score});
const hold = (detect, x, start, count = 5, score = .9) => {
  for (let frame = 0; frame < count; frame++) detect(palm(x, 80, score), start + frame * 100);
};
function wave(detect, start, score = .9) {
  let response;
  const positions = [100, 120, 150, 190, 220, 230, 200, 160, 120, 95, 90, 110, 145, 180, 220];
  positions.forEach((x, frame) => {
    const time = start + frame * 100;
    if (detect(palm(x, 80, score), time)) response = time;
  });
  return response;
}
function holdAtRate(detect, x, start, interval) {
  const frames = Math.ceil(350 / interval) + 1;
  for (let frame = 0; frame < frames; frame++) detect(palm(x), start + frame * interval);
}
function waveAtRate(detect, start, interval) {
  let response;
  [100, 150, 220, 260, 190, 120, 70, 130, 200, 270].forEach((x, frame) => {
    const time = start + frame * interval;
    if (detect(palm(x), time)) response = time;
  });
  return response;
}

test('a stable open palm followed by two direction reversals triggers within the gesture window', () => {
  const detect = waveGesture();
  assert.equal(detect.armed, false);
  hold(detect, 100, 0);
  assert.equal(detect.armed, true);
  const response = wave(detect, 500);
  assert.ok(response !== undefined);
  assert.ok(response - 500 <= 1400);
  assert.equal(detect.armed, false);
});

test('quick waves remain detectable across 12 to 20 FPS sample intervals', () => {
  for (const interval of [50, 67, 83]) {
    const detect = waveGesture();
    holdAtRate(detect, 100, 0, interval);
    const start = Math.ceil(350 / interval) * interval + interval;
    const response = waveAtRate(detect, start, interval);
    assert.ok(response !== undefined, `wave missed at ${interval} ms sampling`);
    assert.ok(response - start <= 1400, `wave exceeded window at ${interval} ms sampling`);
  }
});

test('a low-confidence or brief open palm cannot arm a wave', () => {
  const lowConfidence = waveGesture();
  hold(lowConfidence, 100, 0, 8, .74);
  assert.equal(wave(lowConfidence, 800, .74), undefined);

  const brief = waveGesture();
  hold(brief, 100, 0, 3);
  assert.equal(brief.armed, false);
  for (let time = 300; time <= 600; time += 100) brief(null, time);
  assert.equal(brief.armed, false);
});

test('static palms, single swipes and interrupted gestures do not trigger', () => {
  const still = waveGesture();
  for (let time = 0; time <= 1800; time += 100) still(palm(100 + (time % 300 === 0 ? 2 : 0)), time);

  const swipe = waveGesture();
  hold(swipe, 100, 0);
  [120, 150, 190, 220, 250, 280, 310].forEach((x, frame) => swipe(palm(x), 500 + frame * 100));

  const interrupted = waveGesture();
  hold(interrupted, 100, 0);
  let detected = false;
  [100, 120, 150, 190, 220].forEach((x, frame) => { detected = interrupted(palm(x), 500 + frame * 100) || detected; });
  [1000, 1100, 1200, 1300].forEach(time => { detected = interrupted(null, time) || detected; });
  [220, 190, 160, 130, 100].forEach((x, frame) => { detected = interrupted(palm(x), 1400 + frame * 100) || detected; });
  assert.equal(detected, false);
});

test('a brief dropped frame is tolerated and cooldown suppresses duplicate waves', () => {
  const detect = waveGesture();
  hold(detect, 100, 0);
  const first = wave(detect, 500);
  assert.ok(first !== undefined);

  hold(detect, 100, first + 100);
  assert.equal(wave(detect, first + 600), undefined);
  hold(detect, 100, first + 4700);
  assert.ok(wave(detect, first + 5200) !== undefined);

  const dropped = waveGesture();
  hold(dropped, 100, 0);
  let response;
  const positions = [100, 120, 150, 190, 220, 230, 200, 160, 120, null, 95, 90, 110, 145, 180, 220];
  positions.forEach((x, frame) => {
    const time = 500 + frame * 100;
    if (dropped(x === null ? null : palm(x), time)) response = time;
  });
  assert.ok(response !== undefined);
});


test('shorter waves trigger after the open-palm dwell without lowering the stable hand gate', () => {
  const detect = waveGesture();
  for (let time = 0; time <= 250; time += 50) detect(palm(100), time);
  assert.equal(detect.armed, true);

  let response;
  [100, 115, 130, 138, 130, 115, 100, 112, 128, 140].forEach((x, frame) => {
    const time = 300 + frame * 67;
    if (detect(palm(x), time)) response = time;
  });
  assert.ok(response !== undefined);
  assert.ok(response - 300 <= 1400);
});
