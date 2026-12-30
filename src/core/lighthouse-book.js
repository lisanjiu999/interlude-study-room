import {dayKey} from '../journal-review.js';

export const OBSERVATION_STAGES = [
  {
    stage: 0,
    key: 'blank',
    title: '空白画纸',
    subtitle: '第 0 / 3 个学习日',
    description: '第一段有效专注结束后，小深会在画纸上落第一笔海岸线。'
  },
  {
    stage: 1,
    key: 'coast',
    title: '第一笔 · 海岸线',
    subtitle: '第 1 / 3 个学习日',
    description: '远山、礁石与浪纹落在了旧纸上。不用连签，下次再来接着画。'
  },
  {
    stage: 2,
    key: 'tower',
    title: '第二笔 · 白色塔楼',
    subtitle: '第 2 / 3 个学习日',
    description: '海角上的白塔与守塔小屋立起来了，只差最后一点暖灯。'
  },
  {
    stage: 3,
    key: 'beacon',
    title: '第三笔 · 窗外灯塔',
    subtitle: '首章完成 · 3 / 3 个学习日',
    description: '海岸、白塔和暖色灯芯都画好了。你可以把画钉在花房墙上，也可以留在观察簿里。'
  }
];

export const OBSERVATION_CHAPTERS = [
  {
    id: 1,
    short: '一 · 灯塔',
    title: '窗外的灯塔',
    dayOffset: 0,
    stepLabels: ['海岸', '塔楼', '灯光'],
    stages: OBSERVATION_STAGES
  },
  {
    id: 2,
    short: '二 · 绣球',
    title: '窗台绣球花',
    dayOffset: 3,
    stepLabels: ['嫩叶', '花簇', '白蝶'],
    stages: [
      {stage: 0, key: 'blank', title: '空陶盆草稿', subtitle: '累计第 4–6 个学习日', description: '完成首章灯塔后，小深翻到下一页，开始画窗台边晒暖的绣球花。'},
      {stage: 1, key: 'leaves', title: '第一笔 · 陶盆与嫩叶', subtitle: '第 1 / 3 笔（累计第 4 天）', description: '暖红陶盆和锯齿状的绿叶落在了纸上，窗光穿过叶脉。'},
      {stage: 2, key: 'blooms', title: '第二笔 · 蓝紫花簇', subtitle: '第 2 / 3 笔（累计第 5 天）', description: '一团团海盐蓝与雾紫的花瓣绽开了，像把夏末的海水拢在窗边。'},
      {stage: 3, key: 'butterfly', title: '第三笔 · 晨露与白蝶', subtitle: '第二章完成（累计第 6 天）', description: '花瓣沾着微光晨露，一只小白蝶停在风里。这幅画也可以钉上花房照片墙。'}
    ]
  },
  {
    id: 3,
    short: '三 · 鲸歌',
    title: '月下鲸歌',
    dayOffset: 6,
    stepLabels: ['星湾', '白帆', '鲸影'],
    stages: [
      {stage: 0, key: 'blank', title: '夜海留白', subtitle: '累计第 7–9 个学习日', description: '画完窗台绣球后，翻开第三章：把安静夜晚的海湾留给一直坚持的你。'},
      {stage: 1, key: 'stars', title: '第一笔 · 夜湾星尘', subtitle: '第 1 / 3 笔（累计第 7 天）', description: '靛蓝夜幕下落下细碎星点，海平面浮起一层安静的月银。'},
      {stage: 2, key: 'sail', title: '第二笔 · 泊岸白帆', subtitle: '第 2 / 3 笔（累计第 8 天）', description: '停泊在海湾的小白帆在月光下立起桅杆，陪着花房里的暖灯。'},
      {stage: 3, key: 'whale', title: '第三笔 · 跃海鲸影', subtitle: '第三章完成（累计第 9 天）', description: '一只带着星光水花的蓝鲸轻轻跃出远海——这是属于你和小深的鲸歌花房。'}
    ]
  }
];

export const FIELD_STAMPS = [
  {id: 'smooth', label: '顺畅', note: '心流很稳的一段'},
  {id: 'breakthrough', label: '攻克难点', note: '啃下了硬骨头'},
  {id: 'steady', label: '慢慢来', note: '坐下来就是胜利'}
];

const STAMP_BY_ID = new Map(FIELD_STAMPS.map(s => [s.id, s]));

export const DEFAULT_BOOKMARK = Object.freeze({
  pageLabel: '',
  nextPlan: '',
  privacyHideTitle: false,
  updatedAt: 0,
  sourceRecordId: ''
});

export const DEFAULT_OBSERVATION_PREF = Object.freeze({
  pinnedToWall: false,
  pinnedChapter: 1,
  lastViewedStage: 0,
  fieldNotes: []
});

function cleanString(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

export function normalizeBookmark(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    pageLabel: cleanString(src.pageLabel, 40),
    nextPlan: cleanString(src.nextPlan, 140),
    privacyHideTitle: Boolean(src.privacyHideTitle),
    updatedAt: Number.isFinite(src.updatedAt) && src.updatedAt > 0 ? Math.floor(src.updatedAt) : 0,
    sourceRecordId: cleanString(src.sourceRecordId, 120)
  };
}

function normalizeFieldNotes(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const id = cleanString(String(item.id || ''), 120);
    if (!id || seen.has(id)) continue;
    const stampId = STAMP_BY_ID.has(item.stampId) ? item.stampId : 'steady';
    seen.add(id);
    out.push({
      id,
      dateKey: cleanString(String(item.dateKey || ''), 16),
      stampId,
      stampLabel: STAMP_BY_ID.get(stampId).label,
      slotLabel: cleanString(String(item.slotLabel || '午后'), 16),
      weatherLabel: cleanString(String(item.weatherLabel || '晴空'), 16),
      note: cleanString(String(item.note || ''), 80),
      createdAt: Number.isFinite(item.createdAt) ? Math.floor(item.createdAt) : 0
    });
    if (out.length >= 24) break;
  }
  return out;
}

export function normalizeObservationPref(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const pinnedChapter = Number.isInteger(src.pinnedChapter) && src.pinnedChapter >= 1 && src.pinnedChapter <= 3
    ? src.pinnedChapter
    : 1;
  return {
    pinnedToWall: Boolean(src.pinnedToWall),
    pinnedChapter,
    lastViewedStage: Number.isInteger(src.lastViewedStage) ? Math.max(0, Math.min(9, src.lastViewedStage)) : 0,
    fieldNotes: normalizeFieldNotes(src.fieldNotes)
  };
}

export function appendFieldNote(existingNotes, entry) {
  const list = normalizeFieldNotes(existingNotes);
  const id = cleanString(String(entry?.id || `fn-${Date.now()}`), 120);
  const stampId = STAMP_BY_ID.has(entry?.stampId) ? entry.stampId : 'steady';
  const nextItem = {
    id,
    dateKey: cleanString(String(entry?.dateKey || dayKey(new Date())), 16),
    stampId,
    stampLabel: STAMP_BY_ID.get(stampId).label,
    slotLabel: cleanString(String(entry?.slotLabel || '午后'), 16),
    weatherLabel: cleanString(String(entry?.weatherLabel || '晴空'), 16),
    note: cleanString(String(entry?.note || ''), 80),
    createdAt: Number.isFinite(entry?.createdAt) ? Math.floor(entry.createdAt) : Date.now()
  };
  return [nextItem, ...list.filter(item => item.id !== id)].slice(0, 24);
}

/**
 * M13: Deduplicate by record.id, keep only valid, non-voided, positive-duration
 * focus/free records, and bucket strictly by the record's end-time calendar date.
 */
export function isEffectiveStudyRecord(record) {
  if (!record || typeof record !== 'object') return false;
  if (typeof record.id !== 'string' || !record.id.trim()) return false;
  if (record.status === 'voided') return false;
  if (record.kind !== 'focus' && record.kind !== 'free') return false;
  if (!Number.isFinite(record.ms) || record.ms <= 0) return false;
  if (!Number.isFinite(record.ended)) return false;
  return true;
}

export function effectiveStudyDays(history) {
  const list = Array.isArray(history) ? history : [];
  const seen = new Set();
  const byDay = new Map();

  for (const record of list) {
    if (!isEffectiveStudyRecord(record)) continue;
    if (seen.has(record.id)) continue;
    seen.add(record.id);

    const key = dayKey(new Date(record.ended));
    let bucket = byDay.get(key);
    if (!bucket) {
      bucket = {dateKey: key, sessions: 0, ms: 0, recordIds: []};
      byDay.set(key, bucket);
    }
    bucket.sessions += 1;
    bucket.ms += record.ms;
    bucket.recordIds.push(record.id);
  }

  return [...byDay.values()].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

/**
 * M13: Merge offline pending local records with cloud-confirmed records without
 * losing un-uploaded local sessions or duplicating synced IDs.
 */
export function mergeHistoryWithPending(localHistory, cloudHistory, syncedIds = new Set()) {
  const local = Array.isArray(localHistory) ? localHistory : [];
  const cloud = Array.isArray(cloudHistory) ? cloudHistory : [];
  const byId = new Map();

  for (const record of cloud) {
    if (record && typeof record.id === 'string' && record.id) {
      byId.set(record.id, record);
    }
  }

  const pendingUpload = [];
  for (const record of local) {
    if (!record || typeof record.id !== 'string' || !record.id) continue;
    if (byId.has(record.id)) continue;
    if (syncedIds.has(record.id) || record.serverId) continue;
    if (record.status === 'voided') continue;
    byId.set(record.id, record);
    pendingUpload.push(record);
  }

  const merged = [...byId.values()].sort((a, b) => (b.ended ?? 0) - (a.ended ?? 0));
  return {merged, pendingUpload};
}

export function latestStudyRecord(history) {
  const list = Array.isArray(history) ? history : [];
  let best = null;
  for (const record of list) {
    if (!isEffectiveStudyRecord(record)) continue;
    if (!best || record.ended > best.ended) best = record;
  }
  return best;
}

export function buildBookmarkResume({history = [], draftTasks = [], bookmark = DEFAULT_BOOKMARK} = {}) {
  const bm = normalizeBookmark(bookmark);
  const latest = latestStudyRecord(history);
  const drafts = Array.isArray(draftTasks) ? draftTasks : [];
  const unfinishedFromLatest = (latest?.tasks ?? []).filter(t => t && !t.done && typeof t.text === 'string' && t.text.trim());
  const unfinishedDrafts = drafts.filter(t => t && !t.done && typeof t.text === 'string' && t.text.trim());

  const seenKey = new Set();
  const pendingTasks = [];
  for (const t of [...unfinishedDrafts, ...unfinishedFromLatest]) {
    const k = t.id || t.text.trim();
    const textKey = t.text.trim().toLowerCase();
    if (seenKey.has(k) || seenKey.has(textKey)) continue;
    seenKey.add(k);
    seenKey.add(textKey);
    pendingTasks.push({id: t.id, text: t.text.trim(), done: false});
  }

  const hasPlan = Boolean(bm.pageLabel || bm.nextPlan);
  const hasTasks = pendingTasks.length > 0;
  const canResume = hasPlan || hasTasks;

  if (!canResume) {
    return {
      canResume: false,
      privacyHideTitle: bm.privacyHideTitle,
      ctaLabel: '开始新一轮',
      headline: '今天，从哪一页开始？',
      detail: latest?.note && !bm.privacyHideTitle ? `上次已完成「${latest.note}」` : '留白桌面，按自己的节奏开工。',
      pageLabel: '',
      nextPlan: '',
      pendingTasks: [],
      sourceRecord: latest
    };
  }

  if (bm.privacyHideTitle) {
    return {
      canResume: true,
      privacyHideTitle: true,
      ctaLabel: '继续上次的书签',
      headline: '上次的书签',
      detail: hasTasks ? `有 ${pendingTasks.length} 项待续任务（已隐藏标题）` : '已保留上次进度（已隐藏标题）',
      pageLabel: '',
      nextPlan: '',
      pendingTasks,
      sourceRecord: latest
    };
  }

  const headline = bm.pageLabel
    ? `从 ${bm.pageLabel} 继续`
    : bm.nextPlan
      ? bm.nextPlan
      : pendingTasks[0]?.text || '继续上次任务';

  const parts = [];
  if (bm.pageLabel && bm.nextPlan) parts.push(bm.nextPlan);
  if (hasTasks) {
    const sample = pendingTasks.slice(0, 2).map(t => t.text).join('、');
    parts.push(pendingTasks.length > 2 ? `${sample} 等 ${pendingTasks.length} 项` : sample);
  }
  const detail = parts.join(' · ') || '上次留下的书签仍在桌上。';

  return {
    canResume: true,
    privacyHideTitle: false,
    ctaLabel: '继续上次任务',
    headline,
    detail,
    pageLabel: bm.pageLabel,
    nextPlan: bm.nextPlan,
    pendingTasks,
    sourceRecord: latest
  };
}

export function mergeResumeTasks({existingDrafts = [], sourceTasks = [], bookmark = DEFAULT_BOOKMARK, existingNote = ''} = {}) {
  const bm = normalizeBookmark(bookmark);
  const currentDrafts = Array.isArray(existingDrafts) ? existingDrafts.map(t => ({...t})) : [];
  const seenIds = new Set(currentDrafts.map(t => t.id).filter(Boolean));
  const seenTexts = new Set(currentDrafts.map(t => String(t.text || '').trim().toLowerCase()).filter(Boolean));

  let addedCount = 0;
  for (const task of Array.isArray(sourceTasks) ? sourceTasks : []) {
    if (!task || task.done) continue;
    const text = cleanString(task.text, 120);
    if (!text) continue;
    const textKey = text.toLowerCase();
    if ((task.id && seenIds.has(task.id)) || seenTexts.has(textKey)) continue;
    const nextTask = {
      id: task.id || `resume-${addedCount + 1}`,
      text,
      done: false
    };
    currentDrafts.push(nextTask);
    seenIds.add(nextTask.id);
    seenTexts.add(textKey);
    addedCount += 1;
  }

  const trimmedExistingNote = cleanString(existingNote, 120);
  const suggestedNote = [bm.pageLabel, bm.nextPlan].filter(Boolean).join(' · ').slice(0, 120);
  const preservedDraftNote = Boolean(trimmedExistingNote);
  const note = preservedDraftNote ? trimmedExistingNote : suggestedNote;

  return {
    draftTasks: currentDrafts,
    note,
    addedCount,
    preservedDraftNote
  };
}

/**
 * M15 + M21 Multi-Chapter Observation Book (3 chapters × 3 study days = 9 cumulative days).
 * Preserves all Chapter 1 top-level fields for full backward compatibility.
 */
export function computeObservationBook(history, observationPref = DEFAULT_OBSERVATION_PREF) {
  const pref = normalizeObservationPref(observationPref);
  const days = effectiveStudyDays(history);
  const totalStudyDays = days.length;
  const totalProgress = Math.min(9, totalStudyDays);

  const chapters = OBSERVATION_CHAPTERS.map(def => {
    const chStage = Math.max(0, Math.min(3, totalStudyDays - def.dayOffset));
    const meta = def.stages[chStage];
    const dates = days.slice(def.dayOffset, def.dayOffset + 3).map(d => d.dateKey);
    return {
      id: def.id,
      short: def.short,
      chapterTitle: def.title,
      stage: chStage,
      requiredDays: 3,
      stepLabels: def.stepLabels,
      milestoneDates: dates,
      title: meta.title,
      subtitle: meta.subtitle,
      description: meta.description,
      completed: chStage >= 3,
      unlocked: totalStudyDays >= def.dayOffset
    };
  });

  const ch1 = chapters[0];
  const completedChapters = chapters.filter(c => c.completed);
  const activeChapter = chapters.find(c => !c.completed && c.unlocked) ?? chapters.at(-1);

  // Pick pinned chapter: if preferred pinned chapter is completed, use it; else fall back to highest completed chapter.
  const preferredPinned = chapters.find(c => c.id === pref.pinnedChapter && c.completed);
  const wallChapter = preferredPinned ?? completedChapters.at(-1) ?? null;

  const canPinToWall = completedChapters.length > 0;
  const pinnedToWall = pref.pinnedToWall;
  const wallVisible = Boolean(wallChapter && pinnedToWall);

  return {
    // Chapter 1 compatible fields
    chapter: activeChapter.id,
    chapterTitle: ch1.chapterTitle,
    stage: ch1.stage,
    totalStudyDays,
    totalProgress,
    requiredDays: 3,
    milestoneDates: ch1.milestoneDates,
    title: ch1.title,
    subtitle: ch1.subtitle,
    description: ch1.description,
    canPinToWall,
    pinnedToWall,
    pinnedChapter: wallChapter?.id ?? pref.pinnedChapter,
    wallVisible,
    wallChapter,
    activeChapter,
    chapters,
    completedChapters,
    fieldNotes: pref.fieldNotes,
    hasNewProgress: totalProgress > pref.lastViewedStage,
    keepsakes: [
      {id: 'cup', label: '鲸鱼瓷杯', unlocked: true, note: '陪你喝完每一段专注的温水'},
      {id: 'chime', label: '黄铜风铃', unlocked: totalStudyDays >= 1, note: totalStudyDays >= 1 ? '记下了第一天的海风' : '完成第 1 个学习日点亮'},
      {id: 'sketch', label: '灯塔速写', unlocked: ch1.completed, note: ch1.completed ? (wallVisible ? '已钉在花房照片墙上' : '首章已成画，可钉上墙') : '完成第 3 个学习日解锁挂画'},
      {id: 'hydrangea', label: '干花书签', unlocked: chapters[1].completed, note: chapters[1].completed ? '窗台绣球已压进书页' : '累计第 6 个学习日解锁'}
    ]
  };
}

export function renderChapterSvg(chapterId = 1, stage = 0, {isNight = false} = {}) {
  const ch = Number(chapterId) || 1;
  if (ch === 2) return renderHydrangeaSvg(stage, {isNight});
  if (ch === 3) return renderWhaleNightSvg(stage, {isNight});
  return renderObservationSvg(stage, {isNight});
}

function renderHydrangeaSvg(stage, {isNight = false} = {}) {
  const s = Math.max(0, Math.min(3, Number(stage) || 0));
  const bgTop = isNight ? '#1e3046' : '#fbf7ec';
  const bgBot = isNight ? '#28455c' : '#dcece7';
  const ink = isNight ? '#c8dde6' : '#355c61';

  const leaves = s >= 1 ? `
    <g class="obs-layer-leaves" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round">
      <path d="M188 134L198 92H302L312 134Z" fill="#c77b58"/>
      <path d="M190 92H310V102H190Z" fill="#d98c67"/>
      <path d="M250 92C236 74 210 66 184 72C202 88 228 94 250 92Z" fill="#5e9477"/>
      <path d="M250 92C264 74 290 66 318 72C298 88 272 94 250 92Z" fill="#4f8569"/>
      <path d="M250 92V56" stroke="#47745c" stroke-width="2.4"/>
    </g>` : `
    <g class="obs-layer-blank" fill="none" stroke="${ink}" stroke-width="1.2" stroke-dasharray="4 6" opacity=".42">
      <path d="M192 132L200 94H300L308 132Z"/>
      <circle cx="250" cy="58" r="24"/>
    </g>`;

  const blooms = s >= 2 ? `
    <g class="obs-layer-blooms" stroke="${isNight ? '#182b40' : '#2a4d6e'}" stroke-width="1.4">
      <circle cx="222" cy="56" r="19" fill="#6b96d6"/>
      <circle cx="250" cy="44" r="23" fill="#82ace3"/>
      <circle cx="278" cy="57" r="19" fill="#9299dc"/>
      <circle cx="236" cy="68" r="16" fill="#a8c9f0"/>
      <circle cx="264" cy="68" r="16" fill="#b4b8eb"/>
      <circle cx="250" cy="56" r="14" fill="#d5e5f9"/>
      <g fill="#fff8de" stroke="none">
        <circle cx="242" cy="42" r="2.2"/><circle cx="256" cy="54" r="2.2"/>
        <circle cx="222" cy="56" r="2"/><circle cx="277" cy="56" r="2"/>
      </g>
    </g>` : '';

  const butterfly = s >= 3 ? `
    <g class="obs-layer-butterfly">
      <path d="M332 38C322 22 308 24 314 40C306 46 318 56 332 45C346 56 358 46 350 40C356 24 342 22 332 38Z" fill="#fffaf0" stroke="#53788f" stroke-width="1.4"/>
      <path d="M332 35V48" stroke="#365468" stroke-width="1.6"/>
      <g fill="#fffef8" opacity=".88">
        <circle cx="212" cy="47" r="2.5"/><circle cx="268" cy="39" r="2.2"/><circle cx="290" cy="63" r="2"/>
      </g>
      <path d="M92 48Q126 38 158 48M364 62Q398 52 436 60" fill="none" stroke="${ink}" stroke-width="1.2" opacity=".45" stroke-linecap="round"/>
    </g>` : '';

  return `<svg viewBox="0 0 500 148" role="img" aria-label="灯塔观察簿第二章窗台绣球花，当前第 ${s} 阶段">
    <defs><linearGradient id="obs-hyd-${s}-${isNight ? 'n' : 'd'}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${bgTop}"/><stop offset="1" stop-color="${bgBot}"/></linearGradient></defs>
    <path d="M0 0H500V138L420 133L342 142L194 135L100 143L0 135Z" fill="url(#obs-hyd-${s}-${isNight ? 'n' : 'd'})"/>
    <path d="M0 116H500" stroke="${ink}" stroke-width="1.2" opacity=".35"/>
    ${leaves}${blooms}${butterfly}
  </svg>`;
}

function renderWhaleNightSvg(stage, {isNight = false} = {}) {
  const s = Math.max(0, Math.min(3, Number(stage) || 0));
  const topCol = isNight ? '#112238' : '#1b3554';
  const botCol = isNight ? '#214262' : '#356082';

  const stars = s >= 1 ? `
    <g class="obs-layer-stars">
      <circle cx="386" cy="34" r="14" fill="#ffe7ad" opacity=".9"/>
      <circle cx="392" cy="30" r="12" fill="${topCol}"/>
      <g fill="#fff6da" opacity=".85">
        <circle cx="72" cy="28" r="1.8"/><circle cx="132" cy="42" r="1.4"/><circle cx="204" cy="22" r="2"/>
        <circle cx="290" cy="34" r="1.6"/><circle cx="446" cy="48" r="1.8"/><circle cx="164" cy="58" r="1.3"/>
      </g>
      <path d="M0 98H500M24 114H152M210 120H372M340 108H476" stroke="#9ec4df" stroke-width="1.4" opacity=".48" stroke-linecap="round"/>
    </g>` : `
    <g class="obs-layer-blank" fill="none" stroke="#9ec4df" stroke-width="1.2" stroke-dasharray="4 6" opacity=".45">
      <path d="M24 98H476"/><circle cx="386" cy="36" r="14"/>
    </g>`;

  const sail = s >= 2 ? `
    <g class="obs-layer-sail">
      <path d="M104 97L120 56L134 97Z" fill="#f7efda" opacity=".9"/>
      <path d="M98 97H140L133 105H105Z" fill="#172d44"/>
      <path d="M106 111H134" stroke="#f3d699" stroke-width="1.6" opacity=".6"/>
    </g>` : '';

  const whale = s >= 3 ? `
    <g class="obs-layer-whale">
      <path d="M196 102C212 62 276 48 318 68C342 80 356 96 368 90C362 104 342 110 318 104C284 96 238 98 196 102Z" fill="#5e92c9" stroke="#d9edff" stroke-width="1.5"/>
      <path d="M358 92C368 78 384 74 394 80C382 88 378 96 392 104C378 106 366 100 358 92Z" fill="#77a9dc"/>
      <g fill="#e6f5ff" opacity=".88">
        <circle cx="242" cy="52" r="2.6"/><circle cx="256" cy="44" r="2"/><circle cx="228" cy="60" r="1.8"/>
      </g>
      <path d="M204 108Q264 101 344 109" fill="none" stroke="#ffe5a3" stroke-width="2" opacity=".75" stroke-linecap="round"/>
    </g>` : '';

  return `<svg viewBox="0 0 500 148" role="img" aria-label="灯塔观察簿第三章月下鲸歌，当前第 ${s} 阶段">
    <defs><linearGradient id="obs-whl-${s}-${isNight ? 'n' : 'd'}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${topCol}"/><stop offset="1" stop-color="${botCol}"/></linearGradient></defs>
    <path d="M0 0H500V138L422 133L344 142L195 135L102 143L0 135Z" fill="url(#obs-whl-${s}-${isNight ? 'n' : 'd'})"/>
    ${stars}${sail}${whale}
  </svg>`;
}

/**
 * M15: Hand-drawn SVG for the 3 cumulative stages of Chapter 1 ("窗外的灯塔").
 */
export function renderObservationSvg(stage, {isNight = false} = {}) {
  const s = Math.max(0, Math.min(3, Number(stage) || 0));
  const skyTop = isNight ? '#1c3550' : '#f8f6ea';
  const skyBot = isNight ? '#2b526e' : '#c6e2df';
  const ink = isNight ? '#c8dde6' : '#3d6b73';
  const islandFill = isNight ? '#355966' : '#85aba3';
  const towerFill = isNight ? '#dce6ec' : '#fffbed';
  const roofFill = isNight ? '#a35140' : '#b85c47';
  const cottageFill = isNight ? '#8ea09c' : '#ebd6b1';

  const coastGroup = s >= 1 ? `
    <g class="obs-layer-coast" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round">
      <path d="M0 94Q24 91 84 93T222 94M292 93L500 91M0 76Q34 62 60 80Q80 75 106 86Q136 77 162 88M354 90L402 72L420 77L444 65L500 75" opacity=".55"/>
      <path d="M16 110L76 108M442 103L496 104M374 122L452 119M194 126L318 123M44 126L156 123M138 105L382 105M228 111H279M305 130H344M395 110H422" opacity=".78"/>
      <path d="M94 103L136 86L164 88L192 78Q218 74 252 77L274 74L306 80L325 92L340 91L362 103Z" fill="${islandFill}" stroke-linejoin="round"/>
      <path d="M138 101L170 94L183 95L209 86L248 91L291 85L316 99M204 94L194 103M300 94L311 103" opacity=".82"/>
      <path d="M52 44q11 -6 19 3q4 -9 15 -7M108 29q6 -3 10 2q2 -5 7 -4" opacity=".72"/>
    </g>` : `
    <g class="obs-layer-blank" fill="none" stroke="${ink}" stroke-width="1.2" stroke-dasharray="4 6" opacity=".42">
      <path d="M24 103H476"/>
      <circle cx="243" cy="58" r="22"/>
    </g>`;

  const towerGroup = s >= 2 ? `
    <g class="obs-layer-tower" stroke="${isNight ? '#132838' : '#285269'}" stroke-width="2" fill="${towerFill}" stroke-linejoin="round">
      <path d="M230 78L236 38L250 38L256 77Z"/>
      <path d="M227 39H259M235 39V28H251V39"/>
      <path d="M231 28L243 19L255 28Z" fill="${roofFill}"/>
      <path d="M242 78V68H247V78M241 47H245M241 57H245"/>
      <path d="M174 80V66H202V77"/>
      <path d="M168 66L187 55L208 66Z" fill="${cottageFill}"/>
    </g>` : '';

  const beaconGroup = s >= 3 ? `
    <g class="obs-layer-beacon">
      <path d="M243 34L472 12L464 60Z" fill="#f3cc75" opacity="${isNight ? '.72' : '.52'}"/>
      <circle cx="243" cy="33" r="6" fill="#f6b441"/>
      <circle cx="243" cy="33" r="12" fill="#ffe29c" opacity=".35"/>
      <path d="M258 111H308M293 118H332M341 114H356" stroke="#e8a43f" stroke-width="2.8" stroke-linecap="round"/>
    </g>` : '';

  return `<svg viewBox="0 0 500 148" role="img" aria-label="灯塔观察簿首章插画，当前进度第 ${s} 阶段（共 3 阶段）">
    <defs>
      <linearGradient id="obs-wash-${s}-${isNight ? 'n' : 'd'}" x1="0" x2="0" y1="0" y2="1">
        <stop stop-color="${skyTop}"/>
        <stop offset="1" stop-color="${skyBot}"/>
      </linearGradient>
    </defs>
    <path d="M0 0H500V138L422 133L344 142L195 135L102 143L0 135Z" fill="url(#obs-wash-${s}-${isNight ? 'n' : 'd'})"/>
    ${coastGroup}
    ${towerGroup}
    ${beaconGroup}
  </svg>`;
}

/**
 * Producer retention helper: summarize cumulative study milestones and next gentle goal.
 */
export function computeStudySummary(history, book) {
  const days = effectiveStudyDays(history);
  const totalMs = days.reduce((sum, d) => sum + d.ms, 0);
  const totalSessions = days.reduce((sum, d) => sum + d.sessions, 0);
  const totalFocusMinutes = Math.floor(totalMs / 60000);
  const totalStudyDays = days.length;
  const progress = Math.min(9, totalStudyDays);
  const progressRatio = +(progress / 9).toFixed(3);

  let nextMilestoneText = '三章 9 笔已全部绘成，可以随时换画钉上照片墙。';
  if (progress < 9) {
    const nextChapter = book?.chapters?.find(c => !c.completed) ?? OBSERVATION_CHAPTERS[0];
    const nextStrokeIdx = Math.min(2, nextChapter.stage ?? 0);
    const strokeName = nextChapter.stepLabels?.[nextStrokeIdx] ?? '下一笔';
    const title = nextChapter.chapterTitle ?? nextChapter.title ?? '灯塔观察簿';
    nextMilestoneText = `下次再来 1 个学习日，就能点亮「${title}」的「${strokeName}」`;
  }

  return {
    totalStudyDays,
    totalFocusMinutes,
    totalSessions,
    progress,
    progressRatio,
    nextMilestoneText
  };
}

/**
 * Producer emotional continuity: Xiaoshen's quiet 1-line windowsill note reacting
 * to time-of-day, weather, seat, and recent field stamp — zero guilt or urging.
 */
export function composeWindowNote({book, atmo = {}, seat = 'sofa'} = {}) {
  const slot = atmo.slotId ?? 'afternoon';
  const weather = atmo.weatherId ?? 'clear';
  const lastStamp = book?.fieldNotes?.[0]?.stampId ?? null;
  const days = book?.totalStudyDays ?? 0;

  if (weather === 'drizzle' && slot === 'dusk') {
    return '雨丝斜打在玻璃上，我把灯芯调暖了一点，随时可以接着翻下一页。';
  }
  if (weather === 'storm') {
    return '外面海风和雨声都不小，花房里很暖和，按自己的节奏慢慢学就好。';
  }
  if (weather === 'mist' && slot === 'dawn') {
    return '清晨海湾还有一层薄雾，你今天坐下来得真早，先喝口温水吧。';
  }
  if (lastStamp === 'breakthrough') {
    return '上次你标下「攻克难点」的那一段，今天再翻起来一定会顺手很多。';
  }
  if (days >= 9) {
    return '观察簿的三章都画满啦，但窗外的海风和书桌一直为你留着位置。';
  }
  if (days >= 3 && seat === 'computer') {
    return '拱龛书桌的台灯已经亮好了，我在旁边陪你敲完这一段。';
  }
  if (slot === 'midnight' || slot === 'evening') {
    return '夜湾已经安静下来了，这一段学完记得早点歇歇眼睛。';
  }
  if (days === 0) {
    return '书桌和海湾都准备好了，先安心坐完第一段 25 分钟，我帮你落第一笔海岸线。';
  }
  return '窗台上的绣球被海风吹得轻轻晃，今天也一起安静学一会儿吧。';
}
