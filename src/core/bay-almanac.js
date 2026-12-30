import {dayKey} from '../journal-review.js';

export const BAY_WONDERS = [
  {
    id: 'gulls',
    label: '海鸥掠晴空',
    shortLabel: '海鸥群',
    rarity: '常见',
    hint: '晴空、多云或清晨专注时，常有海鸥结伴掠过窗外',
    flavor: '几只白翅海鸥借着海风低低滑过花房窗前，像替你翻过新的一页。'
  },
  {
    id: 'rainbow',
    label: '雨后海湾彩虹',
    shortLabel: '海湾彩虹',
    rarity: '稀有',
    hint: '细雨、薄雾或午后专注时，远海天际会架起淡彩虹弧',
    flavor: '一道清透的七彩虹弧悄悄跨过灯塔岛上空，连海面都泛起柔和的微光。'
  },
  {
    id: 'whale',
    label: '远海跃鲸',
    shortLabel: '蓝鲸跃海',
    rarity: '珍稀',
    hint: '深度专注时偶遇，累计第 9 个学习日后常驻海湾',
    flavor: '远海忽然扬起银白色水花，一头安静的蓝鲸跃出水面又温柔沉回深蓝。'
  }
];

const WONDER_BY_ID = new Map(BAY_WONDERS.map(w => [w.id, w]));

export const DEFAULT_BAY_ALMANAC = Object.freeze({
  entries: {}
});

function cleanText(val, max = 60) {
  if (typeof val !== 'string') return '';
  return val.replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
}

export function normalizeBayAlmanac(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawEntries = src.entries && typeof src.entries === 'object' ? src.entries : {};
  const entries = {};

  for (const def of BAY_WONDERS) {
    const item = rawEntries[def.id];
    if (!item || typeof item !== 'object') continue;
    const count = Math.max(0, Math.floor(Number(item.count) || 0));
    if (count <= 0) continue;
    entries[def.id] = {
      id: def.id,
      count,
      firstSeenDate: cleanText(String(item.firstSeenDate || ''), 16),
      lastSeenDate: cleanText(String(item.lastSeenDate || ''), 16),
      weatherLabel: cleanText(String(item.weatherLabel || '晴空'), 16),
      slotLabel: cleanText(String(item.slotLabel || '午后'), 16),
      studyNote: cleanText(String(item.studyNote || ''), 60)
    };
  }
  return {entries};
}

export function recordBayWonder(almanac, wonderId, {
  now = new Date(),
  weatherLabel = '晴空',
  slotLabel = '午后',
  studyNote = ''
} = {}) {
  if (!WONDER_BY_ID.has(wonderId)) return {almanac: normalizeBayAlmanac(almanac), isFirstDiscovery: false};
  const current = normalizeBayAlmanac(almanac);
  const today = dayKey(now);
  const prev = current.entries[wonderId];
  const isFirstDiscovery = !prev;

  const nextEntry = {
    id: wonderId,
    count: (prev?.count || 0) + 1,
    firstSeenDate: prev?.firstSeenDate || today,
    lastSeenDate: today,
    weatherLabel: cleanText(weatherLabel, 16) || '晴空',
    slotLabel: cleanText(slotLabel, 16) || '午后',
    studyNote: cleanText(studyNote, 60) || prev?.studyNote || ''
  };

  return {
    isFirstDiscovery,
    wonder: WONDER_BY_ID.get(wonderId),
    entry: nextEntry,
    almanac: {
      entries: {
        ...current.entries,
        [wonderId]: nextEntry
      }
    }
  };
}

export function summarizeBayAlmanac(almanac) {
  const norm = normalizeBayAlmanac(almanac);
  const items = BAY_WONDERS.map(def => {
    const entry = norm.entries[def.id] ?? null;
    return {
      ...def,
      discovered: Boolean(entry),
      count: entry?.count ?? 0,
      firstSeenDate: entry?.firstSeenDate ?? '',
      lastSeenDate: entry?.lastSeenDate ?? '',
      weatherLabel: entry?.weatherLabel ?? '',
      slotLabel: entry?.slotLabel ?? '',
      studyNote: entry?.studyNote ?? ''
    };
  });
  const discoveredCount = items.filter(i => i.discovered).length;
  return {
    total: BAY_WONDERS.length,
    discoveredCount,
    completed: discoveredCount === BAY_WONDERS.length,
    items
  };
}

/**
 * Picks which Bay Wonder naturally appears during an active focus session,
 * weighted by weather, time-of-day, and uncollected novelty so players see variety.
 */
export function pickFocusBayWonder({
  atmo = {},
  almanac = DEFAULT_BAY_ALMANAC,
  whaleUnlocked = false,
  rand = Math.random
} = {}) {
  const norm = normalizeBayAlmanac(almanac);
  const isNight = (atmo.night ?? 0) >= 0.65;
  const weather = atmo.weatherId || 'clear';

  const weights = [];
  if (!isNight) {
    weights.push({id: 'gulls', w: norm.entries.gulls ? 2.2 : 4.0});
    const rainbowBase = (weather === 'drizzle' || weather === 'cloudy' || weather === 'mist') ? 3.8 : 2.0;
    weights.push({id: 'rainbow', w: norm.entries.rainbow ? rainbowBase : rainbowBase * 1.6});
  }
  const whaleBase = whaleUnlocked ? 3.2 : (isNight ? 3.0 : 1.1);
  weights.push({id: 'whale', w: norm.entries.whale ? whaleBase : whaleBase * 1.4});

  const sum = weights.reduce((acc, item) => acc + item.w, 0);
  let r = rand() * sum;
  for (const item of weights) {
    r -= item.w;
    if (r <= 0) return WONDER_BY_ID.get(item.id);
  }
  return WONDER_BY_ID.get(weights[0].id);
}

export function renderBayWonderSvg(wonderId, {discovered = true} = {}) {
  const dim = discovered ? '' : 'opacity=".36" filter="grayscale(1)"';
  if (wonderId === 'rainbow') {
    return `<svg viewBox="0 0 120 72" aria-hidden="true" ${dim}>
      <rect width="120" height="72" rx="8" fill="#e8f3f4"/>
      <path d="M14 58A46 42 0 0 1 106 58" fill="none" stroke="#e48a7a" stroke-width="4.5" opacity=".75"/>
      <path d="M19 58A41 37 0 0 1 101 58" fill="none" stroke="#f0c86d" stroke-width="4.5" opacity=".78"/>
      <path d="M24 58A36 32 0 0 1 96 58" fill="none" stroke="#7dc3a5" stroke-width="4.5" opacity=".75"/>
      <path d="M29 58A31 27 0 0 1 91 58" fill="none" stroke="#6ea8da" stroke-width="4.5" opacity=".78"/>
      <path d="M0 54H120V72H0Z" fill="#77b3c4" opacity=".62"/>
      <path d="M16 61H52M68 64H102" stroke="#f8fbfc" stroke-width="1.6" stroke-linecap="round" opacity=".8"/>
    </svg>`;
  }
  if (wonderId === 'whale') {
    return `<svg viewBox="0 0 120 72" aria-hidden="true" ${dim}>
      <rect width="120" height="72" rx="8" fill="#234565"/>
      <path d="M0 48H120V72H0Z" fill="#326388"/>
      <path d="M28 49C36 24 68 18 86 30C95 36 100 44 106 42C102 49 92 52 80 48C64 44 46 46 28 49Z" fill="#5e96cc" stroke="#dff0ff" stroke-width="1.4"/>
      <path d="M98 42C104 35 111 33 116 36C110 40 109 45 115 49C108 50 102 47 98 42Z" fill="#7ab0e3"/>
      <g fill="#eaf6ff" opacity=".9">
        <circle cx="48" cy="22" r="2.2"/><circle cx="56" cy="17" r="1.7"/><circle cx="42" cy="28" r="1.5"/>
      </g>
      <path d="M20 56Q60 51 100 57" fill="none" stroke="#bfe2f8" stroke-width="1.8" stroke-linecap="round" opacity=".7"/>
    </svg>`;
  }
  // gulls
  return `<svg viewBox="0 0 120 72" aria-hidden="true" ${dim}>
    <rect width="120" height="72" rx="8" fill="#e5f1f5"/>
    <path d="M0 52H120V72H0Z" fill="#82b8c9" opacity=".68"/>
    <path d="M24 30Q32 21 40 28Q48 21 56 29" fill="none" stroke="#2c5368" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M62 22Q68 16 74 21Q80 16 86 22" fill="none" stroke="#366278" stroke-width="1.9" stroke-linecap="round"/>
    <path d="M48 40Q53 35 58 39Q63 35 68 40" fill="none" stroke="#3d6c82" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M18 60H54M72 63H104" stroke="#f7fbfc" stroke-width="1.6" stroke-linecap="round" opacity=".75"/>
  </svg>`;
}
