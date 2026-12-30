import {isEffectiveStudyRecord} from './lighthouse-book.js';

export const ONBOARDING_STARTERS = [
  '复习高数第三章',
  '精读一篇英语文章',
  '整理论文/报告大纲',
  '刷一套专业课真题'
];

export const ONBOARDING_DURATIONS = [15, 25, 45];

function cleanLine(value, maxLen = 80) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Only auto-open the welcome conversation for genuinely first-time visitors
 * with no active session and no recorded study sessions yet.
 */
export function shouldAutoShowOnboarding({onboardingDone = false, history = [], active = null} = {}) {
  if (onboardingDone || active) return false;
  const hasStudyHistory = Array.isArray(history) && history.some(isEffectiveStudyRecord);
  return !hasStudyHistory;
}

export function fallbackStepsForGoal(goal) {
  const topic = cleanLine(goal, 32) || '今天的学习';
  return [
    `先用 5 分钟梳理「${topic}」的核心框架`,
    `专注攻克「${topic}」里最关键的一小节`,
    `合上书花 3 分钟复盘并记下卡点`
  ];
}

export function normalizeOnboardingTasks(rawTasks, goal = '') {
  const list = Array.isArray(rawTasks) ? rawTasks : [];
  const seen = new Set();
  const out = [];

  for (const item of list) {
    const text = cleanLine(typeof item === 'string' ? item : item?.text, 80);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= 3) break;
  }

  if (out.length === 0) {
    return fallbackStepsForGoal(goal);
  }
  return out;
}

export function buildOnboardingPayload({goal = '', tasks = [], minutes = 25, now = Date.now()} = {}) {
  const cleanGoal = cleanLine(goal, 60) || '今天的第一次专注';
  const normalizedTasks = normalizeOnboardingTasks(tasks, cleanGoal);
  const focusMinutes = ONBOARDING_DURATIONS.includes(Number(minutes)) ? Number(minutes) : 25;

  const draftTasks = normalizedTasks.map((text, idx) => ({
    id: `onboard-${now}-${idx + 1}`,
    text,
    done: false
  }));

  return {
    note: cleanGoal,
    draftTasks,
    focusMinutes,
    memoryHint: `近期专注：${cleanGoal.slice(0, 26)}`,
    bookmarkPatch: {
      nextPlan: cleanGoal,
      updatedAt: now
    }
  };
}

export function composeOnboardingStep({step = 1, goal = '', taskCount = 3, minutes = 25} = {}) {
  const topic = cleanLine(goal, 36);
  if (step === 1) {
    return {
      step: 1,
      badge: '第一步 · 记事本',
      mood: 'wave',
      speech: '嗨，欢迎来到鲸歌花房。我是小深，今天打算准备什么呀？告诉我，我先帮你记在手记本里。',
      tip: '写下今天想推进的一件事，之后每次专注都会自动归档进学习手记。'
    };
  }
  if (step === 2) {
    return {
      step: 2,
      badge: '第二步 · 学习清单',
      mood: 'nod',
      speech: topic
        ? `好呀，关于「${topic}」，我先帮你拆成 ${taskCount} 个好下手的小任务放进清单里，点文字就能微调。`
        : `我帮你拆好了 ${taskCount} 个好下手的小任务，点文字就能微调。`,
      tip: '专注中途或结束后，可以逐条勾选，没做完的下次还能一键续做。'
    };
  }
  return {
    step: 3,
    badge: '第三步 · 专注计时',
    mood: 'cheer',
    speech: `手记和清单我都放好啦。先和我一起安静坐 ${minutes} 分钟吧？计时就在右上角，随时可以暂停或喝口水。`,
    tip: '坐满第一轮有效专注，观察簿就会落下第一笔海岸线；累计第 3 / 6 / 9 天房间也会慢慢成长。'
  };
}
