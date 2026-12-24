import {decorSlots as defaultDecorSlots} from '../room-furnishing.js';

export const DEFAULT_ROOM_PACK = {
  version: 1,
  id: 'after-rain-study',
  title: '间奏 · 雨后书房',
  subtitle: '雨后的河畔书房',
  assets: {
    seatsConfig: '/scene/seats.json',
    depthMesh: '/scene/room.geometry',
    companion: '/scene/companion.glb',
    seatLight: '/scene/seat-light.json',
    platePrefix: '/scene/'
  },
  seats: {
    sofa: {
      label: '沙发共读',
      switchHint: '去书桌',
      swapTitle: '换到电脑椅',
      partnerDesc: '她在窗边的沙发上读书。',
      lightCenter: [-0.48, 0.65, -1.62],
      anchors: {
        seat: [0.22, 1.34, -4.5],
        journal: [-0.59, 0.63, -1.02]
      },
      lampPools: {
        lampA: [0.501, 0.76, 0.466, 0.48],
        lampB: [0.807, 0.644, 0.84, 0.56]
      }
    },
    computer: {
      label: '书桌自习',
      switchHint: '去沙发',
      swapTitle: '换到阅读沙发',
      partnerDesc: '她在电脑前整理笔记。',
      lightCenter: [-0.19, 0.73, -4.76],
      anchors: {
        seat: [-0.53, 0.94, -1.74],
        journal: [0.6, 0.82, -5.12]
      },
      lampPools: {
        lampA: [0.72, 0.542, 0.58, 0.31],
        lampB: [0.02, 0.74, 0.05, 0.5]
      }
    }
  },
  lighting: {
    deskLamp: {
      position: [-0.84, 1.18, -5.25],
      target: [-0.22, 0.8, -5.08],
      dayIntensity: 0.45,
      nightIntensity: 4.0
    },
    readingLamp: {
      dayIntensity: 1.25,
      nightIntensity: 4.4
    }
  },
  decorSlots: defaultDecorSlots
};

const isVec = (v, len) => Array.isArray(v) && v.length === len && v.every(Number.isFinite);
const safeStr = (v, fallback) => typeof v === 'string' && v.trim() ? v.trim() : fallback;
const safeNum = (v, fallback) => Number.isFinite(v) ? v : fallback;

function mergeSeat(rawSeat, fallback) {
  if (!rawSeat || typeof rawSeat !== 'object') return structuredClone(fallback);
  return {
    label: safeStr(rawSeat.label, fallback.label),
    switchHint: safeStr(rawSeat.switchHint, fallback.switchHint),
    swapTitle: safeStr(rawSeat.swapTitle, fallback.swapTitle),
    partnerDesc: safeStr(rawSeat.partnerDesc, fallback.partnerDesc),
    lightCenter: isVec(rawSeat.lightCenter, 3) ? [...rawSeat.lightCenter] : [...fallback.lightCenter],
    anchors: {
      seat: isVec(rawSeat.anchors?.seat, 3) ? [...rawSeat.anchors.seat] : [...fallback.anchors.seat],
      journal: isVec(rawSeat.anchors?.journal, 3) ? [...rawSeat.anchors.journal] : [...fallback.anchors.journal]
    },
    lampPools: {
      lampA: isVec(rawSeat.lampPools?.lampA, 4) ? [...rawSeat.lampPools.lampA] : [...fallback.lampPools.lampA],
      lampB: isVec(rawSeat.lampPools?.lampB, 4) ? [...rawSeat.lampPools.lampB] : [...fallback.lampPools.lampB]
    }
  };
}

export function validateRoomPack(raw) {
  if (!raw || typeof raw !== 'object') return structuredClone(DEFAULT_ROOM_PACK);
  const assets = raw.assets && typeof raw.assets === 'object' ? raw.assets : {};
  const lighting = raw.lighting && typeof raw.lighting === 'object' ? raw.lighting : {};
  const desk = lighting.deskLamp && typeof lighting.deskLamp === 'object' ? lighting.deskLamp : {};
  const reading = lighting.readingLamp && typeof lighting.readingLamp === 'object' ? lighting.readingLamp : {};

  const validSlots = Array.isArray(raw.decorSlots)
    ? raw.decorSlots.filter(slot =>
      slot && typeof slot.id === 'string' && slot.id &&
      typeof slot.label === 'string' && isVec(slot.position, 3) &&
      Number.isFinite(slot.rotation) && Number.isFinite(slot.scale)
    ).map(slot => ({
      id: slot.id,
      label: slot.label,
      seat: slot.seat === 'sofa' || slot.seat === 'computer' ? slot.seat : 'both',
      hint: safeStr(slot.hint, ''),
      position: [...slot.position],
      rotation: slot.rotation,
      scale: slot.scale
    }))
    : [];

  return {
    version: Number.isInteger(raw.version) ? raw.version : DEFAULT_ROOM_PACK.version,
    id: safeStr(raw.id, DEFAULT_ROOM_PACK.id),
    title: safeStr(raw.title, DEFAULT_ROOM_PACK.title),
    subtitle: safeStr(raw.subtitle, DEFAULT_ROOM_PACK.subtitle),
    assets: {
      seatsConfig: safeStr(assets.seatsConfig, DEFAULT_ROOM_PACK.assets.seatsConfig),
      depthMesh: safeStr(assets.depthMesh, DEFAULT_ROOM_PACK.assets.depthMesh),
      companion: safeStr(assets.companion, DEFAULT_ROOM_PACK.assets.companion),
      seatLight: safeStr(assets.seatLight, DEFAULT_ROOM_PACK.assets.seatLight),
      platePrefix: safeStr(assets.platePrefix, DEFAULT_ROOM_PACK.assets.platePrefix)
    },
    seats: {
      sofa: mergeSeat(raw.seats?.sofa, DEFAULT_ROOM_PACK.seats.sofa),
      computer: mergeSeat(raw.seats?.computer, DEFAULT_ROOM_PACK.seats.computer)
    },
    lighting: {
      deskLamp: {
        position: isVec(desk.position, 3) ? [...desk.position] : [...DEFAULT_ROOM_PACK.lighting.deskLamp.position],
        target: isVec(desk.target, 3) ? [...desk.target] : [...DEFAULT_ROOM_PACK.lighting.deskLamp.target],
        dayIntensity: safeNum(desk.dayIntensity, DEFAULT_ROOM_PACK.lighting.deskLamp.dayIntensity),
        nightIntensity: safeNum(desk.nightIntensity, DEFAULT_ROOM_PACK.lighting.deskLamp.nightIntensity)
      },
      readingLamp: {
        dayIntensity: safeNum(reading.dayIntensity, DEFAULT_ROOM_PACK.lighting.readingLamp.dayIntensity),
        nightIntensity: safeNum(reading.nightIntensity, DEFAULT_ROOM_PACK.lighting.readingLamp.nightIntensity)
      }
    },
    decorSlots: validSlots.length ? validSlots : structuredClone(DEFAULT_ROOM_PACK.decorSlots)
  };
}

export function plateUrl(pack, seat, empty = false) {
  const prefix = pack?.assets?.platePrefix ?? '/scene/';
  return `${prefix}${seat}${empty ? '-empty' : ''}.webp`;
}

export async function loadRoomPack(url = '/scene/room-pack.json') {
  try {
    const response = await fetch(url);
    if (!response.ok) return structuredClone(DEFAULT_ROOM_PACK);
    return validateRoomPack(await response.json());
  } catch {
    return structuredClone(DEFAULT_ROOM_PACK);
  }
}
