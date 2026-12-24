// Game-industry procedural character animation primitives:
// - Analytical second-order spring-damper (C1 continuous, optional soft overshoot)
// - Asymmetric human breathing cycle with periodic gentle sighs
// - Non-harmonic multi-octave micro-sway (avoids robotic sine periodicity)
// - Valve/Naughty-Dog style eye saccade & double-blink controller
// - Layered organic gesture envelopes (nod, breathe, stretch, burst-pause typing)

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const smoothstep = (x, edge0, edge1) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};
const envelope = (t, start, peak, hold, end) => smoothstep(t, start, peak) * (1 - smoothstep(t, hold, end));

export class SpringDamper {
  constructor(initial = 0, {frequency = 6.5, damping = 0.88} = {}) {
    this.value = initial;
    this.velocity = 0;
    this.frequency = frequency; // rad/s natural angular frequency
    this.damping = damping;     // 1.0 = critically damped, <1 = subtle organic settling
  }

  reset(value = 0) {
    this.value = value;
    this.velocity = 0;
  }

  step(target, dt) {
    if (dt <= 0) return this.value;
    const clampedDt = Math.min(dt, 0.1);
    // Semi-implicit Euler in small substeps stays unconditionally stable even at 15 FPS.
    const steps = clampedDt > 0.025 ? Math.ceil(clampedDt / 0.016) : 1;
    const h = clampedDt / steps;
    const w = this.frequency;
    const z = this.damping;
    for (let i = 0; i < steps; i++) {
      const accel = (target - this.value) * (w * w) - 2 * z * w * this.velocity;
      this.velocity += accel * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }
}

// Non-harmonic golden-ratio 1D noise in [-1, 1] for organic posture drift.
export function organicNoise(t, seed = 0) {
  const x = t + seed * 13.37;
  return (
    0.52 * Math.sin(x * 0.41 + 0.3) +
    0.31 * Math.sin(x * 0.663 + 1.9) +
    0.17 * Math.sin(x * 1.114 + 4.1)
  );
}

// Asymmetric human respiration: ~38% inhale, ~48% exhale, ~14% restful pause,
// plus a subtle deeper breath every ~5 cycles. Returns [0, ~1.25] and chest/shoulder phase.
export function organicBreath(t) {
  const period = 4.35;
  const cycleIndex = Math.floor(t / period);
  const phase = ((t % period) + period) % period / period;
  const inhale = smoothstep(phase, 0.02, 0.38);
  const exhale = 1 - smoothstep(phase, 0.38, 0.86);
  const base = inhale * exhale;
  // Every 5th cycle is a slightly deeper, relaxing sigh.
  const sigh = (cycleIndex % 5 === 3) ? 0.28 : 0;
  const chest = base * (1 + sigh);
  // Clavicles/shoulders follow chest expansion with slight lag.
  const shoulder = smoothstep(phase, 0.08, 0.44) * (1 - smoothstep(phase, 0.44, 0.88)) * (1 + sigh * 0.8);
  return {chest, shoulder, centered: chest * 2 - 0.85};
}

// Primary + soft secondary nod (replaces robotic continuous sine oscillation).
export function nodCurve(t, dur) {
  if (t <= 0 || t >= dur) return 0;
  const first = envelope(t, 0.14, 0.44, 0.56, 1.02) * 1.0;
  const second = envelope(t, 1.04, 1.32, 1.40, 1.88) * 0.52;
  const settle = -envelope(t, 1.88, 2.15, 2.25, dur) * 0.08;
  return first + second + settle;
}

// Deep restorative breathing: 3.4s smooth inhale -> 0.5s hold -> 3.2s slow shoulder-drop exhale.
export function breatheCurve(t, dur) {
  if (t <= 0 || t >= dur) return {inhale: 0, exhale: 0, eyes: 0};
  const inhale = smoothstep(t, 0.35, 3.35) * (1 - smoothstep(t, 3.85, 6.75));
  const exhale = envelope(t, 3.85, 5.4, 6.1, dur - 0.15);
  const eyes = envelope(t, 0.45, 1.45, dur - 1.55, dur - 0.35);
  return {inhale, exhale, eyes};
}

// Three-phase stretch: raise -> peak chest arch & gentle side twist -> relaxed exhale drop.
export function stretchCurve(t, dur) {
  if (t <= 0 || t >= dur) return {raise: 0, arch: 0, twist: 0, fingers: 0};
  const raise = envelope(t, 0.25, 1.45, dur - 1.45, dur - 0.22);
  const arch = envelope(t, 1.15, 2.05, dur - 1.95, dur - 0.85);
  const twist = Math.sin((t - 1.4) * 1.65) * envelope(t, 1.35, 2.05, dur - 1.95, dur - 1.15);
  const fingers = envelope(t, 0.9, 1.75, dur - 1.8, dur - 0.75);
  return {raise, arch, twist, fingers};
}

// Burst-pause-think rhythm for natural note-taking at the laptop.
export function typingRhythm(t) {
  const period = 13.5;
  const phase = ((t % period) + period) % period;
  // Two natural typing bursts separated by a brief reflection pause.
  const pauseA = envelope(phase, 4.6, 5.1, 6.7, 7.2);
  const pauseB = envelope(phase, 11.1, 11.6, 12.6, 13.1);
  const thinking = Math.max(pauseA, pauseB * 0.72);
  const cadence = 0.88 + 0.24 * Math.sin(t * 0.73 + Math.sin(t * 0.29));
  const speed = clamp((1 - thinking) * cadence, 0, 1.15);
  // Small affirmative head dip right as she finishes a thought and resumes typing.
  const resumeNod = envelope(phase, 6.8, 7.1, 7.2, 7.65);
  return {speed, thinking, resumeNod};
}

// Micro-saccade & natural double-blink controller (Valve / Naughty Dog style).
export function createEyeController() {
  let nextBlink = 2.6;
  let blinkAt = -1;
  let doubleBlinkQueued = false;

  let nextSaccade = 0.9;
  let targetX = 0;
  let targetY = 0;
  let currentX = 0;
  let currentY = 0;

  function triggerBlink(now) {
    if (now - blinkAt < 0.35) return;
    blinkAt = now;
    nextBlink = now + 2.6 + Math.random() * 4.2;
  }

  function update(now, dt, enabled, rng = Math.random) {
    if (!enabled) {
      return {blink: 0, saccadeX: 0, saccadeY: 0};
    }

    if (now >= nextBlink) {
      blinkAt = now;
      if (!doubleBlinkQueued && rng() < 0.22) {
        doubleBlinkQueued = true;
        nextBlink = now + 0.28;
      } else {
        doubleBlinkQueued = false;
        nextBlink = now + 2.5 + rng() * 4.3;
      }
    }

    // Fast closing (65ms), gentle natural opening (145ms).
    const blinkAge = now - blinkAt;
    const blink = blinkAge >= 0 && blinkAge < 0.23
      ? smoothstep(blinkAge, 0, 0.065) * (1 - smoothstep(blinkAge, 0.085, 0.225))
      : 0;

    // Micro-saccades: jump rapidly to a new micro fixation every 0.65 - 2.3s.
    if (now >= nextSaccade) {
      targetX = (rng() * 2 - 1) * 0.16;
      targetY = (rng() * 2 - 1) * 0.09;
      nextSaccade = now + 0.65 + rng() * 1.65;
    }
    const saccadeRate = dt > 0 ? 1 - Math.exp(-32 * dt) : 1;
    currentX += (targetX - currentX) * saccadeRate;
    currentY += (targetY - currentY) * saccadeRate;

    return {blink, saccadeX: currentX, saccadeY: currentY};
  }

  function reset(now = 0) {
    nextBlink = now + 2.6;
    blinkAt = -1;
    doubleBlinkQueued = false;
    nextSaccade = now + 0.9;
    targetX = targetY = currentX = currentY = 0;
  }

  return {update, triggerBlink, reset};
}

// Two-band formant analyzer: converts Web Audio AnalyserNode time + frequency frames
// into expressive jaw opening (`open` -> OD_aa) and lip rounding (`round` -> OD_ou).
export function analyzeVoiceFrame(samples, spectrum, sampleRate = 48000) {
  if (!samples?.length) return {open: 0, round: 0, active: false};
  let power = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = (samples[i] - 128) / 128;
    power += v * v;
  }
  const rms = Math.sqrt(power / samples.length);
  if (rms < 0.016) return {open: 0, round: 0, active: false};

  const open = clamp(Math.pow((rms - 0.014) * 3.8, 0.78), 0, 0.78);
  let round = 0;
  if (spectrum?.length) {
    const hzPerBin = sampleRate / (spectrum.length * 2);
    const lowStart = Math.max(1, Math.floor(240 / hzPerBin));
    const lowEnd = Math.min(spectrum.length - 1, Math.ceil(950 / hzPerBin));
    const highStart = Math.min(spectrum.length - 1, Math.floor(1100 / hzPerBin));
    const highEnd = Math.min(spectrum.length - 1, Math.ceil(3400 / hzPerBin));
    let lowSum = 0;
    let lowCount = 0;
    for (let i = lowStart; i <= lowEnd; i++) { lowSum += spectrum[i]; lowCount++; }
    let highSum = 0;
    let highCount = 0;
    for (let i = highStart; i <= highEnd; i++) { highSum += spectrum[i]; highCount++; }
    const lowAvg = lowCount ? lowSum / lowCount : 0;
    const highAvg = highCount ? highSum / highCount : 0;
    const ratio = lowAvg / (lowAvg + highAvg + 1e-4);
    // Low-formant heavy vowels (o, u, ao, ou) push lip rounding smoothly.
    round = clamp(smoothstep(ratio, 0.56, 0.84) * open * 0.78, 0, 0.56);
  }
  return {open, round, active: true};
}

// Conversational speaking micro-motions synced to live audio envelope:
// subtle rhythmic emphasis nods, soft head tilt, brow lifts, and phrase-boundary blinks.
export function createSpeakingMotion() {
  const nodSpring = new SpringDamper(0, {frequency: 8.5, damping: 0.78});
  const tiltSpring = new SpringDamper(0, {frequency: 4.4, damping: 0.86});
  const browSpring = new SpringDamper(0, {frequency: 7.0, damping: 0.88});
  let presence = 0;
  let prevOpen = 0;
  let lastBeatAt = -10;
  let speakStartAt = -10;
  let wasActive = false;
  let beatPolarity = 1;
  let nodPulseUntil = -1;

  function update({open = 0, active = false, dt = 0, now = 0, enabled = true} = {}) {
    const isTalking = enabled && (active || open > 0.045);
    const rate = isTalking ? 14 : 5.5;
    const alpha = dt > 0 ? 1 - Math.exp(-rate * dt) : 1;
    presence += ((isTalking ? 1 : 0) - presence) * alpha;

    let shouldBlink = false;
    if (isTalking && !wasActive) {
      speakStartAt = now;
      shouldBlink = true;
    } else if (!isTalking && wasActive && now - speakStartAt > 1.1) {
      shouldBlink = true;
    }
    wasActive = isTalking;

    // Detect accented syllable onset to drive a subtle downward conversational nod.
    if (isTalking && open > 0.17 && open - prevOpen > 0.035 && now - lastBeatAt > 0.42) {
      lastBeatAt = now;
      nodPulseUntil = now + 0.24;
      beatPolarity = -beatPolarity;
    }
    prevOpen = open;

    const nodTarget = isTalking && now < nodPulseUntil ? clamp(open * 0.11, 0.018, 0.058) : 0;
    const tiltTarget = isTalking ? (0.028 * beatPolarity + 0.016 * Math.sin(now * 1.35)) * presence : 0;
    const browTarget = isTalking ? clamp(open * 0.42, 0, 0.28) : 0;

    const nodPitch = nodSpring.step(nodTarget, dt);
    const tiltZ = tiltSpring.step(tiltTarget, dt);
    const browLift = browSpring.step(browTarget, dt);
    const yawY = isTalking ? Math.sin(now * 0.92 + 0.4) * 0.026 * presence : 0;

    return {presence, nodPitch, tiltZ, yawY, browLift, shouldBlink};
  }

  function reset() {
    nodSpring.reset(0);
    tiltSpring.reset(0);
    browSpring.reset(0);
    presence = 0;
    prevOpen = 0;
    lastBeatAt = -10;
    speakStartAt = -10;
    wasActive = false;
    beatPolarity = 1;
    nodPulseUntil = -1;
  }

  return {update, reset};
}

// Focus-state posture & subtle "peek at you" glance controller:
// - Ramps calm deep-focus absorption during active focus sessions.
// - Quietly peeks up at the user when a timed focus session is nearly done (~2 min left)
//   or after the user has been still for a while (~75s), with eye-lead and natural blinks.
export function createFocusPresence() {
  const peekSpring = new SpringDamper(0, {frequency: 5.2, damping: 0.86});
  let focusDepth = 0;
  let breakCalm = 0;
  let peekStart = -20;
  let peekDuration = 0;
  let peekReason = '';
  let lastPeekEnded = -120;
  let nearEndPeekedSession = '';

  function update({
    now = 0,
    dt = 0,
    enabled = true,
    busy = false,
    mode = 'idle',
    sessionId = '',
    remainingSec = Infinity,
    totalSec = 0,
    idleSec = 0
  } = {}) {
    const focusTarget = mode === 'focus' ? 1 : 0;
    const breakTarget = mode === 'break' ? 1 : 0;
    const blend = dt > 0 ? 1 - Math.exp(-2.8 * dt) : 1;
    focusDepth += (focusTarget - focusDepth) * blend;
    breakCalm += (breakTarget - breakCalm) * blend;

    let shouldBlink = false;
    const activeElapsed = now - peekStart;
    const peekRunning = peekDuration > 0 && activeElapsed >= 0 && activeElapsed < peekDuration;

    if (peekRunning && (busy || !enabled)) {
      peekDuration = 0;
      peekReason = '';
      lastPeekEnded = now;
    } else if (peekDuration > 0 && activeElapsed >= peekDuration) {
      peekDuration = 0;
      peekReason = '';
      lastPeekEnded = now;
      shouldBlink = true;
    } else if (!peekRunning && enabled && !busy) {
      const wantNearEnd = mode === 'focus'
        && sessionId
        && sessionId !== nearEndPeekedSession
        && totalSec >= 300
        && remainingSec > 15
        && remainingSec <= 120;
      const wantIdlePeek = idleSec >= 75 && (now - lastPeekEnded) >= 110;

      if (wantNearEnd) {
        nearEndPeekedSession = sessionId;
        peekStart = now;
        peekDuration = 2.65;
        peekReason = 'nearEnd';
        shouldBlink = true;
      } else if (wantIdlePeek) {
        peekStart = now;
        peekDuration = 2.85;
        peekReason = 'idle';
        shouldBlink = true;
      }
    }

    const elapsed = now - peekStart;
    const rawPeek = peekDuration > 0 && elapsed >= 0 && elapsed < peekDuration
      ? envelope(elapsed, 0.14, 0.62, peekDuration - 0.68, peekDuration - 0.10)
      : 0;
    // Eyes glance slightly before the head turns, and glance back slightly earlier.
    const eyeLead = peekDuration > 0 && elapsed >= 0 && elapsed < peekDuration
      ? envelope(elapsed, 0.02, 0.24, peekDuration - 0.55, peekDuration - 0.06)
      : 0;
    const peek = peekSpring.step(rawPeek, dt);
    const smile = peek * (peekReason === 'nearEnd' ? 0.22 : 0.15) + breakCalm * 0.07;

    return {
      focusDepth,
      breakCalm,
      peek,
      eyeLead,
      smile,
      reason: peekDuration > 0 ? peekReason : '',
      shouldBlink
    };
  }

  function reset() {
    peekSpring.reset(0);
    focusDepth = 0;
    breakCalm = 0;
    peekStart = -20;
    peekDuration = 0;
    peekReason = '';
    lastPeekEnded = -120;
    nearEndPeekedSession = '';
  }

  return {update, reset};
}
