import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DEFAULT_ROOM_PACK, plateUrl, validateRoomPack} from '../src/core/room-pack.js';

test('shipped room-pack.json validates cleanly and matches expected room metadata', () => {
  const raw = JSON.parse(readFileSync(new URL('../public/scene/room-pack.json', import.meta.url), 'utf8'));
  const pack = validateRoomPack(raw);
  assert.equal(pack.id, 'whale-sunroom');
  assert.deepEqual(pack.decorSlots.find(slot => slot.id === 'shelf-top').position, [-.92, .892, -5.56]);
  assert.equal(pack.decorSlots.length, 3);
  assert.equal(plateUrl(pack, 'sofa'), '/scene/sofa.webp');
  assert.equal(plateUrl(pack, 'computer', true), '/scene/computer-empty.webp');
});

test('validateRoomPack falls back safely on missing or malformed fields', () => {
  const fallback = validateRoomPack(null);
  assert.deepEqual(fallback.seats.sofa.lightCenter, DEFAULT_ROOM_PACK.seats.sofa.lightCenter);

  const partial = validateRoomPack({
    id: 'winter-fireplace',
    assets: {platePrefix: '/packs/winter/'},
    seats: {sofa: {label: '壁炉单椅', lightCenter: 'invalid'}},
    decorSlots: [{id: 'bad'}]
  });
  assert.equal(partial.id, 'winter-fireplace');
  assert.equal(plateUrl(partial, 'sofa'), '/packs/winter/sofa.webp');
  assert.equal(partial.seats.sofa.label, '壁炉单椅');
  assert.deepEqual(partial.seats.sofa.lightCenter, DEFAULT_ROOM_PACK.seats.sofa.lightCenter);
  assert.equal(partial.decorSlots.length, DEFAULT_ROOM_PACK.decorSlots.length);
});
