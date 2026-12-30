import test from 'node:test';
import assert from 'node:assert/strict';
import {pageTurn, readingPose} from '../src/reading-book.js';
import {drinkPhase} from '../src/drink-motion.js';

test('M08 page turn: eyes lead the hand before lift, and paper settles slightly after landing', () => {
  const early = readingPose(9.2, 0.16, 9.2);
  assert.ok(early.gazeLead > 0.7, `expected gazeLead > 0.7 at t=0.16s, got ${early.gazeLead}`);
  assert.equal(early.hand, 0, 'hand should not lift before eyes arrive at the page corner');

  const midLift = readingPose(9.2, pageTurn.lift, 9.2);
  assert.ok(midLift.hand > 0.9, 'hand should be engaged at page lift');

  const settling = readingPose(9.2, pageTurn.land + 0.10, 9.2);
  assert.ok(settling.settle > 0.15, `expected gentle paper settle after landing, got ${settling.settle}`);

  const finished = readingPose(9.2, pageTurn.end, 9.2);
  assert.equal(finished.settle, 0, 'paper settle should decay cleanly to 0 at turn end');
});

test('M08 drink motion: eyes glance toward cup before reach and check placement before setting down', () => {
  for (const seat of ['sofa', 'computer']) {
    const preReach = drinkPhase(0.95, seat);
    assert.ok(preReach.gaze > 0.7, `${seat}: expected eye glance > 0.7 before reach, got ${preReach.gaze}`);
    assert.equal(preReach.reach, 0, `${seat}: hand reach should not start before t=1.05s`);

    const returnCheck = drinkPhase(8.1, seat);
    assert.ok(returnCheck.gaze > 0.8, `${seat}: expected placement eye check > 0.8 while setting cup down`);
    assert.equal(returnCheck.sip, 0);
  }
});
