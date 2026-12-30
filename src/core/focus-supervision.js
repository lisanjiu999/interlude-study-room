// Local study supervision state machine & Windows active-window classifier.
// Pure module so all detection rules, debounce thresholds, and reminders are unit-testable.

export const SUPERVISION_THRESHOLDS = {
  gentle: {
    distractedMs: 12000,
    phoneMs: 6000,
    drowsyMs: 6000,
    awayMs: 20000,
    gamingMs: 10000,
    yawDeg: 32,
    pitchDownDeg: 28,
    pitchUpDeg: 24,
    blinkScore: 0.6
  },
  normal: {
    distractedMs: 8000,
    phoneMs: 3500,
    drowsyMs: 4000,
    awayMs: 12000,
    gamingMs: 6000,
    yawDeg: 26,
    pitchDownDeg: 24,
    pitchUpDeg: 20,
    blinkScore: 0.55
  },
  strict: {
    distractedMs: 5000,
    phoneMs: 2000,
    drowsyMs: 2800,
    awayMs: 8000,
    gamingMs: 4000,
    yawDeg: 20,
    pitchDownDeg: 20,
    pitchUpDeg: 17,
    blinkScore: 0.5
  }
};

export function defaultSupervisionPref() {
  return {
    windowMonitor: true,
    voiceRemind: true,
    onlyDuringFocus: false,
    sensitivity: 'normal',
    cooldownSec: 45,
    customBlockWords: '',
    customAllowWords: ''
  };
}

export function normalizeSupervisionPref(raw) {
  const base = defaultSupervisionPref();
  if (!raw || typeof raw !== 'object') return base;
  const sensitivity = raw.sensitivity in SUPERVISION_THRESHOLDS ? raw.sensitivity : base.sensitivity;
  const cooldownNum = Number(raw.cooldownSec);
  const cooldownSec = Number.isFinite(cooldownNum) ? Math.max(15, Math.min(300, Math.round(cooldownNum))) : base.cooldownSec;
  return {
    windowMonitor: raw.windowMonitor !== false,
    voiceRemind: raw.voiceRemind !== false,
    onlyDuringFocus: Boolean(raw.onlyDuringFocus),
    sensitivity,
    cooldownSec,
    customBlockWords: typeof raw.customBlockWords === 'string' ? raw.customBlockWords.slice(0, 300) : '',
    customAllowWords: typeof raw.customAllowWords === 'string' ? raw.customAllowWords.slice(0, 300) : ''
  };
}

export function parseKeywordList(raw) {
  return String(raw ?? '')
    .split(/[\n,，、;；]+/)
    .map(item => item.trim().toLowerCase())
    .filter(item => item.length >= 2);
}

// Known game executables & launchers (case-insensitive substring or exact stem match).
const GAME_PROCESS_PATTERNS = [
  'yuanshen', 'genshinimpact', 'starrail', 'zenlesszonezero', 'client-win64-shipping',
  'league of legends', 'leagueclient', 'valorant', 'riotclient', 'cs2', 'csgo', 'dota2',
  'minecraft', 'javaw', 'overwatch', 'tslgame', 'r5apex', 'eldenring', 'b1-win64-shipping',
  'narakabladepoint', 'fortnite', 'robloxplayerbeta', 'gta5', 'cyberpunk2077', 'witcher3',
  'baldursgate', 'bg3', 'monsterhunter', 'palworld', 'stardew valley', 'terraria', 'factorio',
  'hearthstone', 'wow', 'diablo', 'destiny2', 'warframe', 'pubg', 'crossfire', 'dnf',
  'steamwebhelper', 'steam', 'wegame', 'epicgameslauncher', 'battle.net', 'ubisoftconnect',
  'eadesktop', 'garena', 'tgp_daemon', 'cloudgaming', 'mumuplayer', 'dnplayer', 'nox', 'bluestacks'
];

// Entertainment / video / social titles (only flagged if no study whitelist term is present).
const ENTERTAINMENT_TITLE_PATTERNS = [
  'bilibili', '哔哩哔哩', 'b站', '抖音', 'douyin', 'tiktok', '快手', '小红书', '微博',
  '斗鱼', '虎牙', 'twitch', 'youtube', 'netflix', '爱奇艺', '腾讯视频', '优酷', '芒果tv',
  'steam', '4399', '7k7k', '小游戏', '英雄联盟', '王者荣耀', '和平精英', '原神', '崩坏',
  '绝区零', '无畏契约', '永劫无间', '黑神话', '我的世界', '吃鸡', '游戏直播', '番剧', '追剧'
];

// Study-oriented processes and title keywords that exempt browser/video tabs from false positives.
const STUDY_ALLOW_PATTERNS = [
  '高数', '高等数学', '线代', '线性代数', '概率论', '考研', '考公', '行测', '申论',
  '雅思', '托福', '四级', '六级', '英语', '单词', '网课', '课程', '教程', '教学',
  '公开课', '慕课', 'mooc', 'coursera', 'edx', '题库', '真题', '错题', '刷题', '复习',
  '备考', '论文', '知网', 'arxiv', 'scholar', 'leetcode', '力扣', '牛客', '算法',
  '编程', '代码', '开发', '文档', '笔记', 'github', 'stackoverflow', 'mdn', 'anki',
  'obsidian', 'notion', 'typora', 'zotero', 'overleaf', 'jupyter', 'matlab'
];

const SELF_APP_PATTERNS = [
  '间奏', '鲸歌花房', '雨后书房', 'interlude-study-room', '127.0.0.1:4178', 'localhost:4178'
];

const BROWSER_PROCESSES = new Set([
  'chrome', 'msedge', 'firefox', 'brave', 'opera', 'vivaldi', 'arc', '360chrome', 'qqbrowser', 'quark', 'safari'
]);

export function classifyWindowActivity(winInfo, config = defaultSupervisionPref()) {
  if (!winInfo || !winInfo.supported) {
    return {kind: 'unknown', label: '未接入窗口检测', matched: ''};
  }
  const proc = String(winInfo.processName || '').trim();
  const title = String(winInfo.title || '').trim();
  const procLower = proc.toLowerCase();
  const titleLower = title.toLowerCase();
  const combined = `${procLower} ${titleLower}`;

  if (!proc && !title) {
    return {kind: 'neutral', label: '桌面空闲', matched: ''};
  }

  if (SELF_APP_PATTERNS.some(p => titleLower.includes(p))) {
    return {kind: 'self', label: '鲸歌花房自习室', matched: 'self'};
  }

  const customAllow = parseKeywordList(config?.customAllowWords);
  const customBlock = parseKeywordList(config?.customBlockWords);
  const isBrowser = BROWSER_PROCESSES.has(procLower);

  // 1. Custom user block words take high priority (unless explicitly allowed).
  const matchedCustomAllow = customAllow.find(k => combined.includes(k));
  if (matchedCustomAllow) {
    return {kind: 'study', label: `学习白名单（${matchedCustomAllow}）`, matched: matchedCustomAllow};
  }

  const matchedCustomBlock = customBlock.find(k => combined.includes(k));
  if (matchedCustomBlock) {
    return {kind: 'gaming', label: `自定义摸鱼/游戏（${matchedCustomBlock}）`, matched: matchedCustomBlock};
  }

  // 2. Non-browser known game process -> always flag as gaming (except javaw unless Minecraft in title).
  if (!isBrowser && procLower) {
    for (const pattern of GAME_PROCESS_PATTERNS) {
      if (pattern === 'javaw') {
        if (procLower === 'javaw' && /minecraft|我的世界|pcl|hmcl/.test(titleLower)) {
          return {kind: 'gaming', label: 'Minecraft 游戏', matched: 'minecraft'};
        }
        continue;
      }
      if (procLower === pattern || procLower.includes(pattern)) {
        return {kind: 'gaming', label: `检测到游戏进程（${proc}）`, matched: pattern};
      }
    }
  }

  // 3. Built-in study keywords exempt browser/media windows (e.g. "B站 - 宋浩高数网课").
  const matchedStudy = STUDY_ALLOW_PATTERNS.find(k => titleLower.includes(k));
  if (matchedStudy) {
    return {kind: 'study', label: `正在学习（${matchedStudy}）`, matched: matchedStudy};
  }

  // 4. Entertainment / game web pages or video apps.
  const matchedEntertainment = ENTERTAINMENT_TITLE_PATTERNS.find(k => titleLower.includes(k));
  if (matchedEntertainment) {
    const isGameWord = /(游戏|steam|英雄联盟|王者荣耀|和平精英|原神|崩坏|绝区零|无畏契约|永劫无间|黑神话|我的世界|吃鸡|4399|7k7k)/.test(matchedEntertainment);
    return {
      kind: isGameWord ? 'gaming' : 'entertainment',
      label: isGameWord ? `游戏相关画面（${matchedEntertainment}）` : `娱乐/视频画面（${matchedEntertainment}）`,
      matched: matchedEntertainment
    };
  }

  return {kind: 'neutral', label: proc ? `当前窗口：${proc}` : '其他窗口', matched: ''};
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

// Extract normalized face posture and eye/yawn cues from MediaPipe FaceLandmarker output.
export function extractFaceSignals(faceResult, thresholds = SUPERVISION_THRESHOLDS.normal) {
  const landmarks = faceResult?.faceLandmarks?.[0];
  if (!landmarks || landmarks.length < 455) {
    return {
      facePresent: false,
      yawDeg: 0,
      pitchDeg: 0,
      eyesClosed: false,
      gazeAway: false,
      yawning: false,
      blinkAvg: 0
    };
  }

  // Robust landmark-based head pose estimate:
  // #1 nose tip, #234 left cheek edge, #454 right cheek edge, #10 forehead, #152 chin.
  const nose = landmarks[1];
  const leftEdge = landmarks[234];
  const rightEdge = landmarks[454];
  const forehead = landmarks[10];
  const chin = landmarks[152];

  const faceWidth = Math.max(0.02, Math.hypot(rightEdge.x - leftEdge.x, rightEdge.y - leftEdge.y));
  const midX = (leftEdge.x + rightEdge.x) * 0.5;
  const yawRatio = clamp((nose.x - midX) / (faceWidth * 0.5), -1, 1);
  let yawDeg = Math.asin(yawRatio) * (180 / Math.PI);

  const faceHeight = Math.max(0.02, Math.hypot(chin.x - forehead.x, chin.y - forehead.y));
  // Neutral nose sits around ~56% down from forehead (#10) to chin (#152).
  const noseVertFrac = (nose.y - forehead.y) / faceHeight;
  const pitchDeg = clamp((noseVertFrac - 0.56) * 145, -60, 60); // positive = looking down, negative = looking up

  const shapes = new Map();
  const categories = faceResult?.faceBlendshapes?.[0]?.categories;
  if (Array.isArray(categories)) {
    for (const item of categories) {
      shapes.set(item.categoryName, item.score);
    }
  }

  const blinkLeft = shapes.get('eyeBlinkLeft') ?? 0;
  const blinkRight = shapes.get('eyeBlinkRight') ?? 0;
  const blinkAvg = (blinkLeft + blinkRight) * 0.5;
  const blinkThreshold = thresholds?.blinkScore ?? 0.55;
  const eyesClosed = blinkLeft >= blinkThreshold && blinkRight >= blinkThreshold;

  const gazeLateral = Math.max(
    shapes.get('eyeLookOutLeft') ?? 0,
    shapes.get('eyeLookOutRight') ?? 0,
    shapes.get('eyeLookInLeft') ?? 0,
    shapes.get('eyeLookInRight') ?? 0
  );
  const gazeUp = Math.max(
    shapes.get('eyeLookUpLeft') ?? 0,
    shapes.get('eyeLookUpRight') ?? 0
  );
  const gazeAway = gazeLateral >= 0.66 || gazeUp >= 0.68;
  const yawning = (shapes.get('jawOpen') ?? 0) >= 0.58;

  return {
    facePresent: true,
    yawDeg: Math.round(yawDeg * 10) / 10,
    pitchDeg: Math.round(pitchDeg * 10) / 10,
    eyesClosed,
    gazeAway,
    yawning,
    blinkAvg: Math.round(blinkAvg * 100) / 100
  };
}

export const REMINDER_SCRIPTS = {
  gaming: {
    mood: 'wave',
    label: '检测到游戏/摸鱼',
    lines: [
      '抓到啦，怎么悄悄切去玩游戏了？先回来把这一段学完再玩嘛。',
      '喂，说好一起学习的，先把游戏窗口收起来吧，我在这儿等你回来。',
      '先别开局呀，把眼前这一点任务收尾了，玩起来才更安心呢。'
    ]
  },
  entertainment: {
    mood: 'wave',
    label: '检测到刷视频/娱乐',
    lines: [
      '是不是不小心刷到视频里去啦？回神回神，咱们接着往下看。',
      '刷一会儿很容易停不下来哦，先切回来把这一段走完吧。',
      '娱乐页面先放一放，等你学完这一轮再痛快看，好不好？'
    ]
  },
  phone: {
    mood: 'wave',
    label: '检测到看手机',
    lines: [
      '看到你拿起手机啦，消息不急的话先扣在桌面上好不好？',
      '手机先放远一点吧，咱们先把这一小段专注走完。',
      '别被手机勾走啦，抬头看看眼前的内容，我陪你继续。'
    ]
  },
  drowsy: {
    mood: 'breathe',
    label: '有点打瞌睡',
    lines: [
      '是不是有点困啦？别硬撑着眯眼，喝口水或者跟我伸个懒腰吧。',
      '眼睛都快闭上咯，实在困就先短休五分钟，醒醒神再来。',
      '打瞌睡啦，起来活动一下肩膀吧，清醒一点效率高很多。'
    ]
  },
  distracted: {
    mood: 'nod',
    label: '似乎在走神',
    lines: [
      '嘿，想什么呢？视线飘远好一会儿啦，回来接着看这一页吧。',
      '有点走神咯，深呼吸一下，把注意力轻轻拉回桌面好不好？',
      '发呆被我发现啦，如果卡住了也可以直接跟我说说哦。'
    ]
  },
  away: {
    mood: 'lookOutside',
    label: '暂时离开座位',
    lines: [
      '人去哪儿啦？如果去倒水或者休息了，记得早点回来接着学呀。',
      '座位空了好一会儿呢，忙完手头的事记得回来继续哦。'
    ]
  },
  recovered: {
    mood: 'cheer',
    label: '回到专注状态',
    lines: [
      '欢迎回来，咱们接着刚才的进度继续吧。',
      '回来啦，刚刚小插曲不算数，慢慢进入状态就好。'
    ]
  }
};

export function pickReminderLine(type, index = 0) {
  const entry = REMINDER_SCRIPTS[type] || REMINDER_SCRIPTS.distracted;
  const text = entry.lines[index % entry.lines.length];
  return {type, mood: entry.mood, label: entry.label, text};
}

export function createFocusSupervisor(initialConfig = defaultSupervisionPref()) {
  let config = normalizeSupervisionPref(initialConfig);
  const timers = {
    gaming: 0,
    entertainment: 0,
    phone: 0,
    drowsy: 0,
    distracted: 0,
    away: 0
  };
  let lastTickAt = null;
  let lastRemindAt = -Infinity;
  let activeAlert = null;
  let focusedRecoveryMs = 0;
  let lineCounter = 0;
  const stats = {
    focusedMs: 0,
    distractedMs: 0,
    remindersCount: 0,
    breakdown: {gaming: 0, entertainment: 0, phone: 0, drowsy: 0, away: 0, distracted: 0}
  };

  function decayTimer(key, dt, active) {
    if (active) {
      timers[key] += dt;
    } else {
      // Decay smoothly so a single dropped frame doesn't wipe out real distraction buildup.
      timers[key] = Math.max(0, timers[key] - dt * 1.8);
    }
  }

  function reset() {
    for (const key of Object.keys(timers)) timers[key] = 0;
    lastTickAt = null;
    activeAlert = null;
    focusedRecoveryMs = 0;
  }

  function updateConfig(next) {
    config = normalizeSupervisionPref(next);
  }

  function step({
    now = Date.now(),
    vision = null,
    windowInfo = null,
    focusActive = true,
    pageHidden = false
  } = {}) {
    const dt = lastTickAt === null ? 0 : clamp(now - lastTickAt, 0, 5000);
    lastTickAt = now;

    const th = SUPERVISION_THRESHOLDS[config.sensitivity] || SUPERVISION_THRESHOLDS.normal;

    if (config.onlyDuringFocus && !focusActive) {
      for (const key of Object.keys(timers)) timers[key] = 0;
      activeAlert = null;
      return {
        state: 'standby',
        label: '待命中（专注开始后自动监督）',
        detail: '已开启「仅在专注计时中监督」',
        shouldRemind: false,
        reminder: null,
        recovered: false,
        windowClass: classifyWindowActivity(windowInfo, config),
        stats: {...stats, breakdown: {...stats.breakdown}}
      };
    }

    const windowClass = config.windowMonitor && windowInfo
      ? classifyWindowActivity(windowInfo, config)
      : {kind: 'unknown', label: '', matched: ''};

    const isGaming = windowClass.kind === 'gaming';
    const isEntertainment = windowClass.kind === 'entertainment';

    // When page is hidden in background, vision frames may be paused by the browser;
    // avoid false "away" alerts when we simply don't have fresh camera frames.
    const hasFreshVision = Boolean(vision && !pageHidden);
    const facePresent = hasFreshVision ? Boolean(vision.facePresent) : true;
    const phoneDetected = hasFreshVision ? Boolean(vision.phoneDetected) : false;
    const eyesClosed = hasFreshVision && facePresent ? Boolean(vision.eyesClosed) : false;
    const headTurned = hasFreshVision && facePresent
      ? (Math.abs(vision.yawDeg || 0) >= th.yawDeg || (vision.pitchDeg || 0) >= th.pitchDownDeg || (vision.pitchDeg || 0) <= -th.pitchUpDeg)
      : false;
    const gazeAway = hasFreshVision && facePresent ? Boolean(vision.gazeAway) : false;
    const isAway = hasFreshVision && !facePresent;
    const isDistracted = hasFreshVision && facePresent && !eyesClosed && (headTurned || gazeAway);

    decayTimer('gaming', dt, isGaming);
    decayTimer('entertainment', dt, isEntertainment);
    decayTimer('phone', dt, phoneDetected);
    decayTimer('drowsy', dt, eyesClosed);
    decayTimer('distracted', dt, isDistracted);
    decayTimer('away', dt, isAway);

    let detectedState = 'focused';
    let detail = hasFreshVision ? '视线稳定，正在认真学习' : '后台守护中（正在监测电脑前台窗口）';

    if (timers.gaming >= th.gamingMs) {
      detectedState = 'gaming';
      detail = windowClass.label || '检测到前台运行游戏窗口';
    } else if (timers.entertainment >= th.gamingMs) {
      detectedState = 'entertainment';
      detail = windowClass.label || '检测到娱乐/视频页面';
    } else if (timers.phone >= th.phoneMs) {
      detectedState = 'phone';
      detail = '画面中持续检测到手机';
    } else if (timers.drowsy >= th.drowsyMs) {
      detectedState = 'drowsy';
      detail = '双眼持续闭合，可能有点犯困';
    } else if (timers.distracted >= th.distractedMs) {
      detectedState = 'distracted';
      detail = headTurned ? '头部偏离屏幕较久，像是在走神' : '视线离开屏幕较久';
    } else if (timers.away >= th.awayMs) {
      detectedState = 'away';
      detail = '摄像头画面中暂时没有看到你';
    } else if (isGaming || isEntertainment) {
      detail = `正在观察：${windowClass.label}`;
    } else if (phoneDetected) {
      detail = '似乎看到手机，继续观察…';
    } else if (eyesClosed) {
      detail = '检测到闭眼，继续观察…';
    } else if (isDistracted) {
      detail = '视线略微偏离，继续观察…';
    } else if (isAway) {
      detail = '暂时未看到人脸，继续观察…';
    }

    if (detectedState === 'focused') {
      stats.focusedMs += dt;
    } else {
      stats.distractedMs += dt;
    }

    let shouldRemind = false;
    let reminder = null;
    let recovered = false;
    const cooldownMs = config.cooldownSec * 1000;

    if (detectedState !== 'focused') {
      focusedRecoveryMs = 0;
      const isNewCategory = activeAlert !== detectedState;
      const cooldownElapsed = now - lastRemindAt >= cooldownMs;
      // If user switches to a totally different higher-priority distraction (e.g. from distracted to gaming),
      // allow reminding after at least 12s since last reminder; same distraction respects full cooldown.
      const minSwitchGap = isNewCategory ? Math.min(cooldownMs, 12000) : cooldownMs;
      if (now - lastRemindAt >= minSwitchGap && (isNewCategory || cooldownElapsed)) {
        shouldRemind = true;
        lastRemindAt = now;
        activeAlert = detectedState;
        stats.remindersCount += 1;
        stats.breakdown[detectedState] = (stats.breakdown[detectedState] || 0) + 1;
        reminder = pickReminderLine(detectedState, lineCounter++);
      }
    } else if (activeAlert) {
      focusedRecoveryMs += dt;
      if (focusedRecoveryMs >= 3500) {
        activeAlert = null;
        focusedRecoveryMs = 0;
        recovered = true;
      }
    }

    const label = detectedState === 'focused'
      ? (hasFreshVision ? '专注学习中' : '后台守护中')
      : (REMINDER_SCRIPTS[detectedState]?.label || '分心提醒');

    return {
      state: detectedState,
      label,
      detail,
      shouldRemind,
      reminder,
      recovered,
      windowClass,
      timers: {...timers},
      stats: {...stats, breakdown: {...stats.breakdown}}
    };
  }

  return {
    get config() { return config; },
    updateConfig,
    reset,
    step
  };
}
