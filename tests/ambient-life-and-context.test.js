import test from 'node:test';
import assert from 'node:assert/strict';
import {createAmbientLifeController} from '../src/core/ambient-life.js';
import {formatRoomContextPrompt, localCompanionReply} from '../src/core/ai-companion.js';

test('Ambient life controller reacts to thunder and bay wonders with bounded reflex glances and cooldowns', () => {
  const ctrl = createAmbientLifeController({rng: () => 0.5});

  assert.equal(ctrl.notifyThunder(10), true);
  // Cooldown suppresses duplicate thunder flashes immediately after
  assert.equal(ctrl.notifyThunder(15), false);

  const before = ctrl.update({now: 10.05, dt: 0.05});
  assert.equal(before.activeKind, null);

  const peak = ctrl.update({now: 10.55, dt: 0.1});
  assert.equal(peak.activeKind, 'thunder-glance');
  assert.ok(peak.windowLook > 0.4);
  assert.equal(peak.shouldBlink, true);

  // Bay wonder triggers admiring window gaze with gentle smile
  assert.equal(ctrl.notifyWonder(20), true);
  const wonderState = ctrl.update({now: 21.6, dt: 0.1});
  assert.equal(wonderState.activeKind, 'wonder-gaze');
  assert.ok(wonderState.windowLook > 0.6);
  assert.ok(wonderState.smile > 0.2);
});

test('Ambient life controller exhibits late-night drowsiness and silent self-hydration in long calm focus', () => {
  const ctrl = createAmbientLifeController({rng: () => 0});
  // With rng=0, nextDrowsyAt starts at 48s and nextSilentSipSec starts at 420s
  const drowsyStart = ctrl.update({now: 48.0, dt: 0.1, isLateNight: true, mode: 'focus'});
  const drowsyPeak = ctrl.update({now: 50.0, dt: 0.1, isLateNight: true, mode: 'focus'});
  assert.equal(drowsyPeak.activeKind, 'late-night-drowsy');
  assert.ok(drowsyPeak.eyelid > 0.35);
  assert.ok(drowsyPeak.headPitch > 0.02);
  assert.equal(drowsyStart.requestSilentSip, false);

  // Accumulate 420s of uninterrupted calm focus to trigger a silent sip
  let sipTriggered = false;
  for (let i = 0; i < 425; i++) {
    const step = ctrl.update({
      now: 60 + i,
      dt: 1.0,
      isLateNight: false,
      mode: 'focus',
      canSilentSip: true
    });
    if (step.requestSilentSip) {
      sipTriggered = true;
      break;
    }
  }
  assert.equal(sipTriggered, true);
});

test('formatRoomContextPrompt and localCompanionReply weave live weather, tasks, decor, wonders, and recent events', () => {
  const ctx = {
    seat: 'computer',
    slotLabel: '深夜',
    weatherLabel: '暴雨',
    isNight: true,
    mode: 'focus',
    remainingMinutes: 14.2,
    note: '高数第三章',
    tasksTotal: 3,
    tasksDone: 1,
    nextTask: '攻克定积分换元题',
    todaySessions: 2,
    todayMinutes: 65,
    decorLabels: ['桌面绿植', '鲸鱼瓷杯摆件'],
    soundPlaying: true,
    trackTitle: '窗台细雨 · 毡音钢琴',
    recentWonder: '星夜蓝眼泪',
    almanacCount: 5,
    almanacTotal: 12,
    recentEvent: '用户刚刚轻轻摸了你的头'
  };

  const prompt = formatRoomContextPrompt(ctx);
  assert.match(prompt, /书桌电脑位 · 深夜 · 暴雨/);
  assert.match(prompt, /高数第三章/);
  assert.match(prompt, /攻克定积分换元题/);
  assert.match(prompt, /星夜蓝眼泪/);
  assert.match(prompt, /桌面绿植/);
  assert.match(prompt, /窗台细雨/);
  assert.match(prompt, /轻轻摸了你的头/);

  const wonderReply = localCompanionReply('窗外刚刚好漂亮啊', ctx);
  assert.match(wonderReply.text, /星夜蓝眼泪/);
  assert.equal(wonderReply.mood, 'lookOutside');

  const stuckReply = localCompanionReply('这道题卡住了好难', ctx);
  assert.match(stuckReply.text, /攻克定积分换元题/);

  const tiredReply = localCompanionReply('有点累了', ctx);
  assert.match(tiredReply.text, /65 分钟/);
});
