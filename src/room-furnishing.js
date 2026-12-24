export const furnishingCatalog = [
  {type: 'book', label: '手账本', icon: 'book-open', asset: 'binder_notebook', omit: 'binder_notebook', size: .19},
  {type: 'plant', label: '桌面绿植', icon: 'sparkles', asset: 'potted_plant_04', omit: 'potted_plant_04_ground', size: .24},
  {type: 'clock', label: '书桌时钟', icon: 'clock-3', asset: 'alarm_clock_01', size: .11}
];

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
    position: [0.34, 0.784, -5.10],
    rotation: 2.85,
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
