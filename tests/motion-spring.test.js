import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SpringDamper,
  analyzeVoiceFrame,
  breatheCurve,
  createEyeController,
  createFocusPresence,
  createSpeakingMotion,
  nodCurve,
  organicBreath,
  organicNoise,
  stretchCurve,
  typingRhythm
} from '../src/motion-spring.js';

test('SpringDamper converges smoothly without exploding even at low FPS (15Hz)', () => {
  const spring = new SpringDamper(0, {frequency: 6.2, damping: 0.84});
  let maxVal = 0;
  for (let i = 0; i < 60; i++) {
    const v = spring.step(1, 1 / 15);
    assert.ok(Number.isFinite(v));
    maxVal = Math.max(maxVal, v);
  }
  assert.ok(Math.abs(spring.value - 1) < 0.005, 'Spring should converge to target');
  assert.ok(maxVal > 1.0 && maxVal < 1.06, 'Underdamped spring (0.84) should show subtle organic overshoot');
});

test('organicBreath models asymmetric inhale/exhale and periodic gentle sighs', () => {
  const inhalePeak = organicBreath(4.35 * 0.36).chest;
  const restPause = organicBreath(4.35 * 0.94).chest;
  assert.ok(inhalePeak > 0.7);
  assert.ok(restPause < 0.05);

  const normalCycle = organicBreath(4.35 * 1.36).chest;
  const sighCycle = organicBreath(4.35 * 3.36).chest;
  assert.ok(sighCycle > normalCycle * 1.15);
  assert.ok(Math.abs(organicNoise(12.3, 1)) <= 1.01);
});

test('nodCurve, breatheCurve, and stretchCurve return bounded layered profiles', () => {
  assert.ok(nodCurve(0.5, 2.9) > 0.8);
  assert.ok(nodCurve(1.36, 2.9) > 0.35 && nodCurve(1.36, 2.9) < 0.7);
  assert.equal(nodCurve(3.0, 2.9), 0);

  const inhalePhase = breatheCurve(3.2, 7.6);
  const exhalePhase = breatheCurve(5.6, 7.6);
  assert.ok(inhalePhase.inhale > 0.85 && inhalePhase.eyes > 0.8);
  assert.ok(exhalePhase.exhale > 0.85);

  const peakStretch = stretchCurve(2.5, 5.6);
  assert.ok(peakStretch.raise > 0.9 && peakStretch.arch > 0.8 && peakStretch.fingers > 0.8);
});

test('typingRhythm alternates natural typing bursts with reflective pauses', () => {
  const bursting = typingRhythm(2.0);
  const thinking = typingRhythm(5.8);
  assert.ok(bursting.speed > 0.6 && bursting.thinking < 0.05);
  assert.ok(thinking.speed < 0.05 && thinking.thinking > 0.9);
});

test('createEyeController produces micro-saccades and supports double blinks', () => {
  const eye = createEyeController();
  // Deterministic rng returning 0.1 triggers double blink (< 0.22).
  let blinks = 0;
  let wasClosed = false;
  for (let i = 0; i <= 100; i++) {
    const t = 2.5 + i * 0.015;
    const state = eye.update(t, 0.015, true, () => 0.1);
    const closed = state.blink > 0.5;
    if (closed && !wasClosed) blinks++;
    wasClosed = closed;
  }
  assert.equal(blinks, 2, 'Should produce a natural double blink');
});

test('analyzeVoiceFrame gates silence and separates open vs rounded vowel formants', () => {
  const silence = new Uint8Array(256).fill(128);
  assert.deepEqual(analyzeVoiceFrame(silence, new Uint8Array(128), 48000), {open: 0, round: 0, active: false});

  const loud = new Uint8Array(256);
  for (let i = 0; i < loud.length; i++) loud[i] = Math.round(128 + 38 * Math.sin(i * 0.4));

  // Low-formant heavy ("ou" vowel) vs broad high-formant ("aa" vowel)
  const lowSpectrum = new Uint8Array(128);
  lowSpectrum.fill(220, 1, 6);
  lowSpectrum.fill(20, 7, 20);
  const resRound = analyzeVoiceFrame(loud, lowSpectrum, 48000);

  const highSpectrum = new Uint8Array(128);
  highSpectrum.fill(110, 1, 6);
  highSpectrum.fill(180, 7, 20);
  const resOpen = analyzeVoiceFrame(loud, highSpectrum, 48000);

  assert.equal(resRound.active, true);
  assert.ok(resRound.open > 0.3 && resOpen.open > 0.3);
  assert.ok(resRound.round > resOpen.round + 0.12, 'Low-formant energy should drive lip rounding');
});

test('createSpeakingMotion produces bounded nods, tilt, and onset/offset blinks', () => {
  const ctrl = createSpeakingMotion();
  let sawStartBlink = false;
  let maxNod = 0;
  for (let i = 0; i < 90; i++) {
    const now = i * (1 / 30);
    const open = i >= 10 && i < 65 ? (i % 18 < 4 ? 0.48 : 0.16) : 0;
    const state = ctrl.update({open, active: open > 0.05, dt: 1 / 30, now, enabled: true});
    if (i === 10 && state.shouldBlink) sawStartBlink = true;
    maxNod = Math.max(maxNod, state.nodPitch);
    assert.ok(Math.abs(state.tiltZ) < 0.08);
  }
  assert.equal(sawStartBlink, true);
  assert.ok(maxNod > 0.01 && maxNod < 0.07, 'Speaking nod should be expressive yet bounded');
});

test('createFocusPresence deepens focus and peeks near session end or when user is idle', () => {
  const ctrl = createFocusPresence();
  let nearEndPeak = 0;
  let sawNearEndReason = false;
  for (let i = 0; i < 120; i++) {
    const now = i * (1 / 30);
    const st = ctrl.update({
      now,
      dt: 1 / 30,
      enabled: true,
      busy: false,
      mode: 'focus',
      sessionId: 'sess-1',
      remainingSec: 90,
      totalSec: 1500,
      idleSec: 2
    });
    nearEndPeak = Math.max(nearEndPeak, st.peek);
    if (st.reason === 'nearEnd') sawNearEndReason = true;
  }
  assert.equal(sawNearEndReason, true);
  assert.ok(nearEndPeak > 0.75, 'Should smoothly peek toward user near session end');

  // After cooldown, long user stillness triggers a gentle idle peek.
  const idleCtrl = createFocusPresence();
  let idlePeak = 0;
  let sawEyeLeadFirst = false;
  for (let i = 0; i < 90; i++) {
    const now = 10 + i * (1 / 30);
    const st = idleCtrl.update({
      now,
      dt: 1 / 30,
      enabled: true,
      busy: false,
      mode: 'idle',
      idleSec: 80
    });
    if (st.eyeLead > 0.2 && st.peek < 0.15) sawEyeLeadFirst = true;
    idlePeak = Math.max(idlePeak, st.peek);
  }
  assert.equal(sawEyeLeadFirst, true, 'Eyes should lead the head during a peek glance');
  assert.ok(idlePeak > 0.75);
});
