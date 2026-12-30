import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeHydrangeaBloom,
  computeRoomGrowth,
  findNewlyUnlockedMilestones,
  normalizePreviewDays
} from '../src/core/room-growth.js';
import {computeAtmosphere} from '../src/core/atmosphere-state.js';

test('Room growth unlocks lighthouse on Day 3, hydrangea bloom across Days 4-6, and whale breach on Day 9', () => {
  const day0 = computeRoomGrowth(0);
  assert.equal(day0.lighthouseLit, false);
  assert.equal(day0.hydrangeaBloom, 0);
  assert.equal(day0.whaleUnlocked, false);
  assert.equal(day0.nextMilestone?.id, 'lighthouse');

  const day3 = computeRoomGrowth(3);
  assert.equal(day3.lighthouseLit, true);
  assert.equal(day3.hydrangeaBloom, 0);
  assert.equal(day3.whaleUnlocked, false);
  assert.equal(day3.nextMilestone?.id, 'hydrangea');

  const day4 = computeRoomGrowth(4);
  const day5 = computeRoomGrowth(5);
  const day6 = computeRoomGrowth(6);
  assert.ok(day4.hydrangeaBloom > 0.2 && day4.hydrangeaBloom < 0.5);
  assert.ok(day5.hydrangeaBloom > 0.6 && day5.hydrangeaBloom < 0.9);
  assert.equal(day6.hydrangeaBloom, 1);
  assert.equal(day6.hydrangeaStageLabel, '窗台盛放');
  assert.equal(day6.whaleUnlocked, false);
  assert.equal(day6.nextMilestone?.id, 'whale');

  const day9 = computeRoomGrowth(9);
  assert.equal(day9.lighthouseLit, true);
  assert.equal(day9.hydrangeaBloom, 1);
  assert.equal(day9.whaleUnlocked, true);
  assert.equal(day9.nextMilestone, null);
});

test('Room growth preview overrides 3D flags without mutating actualDays or actualUnlocked', () => {
  const preview9 = computeRoomGrowth(1, {previewDays: 9});
  assert.equal(preview9.isPreview, true);
  assert.equal(preview9.actualDays, 1);
  assert.equal(preview9.effectiveDays, 9);
  assert.equal(preview9.lighthouseLit, true);
  assert.equal(preview9.hydrangeaBloom, 1);
  assert.equal(preview9.whaleUnlocked, true);
  assert.equal(preview9.milestones[0].unlocked, true);
  assert.equal(preview9.milestones[0].actualUnlocked, false);
  assert.equal(preview9.milestones[0].remainingDays, 2);

  assert.equal(normalizePreviewDays(''), null);
  assert.equal(normalizePreviewDays(null), null);
  assert.equal(normalizePreviewDays(12), 9);
  assert.equal(normalizePreviewDays(-3), 0);
  assert.equal(computeHydrangeaBloom(6), 1);
});

test('Atmosphere beacon strictly respects beaconUnlocked flag while preserving default compatibility', () => {
  const lockedNight = computeAtmosphere({lightingMode: 'evening', weatherMode: 'clear', beaconUnlocked: false});
  assert.equal(lockedNight.beacon, 0);
  assert.equal(lockedNight.beaconUnlocked, false);

  const unlockedNight = computeAtmosphere({lightingMode: 'evening', weatherMode: 'clear', beaconUnlocked: true});
  assert.ok(unlockedNight.beacon > 0.8);
  assert.equal(unlockedNight.beaconUnlocked, true);
});

test('findNewlyUnlockedMilestones detects exact Day 3, 6, and 9 crossings', () => {
  assert.deepEqual(findNewlyUnlockedMilestones(1, 2).map(m => m.id), []);
  assert.deepEqual(findNewlyUnlockedMilestones(2, 3).map(m => m.id), ['lighthouse']);
  assert.deepEqual(findNewlyUnlockedMilestones(5, 6).map(m => m.id), ['hydrangea']);
  assert.deepEqual(findNewlyUnlockedMilestones(8, 9).map(m => m.id), ['whale']);
  assert.deepEqual(findNewlyUnlockedMilestones(0, 9).map(m => m.id), ['lighthouse', 'hydrangea', 'whale']);
});
