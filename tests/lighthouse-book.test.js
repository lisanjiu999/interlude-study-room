import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBookmarkResume,
  computeObservationBook,
  effectiveStudyDays,
  mergeHistoryWithPending,
  mergeResumeTasks,
  renderObservationSvg
} from '../src/core/lighthouse-book.js';

function makeRecord({id, kind = 'focus', ended, ms = 25 * 60000, status = 'normal', note = '高数复习', tasks = []}) {
  const endMs = typeof ended === 'string' ? new Date(ended).getTime() : ended;
  return {id, kind, started: endMs - ms, ended: endMs, ms, pauses: 0, completed: true, status, note, tasks};
}

test('M13 effectiveStudyDays counts unique end-days, deduplicates IDs, ignores breaks/voided/zero-ms, and handles cross-midnight', () => {
  const history = [
    // Two sessions on 2026-06-12 -> counts as 1 day
    makeRecord({id: 'r1', ended: '2026-06-12T10:25:00+08:00'}),
    makeRecord({id: 'r2', kind: 'free', ended: '2026-06-12T15:00:00+08:00', ms: 18 * 60000}),
    // Duplicate ID must not double-count
    makeRecord({id: 'r1', ended: '2026-06-12T10:25:00+08:00'}),
    // Break & voided & zero-ms on different days must be ignored
    makeRecord({id: 'b1', kind: 'break', ended: '2026-06-13T10:30:00+08:00', ms: 5 * 60000}),
    makeRecord({id: 'v1', ended: '2026-06-14T11:00:00+08:00', status: 'voided'}),
    makeRecord({id: 'z1', ended: '2026-06-15T11:00:00+08:00', ms: 0}),
    // Cross-midnight session starting 23:50 on June 18 and ending 00:15 on June 19 -> buckets on June 19
    makeRecord({id: 'm1', ended: '2026-06-19T00:15:00+08:00', ms: 25 * 60000})
  ];

  const days = effectiveStudyDays(history);
  assert.deepEqual(days.map(d => d.dateKey), ['2026-06-12', '2026-06-19']);
  assert.equal(days[0].sessions, 2);
  assert.equal(days[1].sessions, 1);
});

test('M13 mergeHistoryWithPending keeps un-uploaded offline records and never resurrects cloud-voided synced records', () => {
  const local = [
    makeRecord({id: 'offline-1', ended: '2026-06-13T10:00:00+08:00'}),
    makeRecord({id: 'synced-keep', ended: '2026-06-12T10:00:00+08:00'}),
    makeRecord({id: 'synced-voided-elsewhere', ended: '2026-06-11T10:00:00+08:00'})
  ];
  const cloud = [
    makeRecord({id: 'synced-keep', ended: '2026-06-12T10:00:00+08:00'}),
    makeRecord({id: 'other-device', ended: '2026-06-14T10:00:00+08:00'})
  ];
  const syncedIds = new Set(['synced-keep', 'synced-voided-elsewhere']);

  const {merged, pendingUpload} = mergeHistoryWithPending(local, cloud, syncedIds);
  assert.deepEqual(pendingUpload.map(r => r.id), ['offline-1']);
  assert.deepEqual(merged.map(r => r.id), ['other-device', 'offline-1', 'synced-keep']);
});

test('M14 whale-tail bookmark respects user-only page numbers, privacy mode, and clean empty fallback', () => {
  const record = makeRecord({
    id: 'r1',
    ended: '2026-06-12T11:00:00+08:00',
    note: '精读第三章',
    tasks: [
      {id: 't1', text: '通读小节', done: true},
      {id: 't2', text: '整理两处批注', done: false}
    ]
  });

  // Visible mode with user page label
  const visible = buildBookmarkResume({
    history: [record],
    bookmark: {pageLabel: '第 47 页', nextPlan: '再看看第 47 页的图', privacyHideTitle: false}
  });
  assert.equal(visible.canResume, true);
  assert.equal(visible.headline, '从 第 47 页 继续');
  assert.equal(visible.ctaLabel, '继续上次任务');
  assert.deepEqual(visible.pendingTasks.map(t => t.id), ['t2']);

  // Privacy mode hides titles & page numbers
  const privateView = buildBookmarkResume({
    history: [record],
    bookmark: {pageLabel: '第 47 页', nextPlan: '秘密复习计划', privacyHideTitle: true}
  });
  assert.equal(privateView.headline, '上次的书签');
  assert.equal(privateView.ctaLabel, '继续上次的书签');
  assert.equal(privateView.detail.includes('秘密'), false);
  assert.equal(privateView.detail.includes('批注'), false);

  // When all tasks are done and bookmark is empty -> "开始新一轮"
  const doneOnly = makeRecord({
    id: 'r2',
    ended: '2026-06-13T11:00:00+08:00',
    tasks: [{id: 't1', text: '已完成任务', done: true}]
  });
  const emptyResume = buildBookmarkResume({history: [doneOnly], bookmark: {}});
  assert.equal(emptyResume.canResume, false);
  assert.equal(emptyResume.ctaLabel, '开始新一轮');
  assert.equal(emptyResume.pageLabel, '');
});

test('M14 mergeResumeTasks deduplicates unfinished tasks, never resurrects done tasks, and never overwrites existing drafts', () => {
  const result = mergeResumeTasks({
    existingDrafts: [{id: 'd1', text: '整理两处批注', done: false}],
    sourceTasks: [
      {id: 't1', text: '已完成的项', done: true},
      {id: 't2', text: '整理两处批注', done: false}, // duplicate text
      {id: 't3', text: '绘制思维导图', done: false}
    ],
    bookmark: {pageLabel: '第 47 页', nextPlan: '再看一遍图'},
    existingNote: '用户正在写的草稿备注'
  });

  assert.equal(result.addedCount, 1);
  assert.deepEqual(result.draftTasks.map(t => t.text), ['整理两处批注', '绘制思维导图']);
  assert.equal(result.preservedDraftNote, true);
  assert.equal(result.note, '用户正在写的草稿备注');
});

test('M15 observation book progresses across non-consecutive days and handles voiding while keeping wall-pin preference', () => {
  const threeNonConsecutiveDays = [
    makeRecord({id: 'd1', ended: '2026-06-12T10:00:00+08:00'}),
    makeRecord({id: 'd2', ended: '2026-06-15T10:00:00+08:00'}),
    makeRecord({id: 'd3', ended: '2026-06-19T19:00:00+08:00'})
  ];

  const completed = computeObservationBook(threeNonConsecutiveDays, {pinnedToWall: true, lastViewedStage: 1});
  assert.equal(completed.stage, 3);
  assert.deepEqual(completed.milestoneDates, ['2026-06-12', '2026-06-15', '2026-06-19']);
  assert.equal(completed.canPinToWall, true);
  assert.equal(completed.wallVisible, true);
  assert.equal(completed.hasNewProgress, true);

  // Voiding day 3 drops stage back to 2 and hides wall frame, while keeping pinnedToWall preference intact
  const afterVoid = computeObservationBook(
    threeNonConsecutiveDays.map(r => r.id === 'd3' ? {...r, status: 'voided'} : r),
    {pinnedToWall: true, lastViewedStage: 3}
  );
  assert.equal(afterVoid.stage, 2);
  assert.equal(afterVoid.canPinToWall, false);
  assert.equal(afterVoid.pinnedToWall, true);
  assert.equal(afterVoid.wallVisible, false);

  // Progressive SVG layers
  assert.match(renderObservationSvg(0), /obs-layer-blank/);
  assert.match(renderObservationSvg(1), /obs-layer-coast/);
  assert.doesNotMatch(renderObservationSvg(1), /obs-layer-tower/);
  assert.match(renderObservationSvg(2), /obs-layer-tower/);
  assert.doesNotMatch(renderObservationSvg(2), /obs-layer-beacon/);
  assert.match(renderObservationSvg(3, {isNight: true}), /obs-layer-beacon/);
});
