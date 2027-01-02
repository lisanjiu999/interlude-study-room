// Silent ambient life micro-behavior state machine for Xiaoshen:
// - Never pops up captions or audio, never interrupts deep flow
// - Reacts organically to live room stimuli (lightning flash, bay wonder sighting,
//   late-night fatigue after midnight, and quiet self-hydration during long focus)

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const smoothstep = (x, edge0, edge1) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};
const envelope = (t, start, peak, hold, end) =>
  smoothstep(t, start, peak) * (1 - smoothstep(t, hold, end));

const THUNDER_DURATION = 2.65;
const WONDER_DURATION = 5.2;
const DROWSY_DURATION = 4.9;

export function createAmbientLifeController({rng = Math.random} = {}) {
  // Active micro-reaction states
  let thunderAt = -100;
  let lastThunderTrigger = -100;
  let thunderBlinked = false;

  let wonderAt = -100;
  let lastWonderTrigger = -100;
  let wonderBlinked = false;

  let drowsyAt = -100;
  let nextDrowsyAt = 48 + rng() * 34;
  let drowsyWakeBlinked = false;

  // Silent self-hydration during long uninterrupted focus sessions
  let focusContinuousSec = 0;
  let nextSilentSipSec = 420 + rng() * 180; // 7-10 minutes into calm focus

  function notifyThunder(now) {
    if (now - lastThunderTrigger < 14) return false;
    lastThunderTrigger = now;
    thunderAt = now + 0.16; // Natural human reaction delay (~160ms)
    thunderBlinked = false;
    return true;
  }

  function notifyWonder(now) {
    if (now - lastWonderTrigger < 8) return false;
    lastWonderTrigger = now;
    wonderAt = now + 0.22;
    wonderBlinked = false;
    return true;
  }

  function update({
    now = 0,
    dt = 0,
    enabled = true,
    busy = false,
    mode = 'idle',
    isLateNight = false,
    canSilentSip = false
  } = {}) {
    if (!enabled) {
      return {
        windowLook: 0,
        headPitch: 0,
        headTilt: 0,
        eyeX: 0,
        eyeY: 0,
        eyelid: 0,
        smile: 0,
        browLift: 0,
        shoulderDrop: 0,
        shouldBlink: false,
        requestSilentSip: false,
        activeKind: null
      };
    }

    let shouldBlink = false;
    let requestSilentSip = false;

    // 1. Thunder reflex glance toward window (short, alert, then calmly settles)
    const thunderAge = now - thunderAt;
    let thunderW = 0;
    if (!busy && thunderAge >= 0 && thunderAge < THUNDER_DURATION) {
      thunderW = envelope(thunderAge, 0, 0.24, 1.45, THUNDER_DURATION);
      if (!thunderBlinked && thunderAge >= 0.02) {
        thunderBlinked = true;
        shouldBlink = true;
      }
    }

    // 2. Bay wonder admiring gaze + quiet gentle smile
    const wonderAge = now - wonderAt;
    let wonderW = 0;
    if (!busy && wonderAge >= 0 && wonderAge < WONDER_DURATION) {
      wonderW = envelope(wonderAge, 0, 0.65, 3.65, WONDER_DURATION);
      if (!wonderBlinked && wonderAge >= 0.05) {
        wonderBlinked = true;
        shouldBlink = true;
      }
    }

    // 3. Late-night gentle drowsiness (00:00 - 05:00 or midnight slot while calm)
    if (isLateNight && !busy && thunderW < 0.05 && wonderW < 0.05 && now >= nextDrowsyAt) {
      drowsyAt = now;
      drowsyWakeBlinked = false;
      nextDrowsyAt = now + 56 + rng() * 38;
    }
    const drowsyAge = now - drowsyAt;
    let drowsyW = 0;
    let drowsyNod = 0;
    if (!busy && isLateNight && drowsyAge >= 0 && drowsyAge < DROWSY_DURATION) {
      drowsyW = envelope(drowsyAge, 0, 1.15, 3.15, DROWSY_DURATION);
      // Soft heavy-lidded dip followed by a gentle perk-up nod
      const dip = envelope(drowsyAge, 0.55, 1.95, 2.75, 3.85);
      const wake = envelope(drowsyAge, 3.55, 4.05, 4.2, DROWSY_DURATION);
      drowsyNod = dip * 0.095 - wake * 0.032;
      if (!drowsyWakeBlinked && drowsyAge >= 3.65) {
        drowsyWakeBlinked = true;
        shouldBlink = true;
      }
    }

    // 4. Silent self-hydration during long calm focus sessions
    if (mode === 'focus' && !busy && canSilentSip) {
      focusContinuousSec += Math.max(0, dt);
      if (focusContinuousSec >= nextSilentSipSec) {
        requestSilentSip = true;
        focusContinuousSec = 0;
        nextSilentSipSec = 460 + rng() * 200;
      }
    } else if (mode !== 'focus') {
      focusContinuousSec = 0;
    }

    const windowLook = clamp(Math.max(thunderW * 0.85, wonderW * 0.92), 0, 1);
    const headPitch = clamp(-thunderW * 0.075 - wonderW * 0.045 + drowsyNod, -0.12, 0.14);
    const headTilt = clamp(-thunderW * 0.035 + wonderW * 0.055 + drowsyW * 0.042, -0.1, 0.1);
    const eyeX = clamp(thunderW * 0.52 + wonderW * 0.48, -0.8, 0.8);
    const eyeY = clamp(-thunderW * 0.36 - wonderW * 0.24 + drowsyW * 0.22, -0.6, 0.4);
    const eyelid = clamp(drowsyW * 0.58, 0, 0.62);
    const smile = clamp(wonderW * 0.34, 0, 0.4);
    const browLift = clamp(thunderW * 0.35 + wonderW * 0.22, 0, 0.45);
    const shoulderDrop = clamp(drowsyW * 0.022, 0, 0.03);

    const activeKind = thunderW > 0.02
      ? 'thunder-glance'
      : wonderW > 0.02
        ? 'wonder-gaze'
        : drowsyW > 0.02
          ? 'late-night-drowsy'
          : null;

    return {
      windowLook,
      headPitch,
      headTilt,
      eyeX,
      eyeY,
      eyelid,
      smile,
      browLift,
      shoulderDrop,
      shouldBlink,
      requestSilentSip,
      activeKind
    };
  }

  function reset(now = 0) {
    thunderAt = -100;
    lastThunderTrigger = -100;
    thunderBlinked = false;
    wonderAt = -100;
    lastWonderTrigger = -100;
    wonderBlinked = false;
    drowsyAt = -100;
    nextDrowsyAt = now + 48 + rng() * 34;
    drowsyWakeBlinked = false;
    focusContinuousSec = 0;
  }

  return {
    notifyThunder,
    notifyWonder,
    update,
    reset
  };
}
