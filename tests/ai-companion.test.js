import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVoiceDelivery,
  buildVoiceInstruction,
  createSpeechLipSync,
  dailyBookmark,
  defaultAIConfig,
  extractMemoryHints,
  formatMemoryPrompt,
  isAIConfigured,
  localBreakdownGoal,
  localCompanionReply,
  normalizeMemory,
  parseBreakdownTasks,
  parseMoodReply,
  splitSpeechSegments,
  validateAIConfig
} from '../src/core/ai-companion.js';

test('dailyBookmark reflects time of day, night lighting, and completed focus sessions', () => {
  const now = new Date(2026, 11, 22, 21, 30); // Tuesday night
  const fresh = dailyBookmark({now, history: [], isNight: true});
  assert.match(fresh, /周二雨夜/);

  const withSessions = dailyBookmark({
    now,
    isNight: true,
    history: [
      {kind: 'focus', ended: now.getTime() - 1000, ms: 25 * 60000},
      {kind: 'focus', ended: now.getTime() - 2000, ms: 25 * 60000},
      {kind: 'focus', ended: now.getTime() - 3000, ms: 25 * 60000}
    ]
  });
  assert.match(withSessions, /75 分钟/);
});

test('parseMoodReply extracts valid mood tags and cleans text', () => {
  const res = parseMoodReply('辛苦啦，先喝口水歇一会儿吧。[mood:breathe]');
  assert.equal(res.mood, 'breathe');
  assert.equal(res.text, '辛苦啦，先喝口水歇一会儿吧。');

  const unknown = parseMoodReply('继续加油！[mood:jump]');
  assert.equal(unknown.mood, 'nod');
  assert.equal(unknown.text, '继续加油！');
});

test('localCompanionReply and localBreakdownGoal provide warm offline fallbacks', () => {
  const tired = localCompanionReply('有点累了，眼睛发酸', {isNight: true});
  assert.equal(tired.mood, 'breathe');
  assert.ok(tired.text.length > 8);

  const done = localCompanionReply('终于写完啦！');
  assert.equal(done.mood, 'cheer');

  const steps = localBreakdownGoal('复习高数第三章');
  assert.equal(steps.length, 3);
  assert.match(steps[0], /高数第三章/);

  const parsed = parseBreakdownTasks('1. 梳理核心概念\n2. 做三道典型例题\n3. 合书口述复盘');
  assert.deepEqual(parsed, ['梳理核心概念', '做三道典型例题', '合书口述复盘']);
});

test('validateAIConfig and isAIConfigured handle cloud keys and local Ollama cleanly', () => {
  const def = defaultAIConfig();
  assert.equal(isAIConfigured(def), false);

  const withKey = validateAIConfig({preset: 'deepseek', baseUrl: 'https://api.deepseek.com/v1/', apiKey: 'sk-test', model: 'deepseek-chat'});
  assert.equal(withKey.baseUrl, 'https://api.deepseek.com/v1');
  assert.equal(isAIConfigured(withKey), true);

  const ollama = validateAIConfig({preset: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1', apiKey: '', model: 'qwen2.5:7b'});
  assert.equal(isAIConfigured(ollama), true);
});

test('createSpeechLipSync produces oscillating syllable amplitudes and drops on punctuation', () => {
  let latestCaption = '';
  const lip = createSpeechLipSync(text => { latestCaption = text; });
  lip.speak('慢慢来，我陪你。');
  assert.equal(latestCaption, '「慢慢来，我陪你。」');
  assert.equal(lip.speaking, true);

  const nowSec = performance.now() / 1000;
  const syllableAmp = lip.sample(nowSec + 0.06);
  const commaAmp = lip.sample(nowSec + 0.125 * 3 + 0.06);
  assert.ok(syllableAmp > 0.15, 'Active character should open mouth');
  assert.ok(commaAmp < 0.06, 'Punctuation should briefly close mouth');
  lip.stop();
  assert.equal(lip.speaking, false);
  assert.equal(lip.sample(nowSec + 0.06), 0);
});

test('splitSpeechSegments breaks longer replies into short low-latency clauses', () => {
  assert.deepEqual(splitSpeechSegments('我在呢，慢慢来。'), ['我在呢，慢慢来。']);
  const parts = splitSpeechSegments('辛苦啦，夜深了先合上书闭眼深呼吸一会儿，别勉强自己。');
  assert.ok(parts.length >= 2 && parts.length <= 4);
  assert.ok(parts[0].length <= 18);
  assert.equal(parts.join(''), '辛苦啦，夜深了先合上书闭眼深呼吸一会儿，别勉强自己。');
});

test('buildVoiceDelivery keeps natural original rate (around 1.0) and omits instruction to preserve pure cloned timbre', () => {
  const cheerDay = buildVoiceDelivery({mood: 'cheer', isNight: false});
  const breatheNight = buildVoiceDelivery({mood: 'breathe', isNight: true});
  assert.ok(cheerDay.rate >= 0.98 && cheerDay.rate <= 1.05);
  assert.ok(breatheNight.rate >= 0.94 && breatheNight.rate < cheerDay.rate);
  assert.equal(cheerDay.instruction, '');
  assert.equal(buildVoiceInstruction({mood: 'breathe', isNight: true}), '');
});

test('local memory helpers extract study hints, filter secrets, and enrich dailyBookmark', () => {
  const first = extractMemoryHints('最近在准备英语六级，我习惯晚上十点前收尾。', []);
  assert.ok(first.added.some(item => /英语六级/.test(item)));
  assert.ok(first.added.some(item => /晚上十点前收尾/.test(item)));

  const secret = extractMemoryHints('记住我的 key 是 sk-1234567890abcdef', first.memory);
  assert.equal(secret.added.length, 0);
  assert.ok(secret.memory.every(item => !/sk-1234567890/.test(item)));

  const normalized = normalizeMemory(['正在写毕设', '正在写毕设', '密码123456', '']);
  assert.deepEqual(normalized, ['正在写毕设']);

  const prompt = formatMemoryPrompt(first.memory);
  assert.match(prompt, /英语六级/);

  const bookmark = dailyBookmark({now: new Date(2026, 11, 23, 15, 0), history: [], isNight: false, memory: first.memory});
  assert.match(bookmark, /英语六级/);
});
