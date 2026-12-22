import test from 'node:test';
import assert from 'node:assert/strict';
import {openPalmConfidence} from '../src/open-palm.js';

function hand(fingerTips) {
  const points = Array.from({length: 21}, () => ({x: 0, y: 0, z: 0}));
  points[0] = {x: 0, y: 0, z: 0};
  const fingers = [[8, 6], [12, 10], [16, 14], [20, 18]];
  fingers.forEach(([tip, joint], index) => {
    const x = (index - 1.5) * .04;
    points[joint] = {x, y: .48, z: 0};
    points[tip] = {x, y: fingerTips[index], z: 0};
  });
  return points;
}

test('open-palm geometry recovers a clear palm when classifier confidence is low', () => {
  const landmarks = hand([.9, 1, .95, .85]);
  assert.equal(openPalmConfidence(.58, landmarks, null, 4 / 3), .8);
});

test('closed fingers do not pass the geometric open-palm fallback', () => {
  const landmarks = hand([.3, .28, .32, .25]);
  assert.equal(openPalmConfidence(.58, landmarks, null, 4 / 3), .58);
  assert.equal(openPalmConfidence(undefined, landmarks, null, 4 / 3), 0);
});

test('three extended fingers are enough when one finger is occluded or curled', () => {
  const landmarks = hand([.9, .95, .92, .3]);
  assert.equal(openPalmConfidence(.6, landmarks, null, 4 / 3), .8);
});

test('high classifier confidence remains authoritative', () => {
  const landmarks = hand([.3, .28, .32, .25]);
  assert.equal(openPalmConfidence(.82, landmarks, null, 4 / 3), .82);
});
