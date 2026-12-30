import {dayKey} from '../journal-review.js';
import {latestStudyRecord} from './lighthouse-book.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function startOfLocalDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function calendarDaysBetween(olderDate, newerDate) {
  const a = startOfLocalDay(olderDate instanceof Date ? olderDate : new Date(olderDate));
  const b = startOfLocalDay(newerDate instanceof Date ? newerDate : new Date(newerDate));
  return Math.max(0, Math.round((b - a) / MS_PER_DAY));
}

/**
 * Evaluates whether to show a guilt-free "Welcome Back" postcard when the
 * learner returns after >= 2 calendar days away. Never mentions broken streaks.
 */
export function evaluateWelcomeBack({
  history = [],
  now = new Date(),
  dismissedDate = '',
  minGapDays = 2,
  forcePreview = false
} = {}) {
  const today = dayKey(now);
  const latest = latestStudyRecord(history);

  if (forcePreview) {
    const sampleGap = latest ? Math.max(minGapDays, calendarDaysBetween(latest.ended, now)) : 4;
    return {
      shouldShow: true,
      isPreview: true,
      todayKey: today,
      gapDays: sampleGap,
      headline: `隔了 ${sampleGap} 天，欢迎回到鲸歌花房`,
      message: '桌上的鲸尾书签和温水我都替你留着。不用补欠账，今天先轻松坐 15 分钟就很好。',
      lastTopic: latest?.note || '',
      gentleMinutes: 15
    };
  }

  if (!latest) return {shouldShow: false, gapDays: 0, todayKey: today};
  if (dismissedDate === today) return {shouldShow: false, gapDays: 0, todayKey: today};

  const gapDays = calendarDaysBetween(latest.ended, now);
  if (gapDays < minGapDays) {
    return {shouldShow: false, gapDays, todayKey: today};
  }

  let headline;
  let message;
  if (gapDays <= 4) {
    headline = `隔了 ${gapDays} 天没见，欢迎回来`;
    message = '海风这几天都很轻，你的位置一直空着。不用急着赶进度，先坐 15 分钟热热身吧。';
  } else if (gapDays <= 13) {
    headline = `好久不见呀，位置一直为你留着`;
    message = '中间歇了几天完全没关系，这里从不扣进度。泡杯温水，今天只挑最轻的一小段开始。';
  } else {
    headline = '欢迎回到鲸歌花房';
    message = '不管隔了多久，只要重新坐回书桌前就是新的开始。今天陪我轻轻翻开第一页就好。';
  }

  return {
    shouldShow: true,
    isPreview: false,
    todayKey: today,
    gapDays,
    headline,
    message,
    lastTopic: latest.note || '',
    gentleMinutes: 15
  };
}

const DAILY_NOTE_POOL = [
  {title: '给今天的你', body: '不用把整座山一次搬完，先挪开眼前第一块小石头就好。'},
  {title: '窗边小记', body: '刚泡好的热茶还冒着一点白气，今天也按你舒服的速度慢慢来。'},
  {title: '海湾便签', body: '如果卡在某一页太久，先做个记号往下走，回头再看常常豁然开朗。'},
  {title: '花房早安签', body: '窗外的海风吹得书页哗啦响，坐下来打开第一页，就已经赢过拖延了。'},
  {title: '安静共读签', body: '我就在对面看书，你写你的题，不需要一直紧绷，累了就看看海。'},
  {title: '灯塔小笺', body: '每一段不起眼的 25 分钟，最后都会连成看得见的海岸线。'},
  {title: '绣球书签', body: '今天就算只完成清单里的一条，也很值得在睡前夸夸自己。'}
];

function dateSeed(dateKey) {
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash = ((hash * 31) + dateKey.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Generates Xiaoshen's daily paper sticky note for the desk/stage corner.
 * Supports cycling via `variantOffset` so the learner can flip another note if desired.
 */
export function composeDeskStickyNote({
  now = new Date(),
  atmo = {},
  totalStudyDays = 0,
  memory = [],
  lastStampId = null,
  variantOffset = 0
} = {}) {
  const today = dayKey(now);
  const parts = today.split('-');
  const dateLabel = parts.length === 3 ? `${Number(parts[1])}月${Number(parts[2])}日` : today;
  const slot = atmo.slotId || 'afternoon';
  const weather = atmo.weatherId || 'clear';

  // Contextual top note on variantOffset === 0
  if (variantOffset === 0) {
    if (weather === 'drizzle' || weather === 'storm') {
      return {
        dateKey: today,
        dateLabel,
        title: '雨天小便签',
        body: '外面下着雨，正好适合躲在花房里专心做一件事。我把阅读灯调暖了些。',
        signature: '— 小深'
      };
    }
    if (slot === 'midnight' || slot === 'evening') {
      return {
        dateKey: today,
        dateLabel,
        title: '夜读小便签',
        body: '夜晚的海湾特别安静，但别熬太晚呀，学完这一段记得早点合上书休息。',
        signature: '— 小深'
      };
    }
    if (lastStampId === 'breakthrough') {
      return {
        dateKey: today,
        dateLabel,
        title: '给攻克难点的你',
        body: '上次啃下来的硬骨头，今天顺手回头瞄一眼，记忆会牢固很多哦。',
        signature: '— 小深'
      };
    }
    const focusMem = Array.isArray(memory) ? memory.find(m => typeof m === 'string' && m.startsWith('近期专注：')) : null;
    if (focusMem) {
      const topic = focusMem.replace(/^近期专注：/, '').trim();
      if (topic) {
        return {
          dateKey: today,
          dateLabel,
          title: '今天的书桌便签',
          body: `还在推进「${topic}」吧？今天挑其中最小的一块，先安静坐一轮。`,
          signature: '— 小深'
        };
      }
    }
    if (totalStudyDays >= 9) {
      return {
        dateKey: today,
        dateLabel,
        title: '第 ' + totalStudyDays + ' 天的花房',
        body: '海湾、绣球和远海的鲸都记住你的节奏了，今天也一起安静学一会儿吧。',
        signature: '— 小深'
      };
    }
  }

  const idx = (dateSeed(today) + Math.abs(Math.floor(variantOffset))) % DAILY_NOTE_POOL.length;
  const pick = DAILY_NOTE_POOL[idx];
  return {
    dateKey: today,
    dateLabel,
    title: pick.title,
    body: pick.body,
    signature: '— 小深'
  };
}
