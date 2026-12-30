export const BREAK_RITUALS = [
  {
    id: 'breathe',
    label: '1 分钟慢呼吸',
    short: '慢呼吸',
    durationSec: 48,
    companionAction: 'breathe',
    summary: '4 秒吸气 · 2 秒轻停 · 6 秒呼气，跟着潮汐圆环做 4 轮。',
    doneLine: '呼吸慢下来了，脑子是不是清亮了一点？'
  },
  {
    id: 'water',
    label: '和小深喝口温水',
    short: '喝温水',
    durationSec: 12,
    companionAction: 'drink',
    summary: '起身或伸手喝两口温水，让喉咙和肩膀一起松一松。',
    doneLine: '补过水啦，等会回来继续会舒服很多。'
  },
  {
    id: 'horizon',
    label: '远眺海湾护眼',
    short: '远眺 20 秒',
    durationSec: 20,
    companionAction: 'lookOutside',
    summary: '把视线从屏幕移到窗外远处的灯塔与海平面，放松睫状肌 20 秒。',
    doneLine: '眼睛歇够 20 秒啦，远处海面今天很温柔。'
  }
];

export const BREATH_PHASES = [
  {id: 'inhale', label: '慢慢吸气', sec: 4},
  {id: 'hold', label: '轻轻停住', sec: 2},
  {id: 'exhale', label: '缓缓呼气', sec: 6}
];

const CYCLE_SEC = BREATH_PHASES.reduce((s, p) => s + p.sec, 0); // 12s per cycle

export function getBreakRitual(id) {
  return BREAK_RITUALS.find(r => r.id === id) ?? BREAK_RITUALS[0];
}

/**
 * Pure phase calculator for the 4-2-6 breathing circle so UI animation and tests
 * share identical timing math.
 */
export function computeBreathState(elapsedSec = 0) {
  const safe = Math.max(0, Number(elapsedSec) || 0);
  const cycleIndex = Math.floor(safe / CYCLE_SEC);
  const inCycle = safe % CYCLE_SEC;

  if (inCycle < 4) {
    const t = inCycle / 4;
    return {phase: 'inhale', label: '慢慢吸气', remainingInPhase: Math.ceil(4 - inCycle), scale: +(0.65 + 0.35 * t).toFixed(3), cycle: cycleIndex + 1};
  }
  if (inCycle < 6) {
    return {phase: 'hold', label: '轻轻停住', remainingInPhase: Math.ceil(6 - inCycle), scale: 1, cycle: cycleIndex + 1};
  }
  const t = (inCycle - 6) / 6;
  return {phase: 'exhale', label: '缓缓呼气', remainingInPhase: Math.ceil(12 - inCycle), scale: +(1 - 0.35 * t).toFixed(3), cycle: cycleIndex + 1};
}
