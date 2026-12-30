export const furnishingCatalog = [
  {type: 'book', label: '手账本', icon: 'book-open', asset: 'binder_notebook', omit: 'binder_notebook', size: .19, unlockDays: 0},
  {type: 'plant', label: '桌面绿植', icon: 'sparkles', asset: 'potted_plant_04', omit: 'potted_plant_04_ground', size: .24, unlockDays: 0},
  {type: 'clock', label: '书桌时钟', icon: 'clock-3', asset: 'alarm_clock_01', size: .11, unlockDays: 0},
  {type: 'keepsake-cup', label: '鲸鱼瓷杯摆件', icon: 'coffee', procedural: 'keepsake-cup', size: .10, keepsake: true, unlockDays: 0},
  {type: 'keepsake-chime', label: '黄铜风铃摆件', icon: 'wind', procedural: 'keepsake-chime', size: .17, keepsake: true, unlockDays: 1},
  {type: 'keepsake-lighthouse', label: '微缩灯塔模型', icon: 'sparkles', procedural: 'keepsake-lighthouse', size: .18, keepsake: true, unlockDays: 3},
  {type: 'keepsake-hydrangea', label: '干花绣球相框', icon: 'book-marked', procedural: 'keepsake-hydrangea', size: .15, keepsake: true, unlockDays: 6}
];

export function isFurnishingUnlocked(item, effectiveDays = 0) {
  if (!item) return false;
  const req = Math.max(0, Number(item.unlockDays) || 0);
  return Math.max(0, Math.floor(Number(effectiveDays) || 0)) >= req;
}

// Curated tabletop slots sampled from room.geometry so props always sit flush
// with the Cycles furniture without clipping or BVH raycast editors.
export const decorSlots = [
  {
    id: 'sofa-table',
    label: '沙发边桌',
    seat: 'sofa',
    hint: '沙发共读视角可见',
    position: [-0.42, 0.569, -1.16],
    rotation: 0.45,
    scale: 1
  },
  {
    id: 'shelf-top',
    label: '书柜台面',
    seat: 'both',
    hint: '两个座位都能看到',
    position: [0.20, 0.892, -3.48],
    rotation: 0.22,
    scale: 1.06
  },
  {
    id: 'desk-corner',
    label: '书桌一角',
    seat: 'computer',
    hint: '书桌自习视角可见',
    position: [0.06, 0.784, -5.36],
    rotation: 2.35,
    scale: 1
  }
];

const validTypes = new Set(furnishingCatalog.map(item => item.type));

export function defaultDecor(slots = decorSlots) {
  return Object.fromEntries(slots.map(slot => [slot.id, null]));
}

export function validateDecor(raw, slots = decorSlots) {
  const next = defaultDecor(slots);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return next;
  for (const slot of slots) {
    const value = raw[slot.id];
    next[slot.id] = typeof value === 'string' && validTypes.has(value) ? value : null;
  }
  return next;
}

export function resolveDecorItems(values, slots = decorSlots) {
  const validated = validateDecor(values, slots);
  const items = [];
  for (const slot of slots) {
    const type = validated[slot.id];
    if (!type) continue;
    const rotation = type === 'clock' ? slot.rotation + Math.PI / 2 : slot.rotation;
    items.push({
      id: slot.id,
      type,
      x: slot.position[0],
      y: slot.position[1],
      z: slot.position[2],
      rotation,
      scale: slot.scale
    });
  }
  return items;
}
