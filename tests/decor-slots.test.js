import test from 'node:test';
import assert from 'node:assert/strict';
import {decorSlots, defaultDecor, resolveDecorItems, validateDecor} from '../src/room-furnishing.js';

test('decor slots validate known types and safely reset legacy array layouts', () => {
  assert.deepEqual(validateDecor(null), defaultDecor());
  assert.deepEqual(validateDecor([{id: 'legacy', type: 'plant', x: 0, y: 0, z: 0}]), defaultDecor());

  const valid = validateDecor({'sofa-table': 'plant', 'shelf-top': 'invalid-prop', 'desk-corner': 'clock'});
  assert.equal(valid['sofa-table'], 'plant');
  assert.equal(valid['shelf-top'], null);
  assert.equal(valid['desk-corner'], 'clock');
});

test('resolveDecorItems maps filled slots to calibrated tabletop coordinates', () => {
  const items = resolveDecorItems({'sofa-table': 'book', 'desk-corner': 'clock'});
  assert.equal(items.length, 2);
  const sofaSlot = decorSlots.find(s => s.id === 'sofa-table');
  const deskSlot = decorSlots.find(s => s.id === 'desk-corner');
  assert.deepEqual([items[0].x, items[0].y, items[0].z], sofaSlot.position);
  assert.equal(items[0].rotation, sofaSlot.rotation);
  assert.deepEqual([items[1].x, items[1].y, items[1].z], deskSlot.position);
  assert.equal(items[1].rotation, deskSlot.rotation + Math.PI / 2);
});
