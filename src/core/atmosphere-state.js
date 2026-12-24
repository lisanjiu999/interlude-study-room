export function resolveNightFactor(mode = 'day', now = new Date()) {
  if (mode === 'night') return 1;
  if (mode === 'day') return 0;
  const hour = now.getHours();
  const minute = now.getMinutes();
  if (hour >= 19 || hour < 6) return 1;
  if (hour === 18) return +(minute / 60).toFixed(3);
  if (hour === 6) return +(1 - minute / 60).toFixed(3);
  return 0;
}

export function computeAtmosphere({lightingMode = 'day', soundPlaying = false, levels = {}, now = new Date()} = {}) {
  const night = resolveNightFactor(lightingMode, now);
  if (!soundPlaying) {
    return {night, rain: 0, wind: 0.18, storm: 0};
  }
  const master = Math.max(0, Math.min(1, (levels.master ?? 70) / 100));
  const rainRaw = Math.max(levels.rain ?? 0, (levels.storm ?? 0) * 0.85) / 100;
  const windRaw = (levels.wind ?? 0) / 100;
  const stormRaw = (levels.storm ?? 0) / 100;
  return {
    night,
    rain: +(Math.min(1, rainRaw * (0.45 + 0.55 * master))).toFixed(3),
    wind: +(Math.max(0.15, Math.min(1, windRaw * (0.4 + 0.6 * master)))).toFixed(3),
    storm: +(Math.min(1, stormRaw * (0.45 + 0.55 * master))).toFixed(3)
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
