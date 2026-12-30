import {effectiveStudyDays} from './lighthouse-book.js';

export const SEASONAL_CHAPTERS = [
  {
    id: 'spring',
    seasonName: '春',
    months: [3, 4, 5],
    short: '春 · 樱风',
    title: '樱风海岬',
    subtitle: '3–5 月当季特辑',
    stepLabels: ['春湾', '樱枝', '落瓣'],
    stages: [
      {stage: 0, title: '春雾待散', desc: '在春天完成第一个有效学习日，小深会在画纸上落第一笔淡青春湾。'},
      {stage: 1, title: '第一笔 · 淡青春湾', desc: '南风吹软了海面，远山泛出一层新绿。'},
      {stage: 2, title: '第二笔 · 探窗樱枝', desc: '一枝粉白山樱斜斜伸到玻璃窗外，陪着翻页声轻晃。'},
      {stage: 3, title: '第三笔 · 樱吹雪海岬', desc: '细碎花瓣乘着海风掠过灯塔与书桌——春天的限定章节画满啦。'}
    ]
  },
  {
    id: 'summer',
    seasonName: '夏',
    months: [6, 7, 8],
    short: '夏 · 风铃',
    title: '盛夏风铃',
    subtitle: '6–8 月当季特辑',
    stepLabels: ['云海', '风铃', '夏萤'],
    stages: [
      {stage: 0, title: '白昼留白', desc: '在盛夏坐下完成第一轮专注，记下夏天的海风与积雨云。'},
      {stage: 1, title: '第一笔 · 积雨云海', desc: '蓬松的白云在远海堆成山峰，阳光把窗台照得透亮。'},
      {stage: 2, title: '第二笔 · 玻璃风铃', desc: '屋檐挂起一只海蓝色玻璃风铃，微风一过就轻响一声。'},
      {stage: 3, title: '第三笔 · 萤火与夏夜星河', desc: '傍晚的暖风里浮起几点萤火，把一整个盛夏的努力都收进画里。'}
    ]
  },
  {
    id: 'autumn',
    seasonName: '秋',
    months: [9, 10, 11],
    short: '秋 · 银杏',
    title: '银杏灯塔',
    subtitle: '9–11 月当季特辑',
    stepLabels: ['秋山', '银杏', '归帆'],
    stages: [
      {stage: 0, title: '秋纸初展', desc: '秋天最适合长周期沉淀，完成首个秋日学习日即可落笔。'},
      {stage: 1, title: '第一笔 · 琥珀秋山', desc: '海湾对岸的树林染上暖橘与栗棕，风变得清爽起来。'},
      {stage: 2, title: '第二笔 · 窗畔金杏', desc: '几片扇形银杏叶贴在玻璃边，像夹进书里的金色书签。'},
      {stage: 3, title: '第三笔 · 落日归帆', desc: '橘金余晖铺满海面，一叶白帆载着收获的秋日慢慢回港。'}
    ]
  },
  {
    id: 'winter',
    seasonName: '冬',
    months: [12, 1, 2],
    short: '冬 · 初雪',
    title: '初雪围炉',
    subtitle: '12–2 月当季特辑',
    stepLabels: ['初雪', '茶雾', '雪夜灯'],
    stages: [
      {stage: 0, title: '冬海留白', desc: '冬天的花房格外安静温暖，完成第一个冬日学习日即可落笔。'},
      {stage: 1, title: '第一笔 · 海岸初雪', desc: '细白雪粒轻轻落在围栏和远岛礁石上，世界一下子安静下来。'},
      {stage: 2, title: '第二笔 · 暖灯与茶雾', desc: '书桌台灯亮起暖黄光晕，瓷杯上升起一缕细白的热茶雾气。'},
      {stage: 3, title: '第三笔 · 雪夜灯塔与鲸歌', desc: '漫天柔雪中灯塔静静旋转，远海传回温柔回声——冬日特辑完成。'}
    ]
  }
];

export function currentSeasonId(now = new Date()) {
  const m = (now instanceof Date ? now : new Date(now)).getMonth() + 1;
  if (m >= 3 && m <= 5) return 'spring';
  if (m >= 6 && m <= 8) return 'summer';
  if (m >= 9 && m <= 11) return 'autumn';
  return 'winter';
}

export function getSeasonalChapterDef(seasonId) {
  return SEASONAL_CHAPTERS.find(s => s.id === seasonId) ?? SEASONAL_CHAPTERS[0];
}

export function computeSeasonalChapters(history, {now = new Date(), previewDays = null} = {}) {
  const days = effectiveStudyDays(history);
  const activeSeasonId = currentSeasonId(now);
  const isPreview = previewDays !== null && Number.isFinite(Number(previewDays));
  const previewStage = isPreview ? Math.min(3, Math.floor(Math.max(0, Number(previewDays)) / 3)) : null;

  const chapters = SEASONAL_CHAPTERS.map(def => {
    const matchedDates = days
      .filter(d => {
        const month = Number(d.dateKey.split('-')[1]);
        return def.months.includes(month);
      })
      .map(d => d.dateKey);

    const actualStage = Math.min(3, matchedDates.length);
    const stage = isPreview ? Math.max(actualStage, previewStage) : actualStage;
    const meta = def.stages[stage];

    return {
      id: def.id,
      seasonName: def.seasonName,
      short: def.short,
      title: def.title,
      subtitle: def.subtitle,
      isCurrentSeason: def.id === activeSeasonId,
      stepLabels: def.stepLabels,
      milestoneDates: matchedDates.slice(0, 3),
      actualDays: matchedDates.length,
      stage,
      completed: stage >= 3,
      stageTitle: meta.title,
      description: meta.desc
    };
  });

  const current = chapters.find(c => c.id === activeSeasonId) ?? chapters[0];
  return {
    activeSeasonId,
    current,
    chapters,
    completedCount: chapters.filter(c => c.completed).length
  };
}

export function renderSeasonalSvg(seasonId = 'winter', stage = 0, {isNight = false} = {}) {
  const s = Math.max(0, Math.min(3, Number(stage) || 0));

  if (seasonId === 'spring') {
    const top = isNight ? '#1e2c45' : '#fdf4f2';
    const bot = isNight ? '#334866' : '#d5eae8';
    const sea = s >= 1 ? `<path d="M0 98H500V148H0Z" fill="${isNight ? '#24455d' : '#8ac3c7'}" opacity=".72"/><path d="M0 86Q85 68 175 84T360 82T500 78V98H0Z" fill="${isNight ? '#31545c' : '#8cb9a2'}"/>` : `<path d="M24 98H476" stroke="#7c9ea2" stroke-dasharray="4 6" opacity=".5"/>`;
    const branch = s >= 2 ? `<g><path d="M500 22Q420 34 340 58M398 42Q376 26 352 24" fill="none" stroke="#6c4d43" stroke-width="3.2" stroke-linecap="round"/><g fill="#f7c8d2" stroke="#d98ea0" stroke-width=".8"><circle cx="348" cy="56" r="10"/><circle cx="372" cy="48" r="12"/><circle cx="396" cy="42" r="11"/><circle cx="358" cy="28" r="9"/><circle cx="424" cy="34" r="12"/><circle cx="454" cy="28" r="10"/></g></g>` : '';
    const petals = s >= 3 ? `<g fill="#ffdbe4" opacity=".92"><ellipse cx="290" cy="64" rx="5" ry="2.6" transform="rotate(-24 290 64)"/><ellipse cx="242" cy="78" rx="4.5" ry="2.4" transform="rotate(18 242 78)"/><ellipse cx="188" cy="52" rx="4" ry="2.2" transform="rotate(-35 188 52)"/><ellipse cx="144" cy="86" rx="5" ry="2.5" transform="rotate(14 144 86)"/><ellipse cx="312" cy="96" rx="4.2" ry="2.2" transform="rotate(-12 312 96)"/></g>` : '';
    return `<svg viewBox="0 0 500 148" role="img" aria-label="四季特辑春·樱风海岬第 ${s} 阶段"><defs><linearGradient id="sea-sp-${s}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bot}"/></linearGradient></defs><rect width="500" height="148" fill="url(#sea-sp-${s})"/>${sea}${branch}${petals}</svg>`;
  }

  if (seasonId === 'summer') {
    const top = isNight ? '#152842' : '#d4ecfa';
    const bot = isNight ? '#214764' : '#f8f5e6';
    const clouds = s >= 1 ? `<g fill="${isNight ? '#2d4d6d' : '#ffffff'}" opacity=".9"><circle cx="110" cy="76" r="24"/><circle cx="138" cy="64" r="30"/><circle cx="172" cy="74" r="24"/><circle cx="352" cy="72" r="22"/><circle cx="380" cy="62" r="26"/></g><path d="M0 98H500V148H0Z" fill="${isNight ? '#1b415e' : '#57a8c2'}" opacity=".8"/>` : `<path d="M24 98H476" stroke="#5b96ab" stroke-dasharray="4 6" opacity=".5"/>`;
    const chime = s >= 2 ? `<g><path d="M250 0V24" stroke="#9b7b4c" stroke-width="1.8"/><path d="M234 44A16 18 0 0 1 266 44Z" fill="#77bce0" fill-opacity=".75" stroke="#2c6680" stroke-width="1.6"/><path d="M250 44V66" stroke="#d49e54" stroke-width="1.4"/><rect x="242" y="66" width="16" height="28" rx="2" fill="#fff7e2" stroke="#c88d55" stroke-width="1.2"/></g>` : '';
    const fireflies = s >= 3 ? `<g fill="#ffe98a"><circle cx="96" cy="54" r="3"/><circle cx="184" cy="40" r="2.4"/><circle cx="318" cy="46" r="3.2"/><circle cx="412" cy="66" r="2.6"/><circle cx="294" cy="82" r="2.2"/><circle cx="142" cy="90" r="2.4"/></g>` : '';
    return `<svg viewBox="0 0 500 148" role="img" aria-label="四季特辑夏·盛夏风铃第 ${s} 阶段"><defs><linearGradient id="sea-su-${s}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bot}"/></linearGradient></defs><rect width="500" height="148" fill="url(#sea-su-${s})"/>${clouds}${chime}${fireflies}</svg>`;
  }

  if (seasonId === 'autumn') {
    const top = isNight ? '#25263d' : '#fbead3';
    const bot = isNight ? '#443546' : '#f2c799';
    const hills = s >= 1 ? `<path d="M0 94Q110 64 230 88T500 80V104H0Z" fill="${isNight ? '#563c3a' : '#c77c4e'}" opacity=".78"/><path d="M0 100H500V148H0Z" fill="${isNight ? '#2b3e52' : '#7ea2ae'}" opacity=".78"/>` : `<path d="M24 100H476" stroke="#a6724c" stroke-dasharray="4 6" opacity=".5"/>`;
    const ginkgo = s >= 2 ? `<g fill="#e8b24c" stroke="#9e6d24" stroke-width="1.2"><path d="M74 44C62 24 86 18 92 38C96 22 116 26 100 44Z"/><path d="M126 62C116 46 134 42 138 56C142 44 156 48 144 62Z"/><path d="M402 48C390 28 414 22 420 42C426 24 446 30 428 48Z"/></g>` : '';
    const sail = s >= 3 ? `<g><circle cx="268" cy="74" r="18" fill="#ffd482" opacity=".82"/><path d="M312 102L326 66L340 102Z" fill="#fff7e6"/><path d="M306 102H346L339 109H313Z" fill="#5e3a28"/><path d="M236 112H304M252 120H292" stroke="#ffe09e" stroke-width="2.2" stroke-linecap="round" opacity=".8"/></g>` : '';
    return `<svg viewBox="0 0 500 148" role="img" aria-label="四季特辑秋·银杏灯塔第 ${s} 阶段"><defs><linearGradient id="sea-au-${s}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bot}"/></linearGradient></defs><rect width="500" height="148" fill="url(#sea-au-${s})"/>${hills}${ginkgo}${sail}</svg>`;
  }

  // winter
  const top = isNight ? '#132238' : '#dde8f2';
  const bot = isNight ? '#243c59' : '#f4f6f8';
  const snow = s >= 1 ? `<path d="M0 98H500V148H0Z" fill="${isNight ? '#1c3552' : '#7ba0b8'}" opacity=".82"/><path d="M84 98Q160 72 246 82T392 98Z" fill="${isNight ? '#879fb5' : '#ffffff'}" opacity=".92"/><g fill="#ffffff" opacity=".88"><circle cx="64" cy="34" r="2.2"/><circle cx="148" cy="24" r="2.6"/><circle cx="226" cy="48" r="2"/><circle cx="332" cy="30" r="2.5"/><circle cx="424" cy="42" r="2.2"/><circle cx="468" cy="68" r="2"/></g>` : `<path d="M24 98H476" stroke="#7d98b0" stroke-dasharray="4 6" opacity=".5"/>`;
  const cup = s >= 2 ? `<g><rect x="356" y="102" width="32" height="24" rx="5" fill="#fbf5e6" stroke="#536b7c" stroke-width="1.6"/><path d="M388 108A7 7 0 0 1 388 120" fill="none" stroke="#536b7c" stroke-width="1.6"/><path d="M366 96Q362 86 368 78M378 96Q382 86 376 76" fill="none" stroke="#fff6e2" stroke-width="1.8" stroke-linecap="round" opacity=".85"/></g>` : '';
  const beacon = s >= 3 ? `<g><path d="M214 82L219 48H231L236 82Z" fill="#fffaf0" stroke="#345066" stroke-width="1.6"/><path d="M216 48L225 38L234 48Z" fill="#b85442"/><path d="M225 45L454 22L446 66Z" fill="#ffe194" opacity=".48"/><circle cx="225" cy="45" r="5" fill="#ffca57"/></g>` : '';
  return `<svg viewBox="0 0 500 148" role="img" aria-label="四季特辑冬·初雪围炉第 ${s} 阶段"><defs><linearGradient id="sea-wi-${s}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bot}"/></linearGradient></defs><rect width="500" height="148" fill="url(#sea-wi-${s})"/>${snow}${cup}${beacon}</svg>`;
}
