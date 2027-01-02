// Offline-first gentle companion intelligence:
// - Daily bookmark greeting (100% local, time & streak aware)
// - Optional BYOK OpenAI-compatible chat & study goal breakdown (stored only in localStorage)
// - Graceful local heuristics when no API key is configured
// - Synthetic syllable lip-sync envelope so 3D mouth animates naturally with text replies

export const AI_PRESETS = {
  deepseek: {label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat'},
  openai: {label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini'},
  siliconflow: {label: '硅基流动', baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct'},
  ollama: {label: 'Ollama（本机）', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b'},
  custom: {label: '自定义兼容接口', baseUrl: '', model: ''}
};

export const VALID_MOODS = new Set(['nod', 'wave', 'cheer', 'breathe', 'lookOutside']);
export const MAX_MEMORY_ITEMS = 8;
export const MAX_MEMORY_LEN = 36;

// Keep cloned voice delivery 1:1 with the original audition pace (rate ~1.0) and pure timbre.
const MOOD_VOICE_RATES = {
  cheer: 1.02,
  wave: 1.0,
  nod: 1.0,
  lookOutside: 0.98,
  breathe: 0.96
};

export function buildVoiceDelivery({mood = 'nod', isNight = false} = {}) {
  const baseRate = MOOD_VOICE_RATES[mood] ?? MOOD_VOICE_RATES.nod;
  const rate = Number((isNight ? Math.max(0.95, baseRate - 0.02) : baseRate).toFixed(2));
  return {rate, instruction: ''};
}

export function buildVoiceInstruction({mood = 'nod', isNight = false} = {}) {
  return buildVoiceDelivery({mood, isNight}).instruction;
}

function isSensitiveMemoryText(text) {
  return /(?:sk-[a-z0-9._-]{8,}|bearer\s+\S+|api[_-]?key|password|token\s*=|密钥|密码)/i.test(text);
}

export function normalizeMemory(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const entry of raw) {
    const text = String(typeof entry === 'string' ? entry : entry?.text ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_MEMORY_LEN);
    if (text.length < 2 || isSensitiveMemoryText(text)) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= MAX_MEMORY_ITEMS) break;
  }
  return out;
}

export function extractMemoryHints(message, existing = []) {
  const clean = String(message ?? '').replace(/\s+/g, ' ').trim();
  const current = normalizeMemory(existing);
  if (!clean || isSensitiveMemoryText(clean)) return {memory: current, added: []};

  const candidates = [];
  const explicit = clean.match(/(?:记住|帮我记一下|记一下)[：:，,\s]*(.{2,32})/);
  if (explicit) {
    candidates.push(explicit[1].replace(/[。！？!?.]+$/, '').trim());
  }

  const nameMatch = clean.match(/(?:我叫|你可以叫我|以后叫我)([^\s，,。！？!?.]{1,8})/);
  if (nameMatch && !/^(什么|啥|哪个|怎么)/.test(nameMatch[1])) {
    candidates.push(`可以称呼用户为「${nameMatch[1]}」`);
  }

  const studyMatch = clean.match(/(?:我在|最近在|正在|准备|要考|备考|复习|写|做)([^，,。！？!?.]{0,18}(?:考研|考公|雅思|托福|四级|六级|期末|论文|毕设|项目|高数|线代|英语|面试|作业|报告|代码|开发|复习|考试))/);
  if (studyMatch) {
    const topic = studyMatch[1].replace(/^(?:准备|备考|复习|写|做)+/, '').trim();
    if (topic.length >= 2) candidates.push(`近期专注：${topic}`);
  }

  const habitMatch = clean.match(/(?:我习惯|我一般|我每天|通常)(?:在)?([^，,。！？!?.]{3,22})/);
  if (habitMatch) {
    candidates.push(`习惯：${habitMatch[1].trim()}`);
  }

  const merged = normalizeMemory([...candidates, ...current]);
  const prevSet = new Set(current.map(x => x.toLowerCase()));
  const added = merged.filter(item => !prevSet.has(item.toLowerCase()));
  return {memory: merged, added};
}

export function formatMemoryPrompt(memory = []) {
  const items = normalizeMemory(memory);
  if (!items.length) return '';
  return `你记得关于用户的几件小事（仅在自然贴题时顺口提及，不要刻意背诵）：\n${items.map(item => `- ${item}`).join('\n')}`;
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function defaultAIConfig() {
  return {
    preset: 'deepseek',
    baseUrl: AI_PRESETS.deepseek.baseUrl,
    apiKey: '',
    model: AI_PRESETS.deepseek.model,
    ttsMode: 'cloud-qwen',
    ttsUrl: 'http://127.0.0.1:4179',
    dashscopeKey: '',
    dashscopeBaseUrl: 'https://dashscope.aliyuncs.com/api/v1',
    dashscopeVoice: 'Cherry',
    dashscopeModel: ''
  };
}

export function validateAIConfig(raw) {
  const base = defaultAIConfig();
  if (!raw || typeof raw !== 'object') return base;
  const preset = typeof raw.preset === 'string' && raw.preset in AI_PRESETS ? raw.preset : 'custom';
  const ttsMode = ['cloud-qwen', 'local-qwen', 'browser', 'off'].includes(raw.ttsMode) ? raw.ttsMode : base.ttsMode;
  return {
    preset,
    baseUrl: typeof raw.baseUrl === 'string' ? raw.baseUrl.trim().replace(/\/+$/, '') : base.baseUrl,
    apiKey: typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '',
    model: typeof raw.model === 'string' ? raw.model.trim() : base.model,
    ttsMode,
    ttsUrl: typeof raw.ttsUrl === 'string' && raw.ttsUrl.trim() ? raw.ttsUrl.trim().replace(/\/+$/, '') : base.ttsUrl,
    dashscopeKey: typeof raw.dashscopeKey === 'string' ? raw.dashscopeKey.trim() : '',
    dashscopeBaseUrl: typeof raw.dashscopeBaseUrl === 'string' && raw.dashscopeBaseUrl.trim()
      ? raw.dashscopeBaseUrl.trim().replace(/\/+$/, '')
      : base.dashscopeBaseUrl,
    dashscopeVoice: typeof raw.dashscopeVoice === 'string' && raw.dashscopeVoice.trim()
      ? raw.dashscopeVoice.trim()
      : base.dashscopeVoice,
    dashscopeModel: typeof raw.dashscopeModel === 'string' ? raw.dashscopeModel.trim() : ''
  };
}

export function isAIConfigured(cfg) {
  if (!cfg?.baseUrl || !cfg?.model) return false;
  if (cfg.preset === 'ollama' || /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(cfg.baseUrl)) return true;
  return Boolean(cfg.apiKey);
}

export function dailyBookmark({now = new Date(), history = [], isNight = false, memory = []} = {}) {
  const day = WEEKDAYS[now.getDay()];
  const hour = now.getHours();
  const todayStr = now.toDateString();
  const todayRecords = (Array.isArray(history) ? history : []).filter(
    r => r.kind !== 'break' && new Date(r.ended).toDateString() === todayStr
  );
  const todayMin = Math.floor(todayRecords.reduce((sum, r) => sum + (r.ms || 0), 0) / 60000);

  const period = hour < 9 ? '清晨' : hour < 12 ? '上午' : hour < 17 ? '午后' : hour < 21 ? '傍晚' : '深夜';
  const sceneTag = isNight ? `${day}雨夜` : `${day}${period}`;
  const studyHint = normalizeMemory(memory).find(item => /^近期专注：/.test(item));

  if (todayRecords.length >= 3) {
    return `${sceneTag} · 今天已经专注了 ${todayMin} 分钟，记得多看看窗外歇歇眼。`;
  }
  if (todayRecords.length > 0) {
    return `${sceneTag} · 今日已收好 ${todayRecords.length} 段专注，接着按自己的节奏来就好。`;
  }
  if (studyHint) {
    const topic = studyHint.replace(/^近期专注：/, '').slice(0, 14);
    return `${sceneTag} · 书桌还留着「${topic}」的书签，今天先轻轻松松推进一小步吧。`;
  }
  if (hour >= 22 || hour < 5) {
    return `${sceneTag} · 夜深了，挑一件最轻的小事慢慢收尾吧，台灯一直亮着。`;
  }
  if (hour < 10) {
    return `${sceneTag} · 刚下过雨的空气很清透，先定一个 25 分钟的小目标吧。`;
  }
  return `${sceneTag} · 书房里很安静，把眼前最重要的一页翻开就好。`;
}

export function parseMoodReply(rawText) {
  const cleaned = String(rawText ?? '').trim();
  const match = cleaned.match(/\[mood:(nod|wave|cheer|breathe|lookOutside)\]/i);
  const mood = match && VALID_MOODS.has(match[1]) ? match[1] : 'nod';
  const text = cleaned.replace(/\[mood:[a-zA-Z]+\]/g, '').replace(/\s+/g, ' ').trim();
  return {text: text || '嗯，我听着呢，慢慢来就好。', mood};
}

function sanitizeContextText(raw, max = 42) {
  return String(raw ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * Formats live 3D room telemetry into concise, natural scene context for the companion prompt.
 */
export function formatRoomContextPrompt(context = {}) {
  if (!context || typeof context !== 'object') return '';
  const lines = [];

  const seatText = context.seat === 'computer' ? '书桌电脑位' : '花房沙发位';
  const slot = sanitizeContextText(context.slotLabel, 12);
  const weather = sanitizeContextText(context.weatherLabel, 12);
  if (slot || weather) {
    lines.push(`当前房间现场：${seatText} · ${slot || (context.isNight ? '夜晚' : '午后')}${weather ? ` · ${weather}` : ''}`);
  } else {
    lines.push(context.isNight ? '当前书房已进入雨夜暖灯时段。' : '当前书房是雨后午后时段。');
  }

  const note = sanitizeContextText(context.note, 40);
  const mode = context.mode || 'idle';
  const remMin = Number.isFinite(Number(context.remainingMinutes)) ? Math.max(1, Math.ceil(Number(context.remainingMinutes))) : null;
  if (mode === 'focus') {
    const remPart = remMin ? `（还剩约 ${remMin} 分钟）` : '';
    lines.push(`用户状态：正在专注${note ? `「${note}」` : ''}${remPart}。`);
  } else if (mode === 'break') {
    lines.push('用户状态：正在短暂休息放松。');
  } else if (note) {
    lines.push(`用户当前关注目标：「${note}」。`);
  }

  const totalTasks = Math.max(0, Number(context.tasksTotal) || 0);
  const doneTasks = Math.max(0, Number(context.tasksDone) || 0);
  const nextTask = sanitizeContextText(context.nextTask, 32);
  if (totalTasks > 0) {
    const nextPart = nextTask ? `，下一项待办是「${nextTask}」` : '，清单已全部勾完';
    lines.push(`学习清单进度：已完成 ${doneTasks}/${totalTasks}${nextPart}。`);
  }

  const todaySessions = Math.max(0, Number(context.todaySessions) || 0);
  const todayMinutes = Math.max(0, Number(context.todayMinutes) || 0);
  if (todaySessions > 0) {
    lines.push(`今日累计：已完成 ${todaySessions} 段专注（共 ${todayMinutes} 分钟）。`);
  }

  const recentWonder = sanitizeContextText(context.recentWonder, 20);
  const almanacCount = Number.isFinite(Number(context.almanacCount)) ? Number(context.almanacCount) : null;
  const almanacTotal = Number.isFinite(Number(context.almanacTotal)) ? Number(context.almanacTotal) : null;
  if (recentWonder) {
    const prog = almanacCount !== null && almanacTotal ? `（海湾图鉴已收 ${almanacCount}/${almanacTotal}）` : '';
    lines.push(`窗外奇观：刚刚一起遇见了「${recentWonder}」${prog}。`);
  }

  const decorLabels = Array.isArray(context.decorLabels)
    ? context.decorLabels.map(x => sanitizeContextText(x, 16)).filter(Boolean).slice(0, 3)
    : [];
  const trackTitle = context.soundPlaying ? sanitizeContextText(context.trackTitle, 24) : '';
  const ambienceParts = [];
  if (decorLabels.length) ambienceParts.push(`桌上摆着${decorLabels.join('、')}`);
  if (trackTitle) ambienceParts.push(`房间放着《${trackTitle}》`);
  if (ambienceParts.length) {
    lines.push(`身边细节：${ambienceParts.join('，')}。`);
  }

  const recentEvent = sanitizeContextText(context.recentEvent, 48);
  if (recentEvent) {
    lines.push(`刚刚发生的小事：${recentEvent}。`);
  }

  return lines.join('\n');
}

export function localCompanionReply(message, context = {}) {
  const {
    note = '',
    isNight = false,
    slotLabel = '',
    weatherLabel = '',
    nextTask = '',
    todayMinutes = 0,
    recentWonder = '',
    recentEvent = '',
    seat = 'sofa'
  } = context || {};
  const text = String(message ?? '').trim();
  if (!text) return {text: '嗯，我就在旁边，想聊什么都可以。', mood: 'nod'};

  if (/(奇观|蓝眼泪|极光|流星|彩虹|鲸|海鸥|萤火|月华|窗外|海面)/.test(text)) {
    if (recentWonder) {
      return {
        text: `刚才窗外那阵「${recentWonder}」真好看，幸好我们两个都刚好抬头看见啦。`,
        mood: 'lookOutside'
      };
    }
    if (weatherLabel) {
      return {
        text: `现在外面是${slotLabel || ''}${weatherLabel}，多待一会儿说不定还能碰上新的海湾奇观呢。`,
        mood: 'lookOutside'
      };
    }
  }

  if (/(累|困|倦|疲|歇|休息|眼睛|头疼|不想学)/.test(text)) {
    if (todayMinutes >= 50) {
      return {
        text: `你今天已经稳稳学了 ${todayMinutes} 分钟啦，先合上书远眺海面松松肩吧。`,
        mood: 'breathe'
      };
    }
    return {
      text: isNight
        ? '辛苦啦，夜深了先合上书闭眼深呼吸一会儿，别勉强自己。'
        : '累了就先停停笔吧，跟我一起慢慢呼气，看会儿窗外海风。',
      mood: 'breathe'
    };
  }
  if (/(卡住|不会|好难|烦|焦虑|学不进|看不懂|崩溃|没思路)/.test(text)) {
    const focusTarget = nextTask || note;
    return {
      text: focusTarget
        ? `「${focusTarget.slice(0, 16)}」卡住很正常呀，咱们先把最难的那一小步拆开，只看前两行好不好？`
        : '卡住的时候最耗神了，别急，挑一个最小最容易下笔的点先试五分钟。',
      mood: 'nod'
    };
  }
  if (/(完成|做完|搞定|写完|通过|过啦|AC|交了|开心|成功)/.test(text)) {
    return {
      text: '太棒啦！刚刚那段认真真的没有白费，喝口水奖励自己一下吧。',
      mood: 'cheer'
    };
  }
  if (/(下雨|暴雨|雷|天气|海雾|风|晚安|早安|你好|嗨|哈喽|在吗|干嘛|摸头)/.test(text)) {
    if (/(摸头)/.test(text) || /摸了你的头/.test(recentEvent)) {
      return {text: '嘿嘿，被你摸头充完电啦，今天也稳稳陪你坐在花房里。', mood: 'wave'};
    }
    if (/(晚安|早安|你好|嗨|哈喽|在吗|干嘛)/.test(text)) {
      const activity = seat === 'computer' ? '刚刚在书桌边陪你整理笔记' : '刚刚在沙发边翻着书听海风';
      return {
        text: isNight
          ? `我在呢，${slotLabel || '夜里'}台灯还暖着，陪你把今晚这一段慢慢走完。`
          : `我在呢，${activity}，今天想从哪一件事开始？`,
        mood: 'wave'
      };
    }
    if (weatherLabel === '暴雨' || /雷/.test(recentEvent)) {
      return {text: '外面暴雨雷声隆隆的，不过花房里暖灯亮着，反而特别适合沉下心来。', mood: 'lookOutside'};
    }
    if (weatherLabel) {
      return {text: `窗外这会儿是${slotLabel || ''}${weatherLabel}，很适合把心静下来待一会儿。`, mood: 'lookOutside'};
    }
    return {text: '窗外雨声细细的，很适合把心静下来待一会儿。', mood: 'lookOutside'};
  }
  const activeFocus = nextTask || note;
  return {
    text: activeFocus
      ? `听你这么说，思路好像清楚了一点。咱们接着把「${activeFocus.slice(0, 14)}」往前推一小格吧。`
      : '嗯嗯，我记下啦。先别给自己太大压力，一步一步来，我就在旁边陪你。',
    mood: 'nod'
  };
}

export function localBreakdownGoal(goal) {
  const raw = String(goal ?? '').trim();
  if (!raw) return [];
  const topic = raw.length > 18 ? raw.slice(0, 18) : raw;

  if (/(复习|背|考试|错题|数学|英语|高数|线代|单词|章节)/.test(raw)) {
    return [
      `快速通览「${topic}」核心概念与目录`,
      `集中攻克「${topic}」2-3 个重点或易错题`,
      `合上材料用 3 分钟口述/默写复盘要点`
    ];
  }
  if (/(写|报告|论文|周报|文章|文档|PPT|总结)/.test(raw)) {
    return [
      `列出「${topic}」的 3 条核心提纲`,
      `不纠结措辞，先写完「${topic}」主体草稿`,
      `通读润色并核对关键数据与收尾`
    ];
  }
  if (/(代码|开发|修复|bug|重构|算法|项目|程序|接口)/.test(raw)) {
    return [
      `理清「${topic}」的输入输出与边界条件`,
      `完成「${topic}」最小可运行实现`,
      `运行验证并清理细节与异常情况`
    ];
  }
  return [
    `明确「${topic}」本轮 25 分钟的最小交付`,
    `专注推进「${topic}」最核心的一小步`,
    `收尾整理进度并记录下一步衔接点`
  ];
}

export function parseBreakdownTasks(rawText) {
  const lines = String(rawText ?? '')
    .split(/\r?\n/)
    .map(line => line.replace(/^\s*(?:[-*•]|\d+[.)、])\s*/, '').trim())
    .filter(line => line.length >= 2 && line.length <= 60);
  return [...new Set(lines)].slice(0, 4);
}

async function callOpenAICompatible(cfg, messages, {maxTokens = 180, temperature = 0.7, signal} = {}) {
  const headers = {'Content-Type': 'application/json'};
  if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
  const response = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      model: cfg.model,
      messages,
      max_tokens: maxTokens,
      temperature
    })
  });
  if (!response.ok) {
    const err = new Error(`HTTP ${response.status}`);
    err.status = response.status;
    throw err;
  }
  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Empty reply');
  }
  return content.trim();
}

export async function chatWithCompanion({message, history = [], config, context = {}, memory = [], signal}) {
  if (!isAIConfigured(config)) {
    return {...localCompanionReply(message, context), mode: 'local'};
  }
  const memoryBlock = formatMemoryPrompt(memory);
  const roomContextBlock = formatRoomContextPrompt(context);
  const systemPrompt = [
    '你是「小深」，在一间临海鲸歌花房里安静陪用户学习的同桌伙伴。',
    '用真人口语短句聊天，像身边熟人随口说话，不要书面语、不要说教、不要客服腔或刻意播音安慰腔。',
    '每次回复控制在 12 到 35 个汉字以内，自然简短、带一点生活感。',
    '在回复最末尾附带一个情绪动作标签，仅限：[mood:nod] [mood:wave] [mood:cheer] [mood:breathe] [mood:lookOutside] 之一。',
    '以下为你此刻感知到的花房现场状态（只在自然贴题时顺口带出，不要生硬罗列）：',
    roomContextBlock,
    memoryBlock
  ].filter(Boolean).join('\n');

  const recent = history.slice(-6).map(item => ({role: item.role, content: item.text}));
  const raw = await callOpenAICompatible(
    config,
    [{role: 'system', content: systemPrompt}, ...recent, {role: 'user', content: message}],
    {maxTokens: 160, temperature: 0.75, signal}
  );
  return {...parseMoodReply(raw), mode: 'ai'};
}

export async function testAIConnection(config, signal) {
  if (!isAIConfigured(config)) throw new Error('UNCONFIGURED');
  const raw = await callOpenAICompatible(
    config,
    [{role: 'user', content: '请只回复：连接成功'}],
    {maxTokens: 16, temperature: 0, signal}
  );
  return raw;
}

export function describeAIError(error) {
  const status = error?.status;
  if (status === 401) return 'API Key 无效或已失效，请检查密钥。';
  if (status === 402) return '接口账户余额不足，请检查额度。';
  if (status === 429) return '请求过于频繁，请稍后再试。';
  if (status === 404) return '模型名称或接口地址不正确。';
  return '无法连接到外部模型接口（请检查网络、地址或 CORS 设置）。';
}

export async function breakdownGoal({goal, config, signal}) {
  if (!isAIConfigured(config)) {
    return {tasks: localBreakdownGoal(goal), mode: 'local'};
  }
  const prompt = `请把用户的学习目标「${goal}」拆解成 3 条具体、可在 25 分钟番茄专注内执行的小步骤。只输出 3 行纯文本列表，每条不超过 22 个字，不要序号以外的多余说明。`;
  const raw = await callOpenAICompatible(
    config,
    [
      {role: 'system', content: '你是温和高效的自习室助教，擅长把大目标拆成 3 个清晰可执行的小步骤。'},
      {role: 'user', content: prompt}
    ],
    {maxTokens: 180, temperature: 0.5, signal}
  );
  const tasks = parseBreakdownTasks(raw);
  return {tasks: tasks.length ? tasks : localBreakdownGoal(goal), mode: 'ai'};
}

export async function checkTTSHealth(ttsUrl = 'http://127.0.0.1:4179') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(`${ttsUrl.replace(/\/+$/, '')}/health`, {signal: controller.signal});
    if (!response.ok) return {online: false, ready: false};
    const data = await response.json();
    return {online: true, ready: Boolean(data.ready), loading: Boolean(data.loading), device: data.device || ''};
  } catch {
    return {online: false, ready: false};
  } finally {
    clearTimeout(timer);
  }
}

export function splitSpeechSegments(text) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= 14) return [clean];
  const rawParts = clean.match(/[^。！？!?…；;]+[。！？!?…；;]*/g) ?? [clean];
  const segments = [];
  for (const part of rawParts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (trimmed.length <= 18) {
      if (segments.length && segments.at(-1).length + trimmed.length <= 14) {
        segments[segments.length - 1] += trimmed;
      } else {
        segments.push(trimmed);
      }
      continue;
    }
    const subParts = trimmed.match(/[^，,、]+[，,、]*/g) ?? [trimmed];
    let buf = '';
    for (const sub of subParts) {
      if (buf && buf.length + sub.length > 16) {
        segments.push(buf.trim());
        buf = sub;
      } else {
        buf += sub;
      }
    }
    if (buf.trim()) segments.push(buf.trim());
  }
  return segments.length ? segments : [clean];
}

export async function enrollDashScopeVoice({apiKey, baseUrl = 'https://dashscope.aliyuncs.com/api/v1'}) {
  const response = await fetch('/api/dashscope/enroll', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-DashScope-Key': apiKey
    },
    body: JSON.stringify({baseUrl})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.voice) {
    const err = new Error(data.error || `HTTP ${response.status}`);
    err.status = response.status;
    throw err;
  }
  return data;
}

export async function synthesizeCloudSpeech({
  text,
  apiKey,
  baseUrl = 'https://dashscope.aliyuncs.com/api/v1',
  voice = 'Cherry',
  model = '',
  instruction = '',
  rate = 1.0,
  signal
}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, {once: true});
  try {
    const response = await fetch('/api/dashscope/tts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-DashScope-Key': apiKey
      },
      signal: controller.signal,
      body: JSON.stringify({text, baseUrl, voice, model, instruction, rate})
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      const err = new Error(data.error || `TTS HTTP ${response.status}`);
      err.status = response.status;
      throw err;
    }
    return await response.arrayBuffer();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function synthesizeLocalSpeech({text, ttsUrl = 'http://127.0.0.1:4179', signal}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, {once: true});
  try {
    const response = await fetch(`${ttsUrl.replace(/\/+$/, '')}/tts`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      signal: controller.signal,
      body: JSON.stringify({text})
    });
    if (!response.ok) {
      const err = new Error(`TTS HTTP ${response.status}`);
      err.status = response.status;
      throw err;
    }
    return await response.arrayBuffer();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

// Synthetic syllable lip-sync envelope for text replies without pre-recorded WAVs.
export function createSpeechLipSync(onCaption = () => {}) {
  let active = null;
  let clearTimer = 0;

  function speak(text) {
    stop();
    const content = String(text ?? '').trim();
    if (!content) return;
    const chars = [...content];
    const charDuration = 0.125; // ~8 Chinese syllables/sec reading cadence
    const duration = Math.min(12, Math.max(2.4, chars.length * charDuration));
    active = {chars, start: performance.now() / 1000, duration, charDuration};
    onCaption('「' + content + '」');
    clearTimer = setTimeout(() => stop(), (duration + 1.4) * 1000);
  }

  function sample(nowSec = performance.now() / 1000) {
    if (!active) return 0;
    const elapsed = nowSec - active.start;
    if (elapsed < 0 || elapsed >= active.duration) return 0;
    const index = Math.min(active.chars.length - 1, Math.floor(elapsed / active.charDuration));
    const ch = active.chars[index];
    if (/[\s，,。！？!?.、…；;：:「」《》]/.test(ch)) return 0.04;
    const localPhase = (elapsed % active.charDuration) / active.charDuration;
    const syllable = Math.sin(Math.PI * localPhase);
    const variation = 0.65 + 0.35 * Math.sin(index * 2.17 + 0.7);
    const fade = Math.min(1, elapsed / 0.12, (active.duration - elapsed) / 0.2);
    return Math.min(0.58, syllable * variation * fade * 0.54);
  }

  function stop() {
    clearTimeout(clearTimer);
    clearTimer = 0;
    if (active) {
      active = null;
      onCaption('');
    }
  }

  return {speak, sample, stop, get speaking() { return Boolean(active); }};
}
