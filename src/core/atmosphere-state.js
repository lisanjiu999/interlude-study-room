export const TIME_SLOTS = [
  {id: 'dawn', label: '清晨', short: '清晨', night: 0.24, dusk: 0.14, dawn: 0.78, warm: 0.36, hour: 5},
  {id: 'morning', label: '上午', short: '上午', night: 0.0, dusk: 0.0, dawn: 0.12, warm: 0.08, hour: 8},
  {id: 'afternoon', label: '午后', short: '午后', night: 0.0, dusk: 0.08, dawn: 0.0, warm: 0.14, hour: 13},
  {id: 'dusk', label: '黄昏', short: '黄昏', night: 0.42, dusk: 0.94, dawn: 0.0, warm: 0.88, hour: 17},
  {id: 'evening', label: '夜晚', short: '夜晚', night: 0.92, dusk: 0.08, dawn: 0.0, warm: 0.22, hour: 20},
  {id: 'midnight', label: '深夜', short: '深夜', night: 1.0, dusk: 0.0, dawn: 0.0, warm: 0.06, hour: 23}
];

export const WEATHER_MODES = [
  {id: 'clear', label: '晴空', rain: 0, cloud: 0, mist: 0, wind: 0.22, storm: 0},
  {id: 'cloudy', label: '多云', rain: 0, cloud: 0.72, mist: 0.16, wind: 0.36, storm: 0},
  {id: 'drizzle', label: '细雨', rain: 0.48, cloud: 0.52, mist: 0.22, wind: 0.42, storm: 0},
  {id: 'storm', label: '暴雨', rain: 0.92, cloud: 0.86, mist: 0.34, wind: 0.78, storm: 0.82},
  {id: 'mist', label: '海雾', rain: 0, cloud: 0.36, mist: 0.84, wind: 0.24, storm: 0}
];

export const MOOD_PRESETS = [
  {
    id: 'sunlit-afternoon',
    label: '晴空午后',
    lighting: 'afternoon',
    weather: 'clear',
    note: '海湾最透亮的午后日光',
    audioMix: {music: 48, rain: 0, wind: 16, storm: 0, stream: 12, birds: 28}
  },
  {
    id: 'golden-drizzle',
    label: '黄昏细雨',
    lighting: 'dusk',
    weather: 'drizzle',
    note: '橘金海湾与窗外斜雨',
    audioMix: {music: 44, rain: 54, wind: 22, storm: 0, stream: 0, birds: 0}
  },
  {
    id: 'dawn-mist',
    label: '清晨海雾',
    lighting: 'dawn',
    weather: 'mist',
    note: '淡玫瑰晨光与薄海雾',
    audioMix: {music: 36, rain: 0, wind: 20, storm: 0, stream: 44, birds: 30}
  },
  {
    id: 'midnight-storm',
    label: '深夜暴雨',
    lighting: 'midnight',
    weather: 'storm',
    note: '深蓝夜海与暖琥珀阅读灯',
    audioMix: {music: 22, rain: 68, wind: 34, storm: 32, stream: 0, birds: 0}
  }
];

const SLOT_BY_ID = new Map(TIME_SLOTS.map(s => [s.id, s]));
const WEATHER_BY_ID = new Map(WEATHER_MODES.map(w => [w.id, w]));

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function normalizeLightingMode(mode = 'day') {
  if (mode === 'auto' || mode === 'day' || mode === 'night') return mode;
  return SLOT_BY_ID.has(mode) ? mode : 'day';
}

export function normalizeWeatherMode(mode = 'audio') {
  if (mode === 'audio') return 'audio';
  return WEATHER_BY_ID.has(mode) ? mode : 'audio';
}

export function resolveTimeSlot(mode = 'day', now = new Date()) {
  const m = normalizeLightingMode(mode);
  if (m === 'day') return SLOT_BY_ID.get('afternoon');
  if (m === 'night') return SLOT_BY_ID.get('evening');
  if (m !== 'auto') return SLOT_BY_ID.get(m) ?? SLOT_BY_ID.get('afternoon');

  const h = now.getHours() + now.getMinutes() / 60;
  // 6 natural keyframes across 24 hours: 05 dawn, 08 morning, 11 afternoon, 16-18 dusk, 19 evening, 23 midnight.
  if (h >= 5 && h < 8) return SLOT_BY_ID.get('dawn');
  if (h >= 8 && h < 11) return SLOT_BY_ID.get('morning');
  if (h >= 11 && h < 16) return SLOT_BY_ID.get('afternoon');
  if (h >= 16 && h < 19) return SLOT_BY_ID.get('dusk');
  if (h >= 19 && h < 23) return SLOT_BY_ID.get('evening');
  return SLOT_BY_ID.get('midnight');
}

export function resolveNightFactor(mode = 'day', now = new Date()) {
  const m = normalizeLightingMode(mode);
  if (m === 'night') return 1;
  if (m === 'day') return 0;
  if (m !== 'auto') return SLOT_BY_ID.get(m)?.night ?? 0;

  const hour = now.getHours();
  const minute = now.getMinutes();
  if (hour >= 19 || hour < 6) return 1;
  if (hour === 18) return +(minute / 60).toFixed(3);
  if (hour === 6) return +(1 - minute / 60).toFixed(3);
  return 0;
}

function resolveAutoPalette(now = new Date()) {
  const h = now.getHours() + now.getMinutes() / 60;
  const stops = [
    {h: 0, dawn: 0, dusk: 0, warm: 0.06},
    {h: 5, dawn: 0.55, dusk: 0.08, warm: 0.28},
    {h: 6.5, dawn: 0.80, dusk: 0.12, warm: 0.36},
    {h: 9, dawn: 0.12, dusk: 0.0, warm: 0.08},
    {h: 14, dawn: 0.0, dusk: 0.08, warm: 0.14},
    {h: 17.5, dawn: 0.0, dusk: 0.94, warm: 0.88},
    {h: 19.5, dawn: 0.0, dusk: 0.10, warm: 0.22},
    {h: 23, dawn: 0.0, dusk: 0.0, warm: 0.06},
    {h: 24, dawn: 0.0, dusk: 0.0, warm: 0.06}
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i], b = stops[i + 1];
    if (h >= a.h && h <= b.h) {
      const t = (h - a.h) / Math.max(0.001, b.h - a.h);
      return {
        dawn: +lerp(a.dawn, b.dawn, t).toFixed(3),
        dusk: +lerp(a.dusk, b.dusk, t).toFixed(3),
        warm: +lerp(a.warm, b.warm, t).toFixed(3)
      };
    }
  }
  return {dawn: 0, dusk: 0, warm: 0.1};
}

export function computeAtmosphere({
  lightingMode = 'day',
  weatherMode = 'audio',
  reduceFlash = false,
  soundPlaying = false,
  levels = {},
  beaconUnlocked = true,
  now = new Date()
} = {}) {
  const normalizedLighting = normalizeLightingMode(lightingMode);
  const normalizedWeather = normalizeWeatherMode(weatherMode);
  const slot = resolveTimeSlot(normalizedLighting, now);
  const night = resolveNightFactor(normalizedLighting, now);
  const palette = normalizedLighting === 'auto'
    ? resolveAutoPalette(now)
    : {dawn: slot.dawn, dusk: slot.dusk, warm: slot.warm};

  let rain = 0;
  let wind = 0.18;
  let storm = 0;
  let cloud = 0;
  let mist = 0;

  if (normalizedWeather !== 'audio') {
    const preset = WEATHER_BY_ID.get(normalizedWeather) ?? WEATHER_BY_ID.get('clear');
    rain = preset.rain;
    wind = preset.wind;
    storm = preset.storm;
    cloud = preset.cloud;
    mist = preset.mist;
  } else if (soundPlaying) {
    const master = Math.max(0, Math.min(1, (levels.master ?? 70) / 100));
    const rainRaw = Math.max(levels.rain ?? 0, (levels.storm ?? 0) * 0.85) / 100;
    const windRaw = (levels.wind ?? 0) / 100;
    const stormRaw = (levels.storm ?? 0) / 100;
    rain = +(Math.min(1, rainRaw * (0.45 + 0.55 * master))).toFixed(3);
    wind = +(Math.max(0.15, Math.min(1, windRaw * (0.4 + 0.6 * master)))).toFixed(3);
    storm = +(Math.min(1, stormRaw * (0.45 + 0.55 * master))).toFixed(3);
    cloud = +(Math.min(0.85, rain * 0.72 + storm * 0.25)).toFixed(3);
    mist = +(Math.min(0.4, rain * 0.28)).toFixed(3);
  }

  if (reduceFlash) {
    storm = 0;
  }

  // Sunlit dust motes appear during calm sunlit periods (morning/afternoon/dusk/dawn) when not storming.
  const motes = +(Math.max(0, (1 - night * 0.85) * (1 - rain * 0.75) * (1 - mist * 0.5) * (0.55 + palette.dusk * 0.45))).toFixed(3);
  // Distant lighthouse beacon sweep lights up at dusk/night once unlocked (Day 3+ room growth).
  const beacon = beaconUnlocked
    ? +(Math.max(0, Math.min(1, night * 0.95 + palette.dusk * 0.48))).toFixed(3)
    : 0;

  const weatherLabel = normalizedWeather === 'audio'
    ? (storm > 0.2 ? '暴雨' : rain > 0.1 ? '细雨' : '晴空')
    : (WEATHER_BY_ID.get(normalizedWeather)?.label ?? '晴空');

  return {
    night,
    rain,
    wind,
    storm,
    cloud,
    mist,
    dawn: palette.dawn,
    dusk: palette.dusk,
    warm: palette.warm,
    motes,
    beacon,
    beaconUnlocked: Boolean(beaconUnlocked),
    slotId: slot.id,
    slotLabel: slot.label,
    weatherId: normalizedWeather,
    weatherLabel
  };
}

export function formatContextCaption(event, baseCaption, {note = '', completedCount = 0, night = 0} = {}) {
  const topic = note.trim();
  const shortTopic = topic.length > 22 ? topic.slice(0, 22) + '…' : topic;

  if (event === 'focusDone') {
    if (shortTopic) {
      return night >= 0.5
        ? `《${shortTopic}》这一段完成啦，夜深了先歇一会儿眼睛吧。`
        : `《${shortTopic}》这一段完成啦，辛苦了，歇一会儿吧。`;
    }
    if (night >= 0.5) return '这一段学完啦，夜里光线暗，先放松一下眼睛吧。';
    return baseCaption;
  }

  if (event === 'focusReview' && shortTopic) {
    return `《${shortTopic}》告一段落啦，这次完成了哪些任务呢？`;
  }

  if (event === 'focus' && shortTopic) {
    return `好，咱们一起专心做「${shortTopic}」吧。`;
  }

  if (event === 'idle' && night >= 0.5 && completedCount >= 2) {
    return '今晚已经认真学了好几段了，累了就靠着歇一会儿。';
  }

  return baseCaption;
}
