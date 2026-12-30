export const ROOM_GROWTH_MILESTONES = [
  {
    id: 'lighthouse',
    day: 3,
    label: '夜湾灯塔亮起',
    shortLabel: '第 3 天 · 灯塔亮起',
    detail: '累计 3 个学习日后，黄昏与夜晚的远海灯塔会点亮暖灯并缓缓扫过光束。',
    sceneHint: '切到黄昏或夜晚即可看到远海灯塔光束'
  },
  {
    id: 'hydrangea',
    day: 6,
    label: '窗台绣球开花',
    shortLabel: '第 6 天 · 绣球开花',
    detail: '累计第 4 天冒出花蕾，第 6 天窗外花丛与窗台陶盆里的蓝紫绣球一起盛开。',
    sceneHint: '在花房共读视角看左侧窗台与窗外花丛'
  },
  {
    id: 'whale',
    day: 9,
    label: '远海鲸影跃出',
    shortLabel: '第 9 天 · 鲸跃海面',
    detail: '累计 9 个学习日后，安静专注时偶尔会有蓝鲸跃出远海并激起银色水花。',
    sceneHint: '眺望灯塔岛右侧的开阔海湾'
  }
];

export const GROWTH_PREVIEW_STEPS = [
  {days: null, label: '跟随真实进度'},
  {days: 0, label: '第 0 天'},
  {days: 3, label: '第 3 天 · 灯塔'},
  {days: 6, label: '第 6 天 · 绣球'},
  {days: 9, label: '第 9 天 · 鲸跃'}
];

export function normalizePreviewDays(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(9, Math.floor(n)));
}

export function computeHydrangeaBloom(days) {
  const d = Math.max(0, Math.floor(Number(days) || 0));
  if (d >= 6) return 1;
  if (d === 5) return 0.72;
  if (d === 4) return 0.38;
  return 0;
}

export function describeHydrangeaStage(days) {
  const d = Math.max(0, Math.floor(Number(days) || 0));
  if (d >= 6) return '窗台盛放';
  if (d === 5) return '花簇半开';
  if (d === 4) return '初绽花蕾';
  return '绿叶含苞';
}

/**
 * Computes the live 3D room growth state from cumulative effective study days,
 * with an optional non-destructive preview override for inspection/testing.
 */
export function computeRoomGrowth(totalStudyDays = 0, {previewDays = null} = {}) {
  const actualDays = Math.max(0, Math.floor(Number(totalStudyDays) || 0));
  const normalizedPreview = normalizePreviewDays(previewDays);
  const isPreview = normalizedPreview !== null;
  const effectiveDays = isPreview ? normalizedPreview : actualDays;

  const lighthouseLit = effectiveDays >= 3;
  const hydrangeaBloom = computeHydrangeaBloom(effectiveDays);
  const hydrangeaStageLabel = describeHydrangeaStage(effectiveDays);
  const whaleUnlocked = effectiveDays >= 9;

  const milestones = ROOM_GROWTH_MILESTONES.map(m => ({
    ...m,
    unlocked: effectiveDays >= m.day,
    actualUnlocked: actualDays >= m.day,
    remainingDays: Math.max(0, m.day - actualDays)
  }));

  const nextMilestone = milestones.find(m => !m.actualUnlocked) ?? null;

  return {
    actualDays,
    previewDays: normalizedPreview,
    isPreview,
    effectiveDays,
    lighthouseLit,
    hydrangeaBloom,
    hydrangeaStageLabel,
    whaleUnlocked,
    milestones,
    nextMilestone
  };
}

export function findNewlyUnlockedMilestones(prevDays = 0, nextDays = 0) {
  const prev = Math.max(0, Math.floor(Number(prevDays) || 0));
  const next = Math.max(0, Math.floor(Number(nextDays) || 0));
  if (next <= prev) return [];
  return ROOM_GROWTH_MILESTONES.filter(m => prev < m.day && next >= m.day);
}
