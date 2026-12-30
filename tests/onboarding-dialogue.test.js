import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOnboardingPayload,
  composeOnboardingStep,
  normalizeOnboardingTasks,
  shouldAutoShowOnboarding
} from '../src/core/onboarding-dialogue.js';

test('shouldAutoShowOnboarding triggers only for brand-new idle users without effective study records', () => {
  assert.equal(shouldAutoShowOnboarding({onboardingDone: false, history: [], active: null}), true);
  assert.equal(shouldAutoShowOnboarding({onboardingDone: true, history: [], active: null}), false);
  assert.equal(shouldAutoShowOnboarding({onboardingDone: false, history: [], active: {id: 'a1'}}), false);

  // Break or voided records do not count as completed study sessions
  const nonEffective = [
    {id: 'b1', kind: 'break', ended: Date.now(), ms: 300000, status: 'normal'},
    {id: 'v1', kind: 'focus', ended: Date.now(), ms: 1500000, status: 'voided'}
  ];
  assert.equal(shouldAutoShowOnboarding({onboardingDone: false, history: nonEffective, active: null}), true);

  const realStudy = [
    {id: 'f1', kind: 'focus', ended: Date.now(), ms: 1500000, status: 'normal'}
  ];
  assert.equal(shouldAutoShowOnboarding({onboardingDone: false, history: realStudy, active: null}), false);
});

test('normalizeOnboardingTasks deduplicates, trims, caps at 3, and provides fallback when empty', () => {
  const cleaned = normalizeOnboardingTasks(['  先看目录 ', '先看目录', '做两道例题', '整理错题', '第四项被裁'], '高数');
  assert.deepEqual(cleaned, ['先看目录', '做两道例题', '整理错题']);

  const fallback = normalizeOnboardingTasks(['  ', ''], '雅思阅读');
  assert.equal(fallback.length, 3);
  assert.match(fallback[0], /雅思阅读/);
});

test('buildOnboardingPayload produces note, 3 checklist tasks, bookmark patch, memory hint, and focus minutes', () => {
  const payload = buildOnboardingPayload({
    goal: '复习线性代数第二章',
    tasks: ['通读矩阵定义', '手算 3 道乘法例题', '总结易错性质'],
    minutes: 25,
    now: 1700000000000
  });

  assert.equal(payload.note, '复习线性代数第二章');
  assert.equal(payload.focusMinutes, 25);
  assert.equal(payload.draftTasks.length, 3);
  assert.equal(payload.draftTasks.every(t => !t.done && t.id.startsWith('onboard-')), true);
  assert.equal(payload.bookmarkPatch.nextPlan, '复习线性代数第二章');
  assert.match(payload.memoryHint, /近期专注：复习线性代数第二章/);

  // Invalid duration defaults safely to 25
  const fallbackDur = buildOnboardingPayload({goal: '背单词', tasks: ['A'], minutes: 999});
  assert.equal(fallbackDur.focusMinutes, 25);
});

test('composeOnboardingStep walks through notebook, checklist, and 25-minute timer in order', () => {
  const s1 = composeOnboardingStep({step: 1});
  const s2 = composeOnboardingStep({step: 2, goal: '高数第三章', taskCount: 3});
  const s3 = composeOnboardingStep({step: 3, goal: '高数第三章', taskCount: 3, minutes: 25});

  assert.match(s1.badge, /记事本/);
  assert.match(s2.badge, /学习清单/);
  assert.match(s2.speech, /高数第三章/);
  assert.match(s3.badge, /专注计时/);
  assert.match(s3.speech, /25 分钟/);
});
