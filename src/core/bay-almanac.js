import {dayKey} from '../journal-review.js';

export const BAY_WONDERS = [
  {
    id: 'gulls',
    label: '海鸥掠晴空',
    shortLabel: '海鸥群',
    rarity: '常见',
    rarityRank: 1,
    durationMs: 10000,
    hint: '清晨、上午或午后，在晴空或多云下专注时常有海鸥结伴掠过',
    flavor: '几只白翅海鸥借着海风低低滑过花房窗前，像替你翻过新的一页。',
    conditions: {
      slots: ['dawn', 'morning', 'afternoon'],
      weathers: ['clear', 'cloudy']
    },
    conditionLabels: {
      slots: '清晨 / 上午 / 午后',
      weathers: '晴空 / 多云'
    }
  },
  {
    id: 'morning-mist-sail',
    label: '晨雾白帆影',
    shortLabel: '晨雾双帆',
    rarity: '常见',
    rarityRank: 1,
    durationMs: 12000,
    hint: '清晨或上午 + 海雾/晴空 + 开启微风或流水声景',
    flavor: '薄雾尚未散尽的早海里，两叶白帆安静地互相追着驶过灯塔岛。',
    conditions: {
      slots: ['dawn', 'morning'],
      weathers: ['mist', 'clear'],
      sounds: ['wind', 'stream']
    },
    conditionLabels: {
      slots: '清晨 / 上午',
      weathers: '海雾 / 晴空',
      sounds: '微风或流水声'
    }
  },
  {
    id: 'rainbow',
    label: '雨后海湾彩虹',
    shortLabel: '海湾彩虹',
    rarity: '稀有',
    rarityRank: 2,
    durationMs: 14000,
    hint: '白天或黄昏 + 细雨、多云或海雾下专注时偶遇',
    flavor: '一道清透的七彩虹弧悄悄跨过灯塔岛上空，连海面都泛起柔和的微光。',
    conditions: {
      slots: ['dawn', 'morning', 'afternoon', 'dusk'],
      weathers: ['drizzle', 'cloudy', 'mist']
    },
    conditionLabels: {
      slots: '白天 / 黄昏',
      weathers: '细雨 / 多云 / 海雾'
    }
  },
  {
    id: 'sun-pillar',
    label: '落日熔金海道',
    shortLabel: '熔金海道',
    rarity: '稀有',
    rarityRank: 2,
    durationMs: 13000,
    hint: '黄昏 + 晴空/多云 + 桌面摆放「书桌时钟」或「手账本」',
    flavor: '夕阳把海面熔成一条笔直的碎金大道，连桌边的纸页都被染暖了。',
    conditions: {
      slots: ['dusk'],
      weathers: ['clear', 'cloudy'],
      decor: ['clock', 'book']
    },
    conditionLabels: {
      slots: '黄昏',
      weathers: '晴空 / 多云',
      decor: '时钟或手账本'
    }
  },
  {
    id: 'fireflies',
    label: '海风萤火群',
    shortLabel: '海风萤火',
    rarity: '稀有',
    rarityRank: 2,
    durationMs: 12500,
    hint: '黄昏、夜晚或深夜 + 晴空/海雾 + 摆放「桌面绿植」或「干花绣球相框」',
    flavor: '草木清气引来一簇暖金萤火，沿着窗外栏杆和海风轻轻起伏。',
    conditions: {
      slots: ['dusk', 'evening', 'midnight'],
      weathers: ['clear', 'mist'],
      decor: ['plant', 'keepsake-hydrangea']
    },
    conditionLabels: {
      slots: '黄昏 / 夜晚 / 深夜',
      weathers: '晴空 / 海雾',
      decor: '绿植或绣球相框'
    }
  },
  {
    id: 'moon-halo',
    label: '静夜月华光晕',
    shortLabel: '月华光晕',
    rarity: '稀有',
    rarityRank: 2,
    durationMs: 13500,
    hint: '夜晚或深夜 + 多云/海雾 + 开启「树梢微风」声景',
    flavor: '银月透过薄云折射出一圈淡虹月华，整个海湾像被盖上了安静的绒被。',
    conditions: {
      slots: ['evening', 'midnight'],
      weathers: ['cloudy', 'mist'],
      sounds: ['wind']
    },
    conditionLabels: {
      slots: '夜晚 / 深夜',
      weathers: '多云 / 海雾',
      sounds: '微风声'
    }
  },
  {
    id: 'storm-petrel',
    label: '雷雨海燕归潮',
    shortLabel: '归潮海燕',
    rarity: '稀有',
    rarityRank: 2,
    durationMs: 10500,
    hint: '细雨或暴雨 + 开启「窗外的雨」或「远处雷雨」声景',
    flavor: '雨幕渐密时，一群深翼海燕贴着浪峰疾掠归巢，窗内灯火显得格外安稳。',
    conditions: {
      weathers: ['drizzle', 'storm'],
      sounds: ['rain', 'storm']
    },
    conditionLabels: {
      weathers: '细雨 / 暴雨',
      sounds: '雨声或雷雨声'
    }
  },
  {
    id: 'whale',
    label: '远海跃鲸',
    shortLabel: '蓝鲸跃海',
    rarity: '珍稀',
    rarityRank: 3,
    durationMs: 9000,
    hint: '深度专注时偶遇，累计第 9 个学习日后常驻海湾',
    flavor: '远海忽然扬起银白色水花，一头安静的蓝鲸跃出水面又温柔沉回深蓝。',
    conditions: {
      anyTime: true
    },
    conditionLabels: {
      special: '任意时段（第 9 天常驻）'
    }
  },
  {
    id: 'blue-tears',
    label: '星夜蓝眼泪',
    shortLabel: '荧光蓝海',
    rarity: '珍稀',
    rarityRank: 3,
    durationMs: 14000,
    hint: '夜晚或深夜 + 晴空/海雾 + 开启「河岸流水」或「窗外的雨」声景',
    flavor: '夜潮拍向灯塔礁石的瞬间，整片海湾泛起梦境般的幽蓝星光浪带。',
    conditions: {
      slots: ['evening', 'midnight'],
      weathers: ['clear', 'mist'],
      sounds: ['stream', 'rain']
    },
    conditionLabels: {
      slots: '夜晚 / 深夜',
      weathers: '晴空 / 海雾',
      sounds: '流水或雨声'
    }
  },
  {
    id: 'meteors',
    label: '灯塔流星雨',
    shortLabel: '海湾流星',
    rarity: '珍稀',
    rarityRank: 3,
    durationMs: 11500,
    hint: '夜晚或深夜 + 晴空 + 摆放「微缩灯塔模型」或「黄铜风铃摆件」',
    flavor: '几道银白星芒接连划过灯塔上方的漆黑天幕，替安静熬夜的人偷偷许了愿。',
    conditions: {
      slots: ['evening', 'midnight'],
      weathers: ['clear'],
      decor: ['keepsake-lighthouse', 'keepsake-chime']
    },
    conditionLabels: {
      slots: '夜晚 / 深夜',
      weathers: '晴空',
      decor: '微缩灯塔或黄铜风铃'
    }
  },
  {
    id: 'cloud-whale',
    label: '云海浮鲸梦',
    shortLabel: '云海浮鲸',
    rarity: '传说',
    rarityRank: 4,
    durationMs: 14500,
    hint: '午后或黄昏 + 晴空/多云 + 摆放「鲸鱼瓷杯摆件」或「黄铜风铃摆件」',
    flavor: '积云在海湾上空慢慢聚成一头发光的巨鲸剪影，好像连天空都在陪你听鲸歌。',
    conditions: {
      slots: ['afternoon', 'dusk'],
      weathers: ['clear', 'cloudy'],
      decor: ['keepsake-cup', 'keepsake-chime']
    },
    conditionLabels: {
      slots: '午后 / 黄昏',
      weathers: '晴空 / 多云',
      decor: '鲸鱼瓷杯或黄铜风铃'
    }
  },
  {
    id: 'aurora-veil',
    label: '极境极光幕',
    shortLabel: '海湾极光',
    rarity: '传说',
    rarityRank: 4,
    durationMs: 15500,
    hint: '深夜 + 晴空 + 播放音乐或微风声 + 摆放「鲸鱼瓷杯摆件」或「微缩灯塔模型」',
    flavor: '最深的静夜里，翡翠与暮紫交织的轻纱极光掠过远海天际，像献给长跑者的秘境。',
    conditions: {
      slots: ['midnight'],
      weathers: ['clear'],
      sounds: ['music', 'wind'],
      decor: ['keepsake-cup', 'keepsake-lighthouse']
    },
    conditionLabels: {
      slots: '深夜',
      weathers: '晴空',
      sounds: '音乐或微风声',
      decor: '鲸鱼瓷杯或微缩灯塔'
    }
  }
];

const WONDER_BY_ID = new Map(BAY_WONDERS.map(w => [w.id, w]));

export const DEFAULT_BAY_ALMANAC = Object.freeze({
  entries: {}
});

export function getBayWonder(wonderId) {
  return WONDER_BY_ID.get(wonderId) ?? null;
}

function cleanText(val, max = 60) {
  if (typeof val !== 'string') return '';
  return val.replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
}

function activeDecorSet(decorSlots = {}) {
  if (!decorSlots || typeof decorSlots !== 'object') return new Set();
  return new Set(Object.values(decorSlots).filter(v => typeof v === 'string' && v.length > 0));
}

function resolveEnvSlotId(atmo = {}) {
  if (atmo.slotId) return atmo.slotId;
  const night = Number(atmo.night ?? 0);
  const dusk = Number(atmo.dusk ?? 0);
  const dawn = Number(atmo.dawn ?? 0);
  if (night >= 0.96) return 'midnight';
  if (night >= 0.65) return 'evening';
  if (dusk >= 0.5) return 'dusk';
  if (dawn >= 0.45) return 'dawn';
  return 'afternoon';
}

/**
 * Evaluates how well the live study room environment matches a Bay Wonder's combo recipe.
 */
export function evaluateBayWonderConditions(wonder, {
  atmo = {},
  soundPlaying = false,
  soundLevels = {},
  decorSlots = {},
  whaleUnlocked = false
} = {}) {
  const def = typeof wonder === 'string' ? WONDER_BY_ID.get(wonder) : wonder;
  if (!def) {
    return {matched: false, checks: [], metCount: 0, totalCount: 0, progress: 0};
  }
  const cond = def.conditions ?? {};
  const labels = def.conditionLabels ?? {};
  const checks = [];

  if (cond.anyTime) {
    checks.push({
      key: 'special',
      label: whaleUnlocked ? '第 9 天已常驻' : (labels.special || '任意时段专注'),
      met: true
    });
    return {matched: true, checks, metCount: 1, totalCount: 1, progress: 1};
  }

  const slotId = resolveEnvSlotId(atmo);
  const weatherId = atmo.weatherId || 'clear';
  const placed = activeDecorSet(decorSlots);

  if (Array.isArray(cond.slots) && cond.slots.length) {
    checks.push({
      key: 'slots',
      label: labels.slots || cond.slots.join(' / '),
      met: cond.slots.includes(slotId)
    });
  }

  if (Array.isArray(cond.weathers) && cond.weathers.length) {
    checks.push({
      key: 'weathers',
      label: labels.weathers || cond.weathers.join(' / '),
      met: cond.weathers.includes(weatherId)
    });
  }

  if (Array.isArray(cond.sounds) && cond.sounds.length) {
    const masterOn = (soundLevels?.master ?? 70) > 0;
    const met = Boolean(soundPlaying && masterOn && cond.sounds.some(ch => Number(soundLevels?.[ch] ?? 0) >= 10));
    checks.push({
      key: 'sounds',
      label: labels.sounds || cond.sounds.join(' / '),
      met
    });
  }

  if (Array.isArray(cond.decor) && cond.decor.length) {
    const met = cond.decor.some(type => placed.has(type));
    checks.push({
      key: 'decor',
      label: labels.decor || cond.decor.join(' / '),
      met
    });
  }

  const metCount = checks.filter(c => c.met).length;
  const totalCount = checks.length;
  const matched = totalCount === 0 || metCount === totalCount;
  return {
    matched,
    checks,
    metCount,
    totalCount,
    progress: totalCount ? metCount / totalCount : 1
  };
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

export function summarizeBayAlmanac(almanac, env = null) {
  const norm = normalizeBayAlmanac(almanac);
  const items = BAY_WONDERS.map(def => {
    const entry = norm.entries[def.id] ?? null;
    const evaluation = env ? evaluateBayWonderConditions(def, env) : null;
    return {
      ...def,
      discovered: Boolean(entry),
      count: entry?.count ?? 0,
      firstSeenDate: entry?.firstSeenDate ?? '',
      lastSeenDate: entry?.lastSeenDate ?? '',
      weatherLabel: entry?.weatherLabel ?? '',
      slotLabel: entry?.slotLabel ?? '',
      studyNote: entry?.studyNote ?? '',
      evaluation
    };
  });
  const discoveredCount = items.filter(i => i.discovered).length;
  const readyItems = env ? items.filter(i => i.evaluation?.matched) : [];
  const readyUndiscoveredCount = readyItems.filter(i => !i.discovered).length;
  return {
    total: BAY_WONDERS.length,
    discoveredCount,
    completed: discoveredCount === BAY_WONDERS.length,
    readyCount: readyItems.length,
    readyUndiscoveredCount,
    items
  };
}

/**
 * Picks which Bay Wonder naturally appears during an active focus session,
 * rewarding intentional combo setups (time slot × weather × soundscape × tabletop decor)
 * with strong novelty priority so players can actively hunt and complete the Almanac.
 */
export function pickFocusBayWonder({
  atmo = {},
  almanac = DEFAULT_BAY_ALMANAC,
  whaleUnlocked = false,
  soundPlaying = false,
  soundLevels = {},
  decorSlots = {},
  rand = Math.random
} = {}) {
  const norm = normalizeBayAlmanac(almanac);
  const env = {atmo, soundPlaying, soundLevels, decorSlots, whaleUnlocked};

  const weights = [];
  for (const def of BAY_WONDERS) {
    const ev = evaluateBayWonderConditions(def, env);
    if (!ev.matched) continue;

    const discovered = Boolean(norm.entries[def.id]);
    const isCombo = ev.totalCount >= 2 && !def.conditions?.anyTime;
    let w = 1.6;
    if (def.id === 'whale') {
      const isNight = (atmo.night ?? 0) >= 0.65;
      w = whaleUnlocked ? 2.6 : (isNight ? 2.0 : 0.95);
    } else if (isCombo) {
      // Strongly reward matched multi-condition recipes, especially uncollected rare/legendary ones
      w = 3.2 + (def.rarityRank ?? 1) * 1.1;
    } else {
      w = 2.0;
    }

    if (!discovered) {
      w *= isCombo ? 2.6 : 1.7;
    }
    weights.push({id: def.id, w});
  }

  if (!weights.length) {
    return WONDER_BY_ID.get('whale');
  }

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

  if (wonderId === 'morning-mist-sail') {
    return `<svg viewBox="0 0 120 72" aria-hidden="true" ${dim}>
      <rect width="120" height="72" rx="8" fill="#f2e7e5"/>
      <path d="M0 46H120V72H0Z" fill="#9cc2cc" opacity=".78"/>
      <path d="M8 44Q40 36 74 44T120 42V50H0Z" fill="#ffffff" opacity=".48"/>
      <path d="M36 47L45 24L52 47Z" fill="#fffaf0" stroke="#7d95a3" stroke-width="1"/>
      <path d="M33 47H55L51 51H37Z" fill="#5c7282"/>
      <path d="M74 49L80 32L86 49Z" fill="#fff8ec" opacity=".92" stroke="#8aa1ae" stroke-width=".9"/>
      <path d="M71 49H89L86 52H74Z" fill="#6d8493"/>
      <path d="M20 58H62M72 62H104" stroke="#f7fbfc" stroke-width="1.5" stroke-linecap="round" opacity=".72"/>
    </svg>`;
  }

  if (wonderId === 'sun-pillar') {
    return `<svg viewBox="0 0 120 72" aria-hidden="true" ${dim}>
      <rect width="120" height="72" rx="8" fill="#f2b886"/>
      <circle cx="60" cy="40" r="14" fill="#ffe8a3"/>
      <path d="M0 44H120V72H0Z" fill="#c27457"/>
      <path d="M51 44H69L78 72H42Z" fill="#ffd682" opacity=".72"/>
      <g stroke="#fff3c4" stroke-width="2" stroke-linecap="round" opacity=".9">
        <path d="M52 48H68"/><path d="M48 54H72"/><path d="M45 60H75"/><path d="M42 66H78"/>
      </g>
    </svg>`;
  }

  if (wonderId === 'fireflies') {
    return `<svg viewBox="0 0 120 72" aria-hidden="true" ${dim}>
      <rect width="120" height="72" rx="8" fill="#1f2f45"/>
      <path d="M0 50H120V72H0Z" fill="#213c4f"/>
      <g fill="#ffe885">
        <circle cx="26" cy="36" r="3.4" opacity=".32"/><circle cx="26" cy="36" r="1.7"/>
        <circle cx="48" cy="24" r="4.2" opacity=".30"/><circle cx="48" cy="24" r="2.0"/>
        <circle cx="72" cy="40" r="3.8" opacity=".32"/><circle cx="72" cy="40" r="1.8"/>
        <circle cx="92" cy="28" r="4.5" opacity=".30"/><circle cx="92" cy="28" r="2.1"/>
        <circle cx="58" cy="48" r="3.2" opacity=".28"/><circle cx="58" cy="48" r="1.5"/>
        <circle cx="84" cy="52" r="3.0" opacity=".26"/><circle cx="84" cy="52" r="1.4"/>
      </g>
    </svg>`;
  }

  if (wonderId === 'moon-halo') {
    return `<svg viewBox="0 0 120 72" aria-hidden="true" ${dim}>
      <rect width="120" height="72" rx="8" fill="#1c2c44"/>
      <circle cx="62" cy="27" r="20" fill="none" stroke="#9ec4df" stroke-width="2.4" opacity=".45"/>
      <circle cx="62" cy="27" r="15" fill="none" stroke="#f0d9b5" stroke-width="1.3" opacity=".38"/>
      <circle cx="62" cy="27" r="7.5" fill="#fff6dc"/>
      <path d="M0 52H120V72H0Z" fill="#233c58"/>
      <path d="M46 58H78M52 64H72" stroke="#cfe4f7" stroke-width="1.6" stroke-linecap="round" opacity=".68"/>
    </svg>`;
  }

  if (wonderId === 'storm-petrel') {
    return `<svg viewBox="0 0 120 72" aria-hidden="true" ${dim}>
      <rect width="120" height="72" rx="8" fill="#2d3e52"/>
      <path d="M0 50H120V72H0Z" fill="#1f3448"/>
      <g stroke="#9bb7ce" stroke-width="1.1" opacity=".42">
        <path d="M22 6L14 26"/><path d="M52 8L44 28"/><path d="M94 6L86 26"/><path d="M110 14L102 34"/>
      </g>
      <g fill="none" stroke="#e3eef7" stroke-width="2" stroke-linecap="round">
        <path d="M24 38Q32 30 40 36Q48 30 56 37"/>
        <path d="M56 29Q63 22 70 28Q77 22 84 29"/>
        <path d="M72 44Q78 39 84 43Q90 39 96 44"/>
      </g>
    </svg>`;
  }

  if (wonderId === 'blue-tears') {
    return `<svg viewBox="0 0 120 72" aria-hidden="true" ${dim}>
      <rect width="120" height="72" rx="8" fill="#101f36"/>
      <path d="M0 42H120V72H0Z" fill="#142d4c"/>
      <path d="M0 52Q30 45 60 52T120 50V58Q90 62 60 56T0 58Z" fill="#32d4ff" opacity=".76"/>
      <path d="M6 61Q40 56 72 62T116 59" fill="none" stroke="#9cf2ff" stroke-width="2.2" stroke-linecap="round" opacity=".9"/>
      <g fill="#baf6ff" opacity=".92">
        <circle cx="24" cy="54" r="1.4"/><circle cx="46" cy="50" r="1.8"/><circle cx="76" cy="55" r="1.5"/><circle cx="96" cy="52" r="1.9"/>
      </g>
    </svg>`;
  }

  if (wonderId === 'meteors') {
    return `<svg viewBox="0 0 120 72" aria-hidden="true" ${dim}>
      <rect width="120" height="72" rx="8" fill="#132138"/>
      <path d="M0 52H120V72H0Z" fill="#1b314d"/>
      <g stroke="#fff2c2" stroke-linecap="round">
        <path d="M26 14L54 30" stroke-width="2.1" opacity=".92"/>
        <path d="M62 10L94 28" stroke-width="2.4" opacity=".95"/>
        <path d="M78 24L104 38" stroke-width="1.6" opacity=".78"/>
      </g>
      <g fill="#ffffff">
        <circle cx="54" cy="30" r="2.1"/><circle cx="94" cy="28" r="2.3"/><circle cx="104" cy="38" r="1.5"/>
        <circle cx="20" cy="32" r="1"/><circle cx="42" cy="14" r="1"/><circle cx="108" cy="16" r="1.1"/>
      </g>
    </svg>`;
  }

  if (wonderId === 'cloud-whale') {
    return `<svg viewBox="0 0 120 72" aria-hidden="true" ${dim}>
      <rect width="120" height="72" rx="8" fill="#9bc5e3"/>
      <path d="M0 54H120V72H0Z" fill="#5e9ab8"/>
      <path d="M22 36C32 18 64 14 84 24C93 29 98 34 104 31C100 38 92 41 80 39C62 36 42 40 22 36Z" fill="#fffaf2" opacity=".92"/>
      <path d="M96 31C102 25 108 24 112 27C107 31 106 35 111 38C105 39 100 36 96 31Z" fill="#fff7ea" opacity=".88"/>
      <circle cx="42" cy="29" r="9" fill="#ffffff" opacity=".55"/>
      <circle cx="64" cy="25" r="10" fill="#ffffff" opacity=".5"/>
    </svg>`;
  }

  if (wonderId === 'aurora-veil') {
    return `<svg viewBox="0 0 120 72" aria-hidden="true" ${dim}>
      <rect width="120" height="72" rx="8" fill="#0f1d33"/>
      <path d="M10 42Q32 14 58 26T112 16V44H10Z" fill="#4ce3b8" opacity=".42"/>
      <path d="M18 44Q44 20 74 30T116 24V46H18Z" fill="#9c7df2" opacity=".36"/>
      <path d="M0 50H120V72H0Z" fill="#173049"/>
      <path d="M22 58H64M72 62H102" stroke="#6ce6c8" stroke-width="1.6" stroke-linecap="round" opacity=".55"/>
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
