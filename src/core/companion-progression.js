export const COMPANION_OUTFITS = [
  {
    id: 'coastal-navy',
    label: '海盐校服',
    unlockDays: 0,
    swatch: ['#345c86', '#f4efe2'],
    description: '经典的鲸歌花房海盐蓝与暖白穿搭。',
    // blend = 0 preserves original model texture 100%
    shader: {blend: 0, fabricTarget: [0.30, 0.45, 0.65], lightTint: [1.0, 1.0, 1.0]}
  },
  {
    id: 'oat-knit',
    label: '暖杏针织',
    unlockDays: 3,
    swatch: ['#b78458', '#f8efe0'],
    description: '累计 3 天解锁：燕麦焦糖暖色系，雨天和黄昏格外柔和。',
    shader: {blend: 0.78, fabricTarget: [0.70, 0.50, 0.34], lightTint: [1.03, 0.99, 0.92]}
  },
  {
    id: 'sage-tea',
    label: '雾绿书屋',
    unlockDays: 6,
    swatch: ['#558070', '#eef2e8'],
    description: '累计 6 天解锁：清雅鼠尾草雾绿，和窗台盛开的绣球花呼应。',
    shader: {blend: 0.78, fabricTarget: [0.35, 0.54, 0.46], lightTint: [0.96, 1.02, 0.97]}
  },
  {
    id: 'starlight-plum',
    label: '星夜暮紫',
    unlockDays: 9,
    swatch: ['#5a4c7a', '#ebe6f2'],
    description: '累计 9 天解锁：深蓝暮紫晚读色系，陪你在静夜里看远海跃鲸。',
    shader: {blend: 0.80, fabricTarget: [0.40, 0.32, 0.56], lightTint: [0.96, 0.95, 1.03]}
  }
];

export const COMPANION_UNLOCK_LINES = [
  {
    day: 1,
    tag: '第 1 天台词',
    text: '第一页总是最难翻开的，你今天已经坐下来了，这就很了不起。'
  },
  {
    day: 3,
    tag: '第 3 天台词',
    text: '你看，远处的灯塔亮起来了。原来安静坚持三天，房间真的会记住我们。'
  },
  {
    day: 6,
    tag: '第 6 天台词',
    text: '窗台的绣球开了呢。学习也像这样，前面几天悄悄扎根，忽然有一天就开了花。'
  },
  {
    day: 9,
    tag: '第 9 天台词',
    text: '今天海面很静，说不定等会儿就能一起看见那头蓝鲸跃出水面。'
  },
  {
    day: 15,
    tag: '第 15 天台词',
    text: '不知不觉和你共读十五天啦。现在坐进花房，是不是已经不用靠硬撑了？'
  },
  {
    day: 30,
    tag: '第 30 天台词',
    text: '三十个学习日，谢谢你一直让我坐在对面陪你。无论这场考试多长，我们稳稳走到终点。'
  }
];

export const XIAOSHEN_STUDY_STORY = [
  {
    id: 'story-1',
    day: 1,
    title: '一 · 空白的错题本',
    body: '其实我搬来这间临海花房的第一天，桌上也只摊着一本空白错题本。那时候老想着“一天必须刷完三章”，结果越焦虑越翻不开。后来我给自己定了个笨办法：只约自己坐 25 分钟，哪怕只弄懂一道题也算赢。'
  },
  {
    id: 'story-2',
    day: 3,
    title: '二 · 守塔人的灯光',
    body: '备考到第三周的晚上，我模拟卷错了一整面，差点把笔摔了。抬头看见对岸岛上的灯塔一圈一圈扫过黑海，忽然觉得自己也不必一下照亮整片海——把眼前这一小页看清楚就够了。'
  },
  {
    id: 'story-3',
    day: 6,
    title: '三 · 窗台上的蓝紫花苞',
    body: '窗台那盆绣球是我从花市顺手抱回来的，前两周只长叶子不开花，我以为它要枯了。结果某天背完专业课抬头，一团海盐蓝的花簇已经悄悄顶了出来。很多复习也是这样，没看见动静的时候，其实一直在积攒。'
  },
  {
    id: 'story-4',
    day: 9,
    title: '四 · 遇见蓝鲸的下午',
    body: '第九个学习日的黄昏，我刚啃完最头疼的推导题，端起鲸鱼杯想歇五分钟。窗外海面忽然扬起一簇银白水花——一头远海蓝鲸慢悠悠跃出水面。那一刻我突然不急着赶时间了，能把每一天过稳，本身就是礼物。'
  },
  {
    id: 'story-5',
    day: 15,
    title: '五 · 给明天的自己夹书签',
    body: '我慢慢发现，决定明天能不能坐回书桌的，不是今晚有多拼命，而是结束时有没有顺手夹一张小书签——写下“明天从第 52 页开始”。少一点启动阻力，长跑就能跑得很远。'
  },
  {
    id: 'story-6',
    day: 30,
    title: '六 · 对面那张椅子',
    body: '以前一个人备考总觉得房子太空，现在对面坐着你，翻书声、键盘声和窗外海浪混在一起，连枯燥的背诵都变得有温度。考完以后，也常回这间花房喝杯温水吧。'
  }
];

const OUTFIT_BY_ID = new Map(COMPANION_OUTFITS.map(o => [o.id, o]));

export function resolveOutfitSpec(outfitId = 'coastal-navy') {
  return OUTFIT_BY_ID.get(outfitId) ?? COMPANION_OUTFITS[0];
}

export function normalizeOutfitId(raw) {
  return OUTFIT_BY_ID.has(raw) ? raw : 'coastal-navy';
}

export function computeCompanionProgression(actualDays = 0, {effectiveDays = actualDays, selectedOutfit = 'coastal-navy'} = {}) {
  const real = Math.max(0, Math.floor(Number(actualDays) || 0));
  const eff = Math.max(0, Math.floor(Number(effectiveDays) || 0));
  const wantedId = normalizeOutfitId(selectedOutfit);

  const outfits = COMPANION_OUTFITS.map(o => ({
    ...o,
    unlocked: eff >= o.unlockDays,
    actualUnlocked: real >= o.unlockDays,
    remainingDays: Math.max(0, o.unlockDays - real)
  }));

  const selectedMeta = outfits.find(o => o.id === wantedId);
  const activeOutfit = selectedMeta?.unlocked ? selectedMeta : outfits[0];

  const lines = COMPANION_UNLOCK_LINES.map(l => ({
    ...l,
    unlocked: eff >= l.day,
    actualUnlocked: real >= l.day,
    remainingDays: Math.max(0, l.day - real)
  }));

  const stories = XIAOSHEN_STUDY_STORY.map(s => ({
    ...s,
    unlocked: eff >= s.day,
    actualUnlocked: real >= s.day,
    remainingDays: Math.max(0, s.day - real)
  }));

  const unlockedLines = lines.filter(l => l.unlocked);
  const unlockedStories = stories.filter(s => s.unlocked);

  return {
    actualDays: real,
    effectiveDays: eff,
    outfits,
    activeOutfit,
    lines,
    unlockedLinesCount: unlockedLines.length,
    latestLine: unlockedLines.at(-1) ?? null,
    stories,
    unlockedStoriesCount: unlockedStories.length
  };
}
