import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, TILE } from '../src/levels.js';
import { ZONES, zoneAt } from '../src/zones.js';

for (const level of MAPS) {
  test(`${level.id}: zones tile the map without gaps or overlaps`, () => {
    level.map.forEach((row, r) => [...row].forEach((_, c) => {
      const hits = ZONES[level.id].filter((z) =>
        z.rects.some(([c0, r0, c1, r1]) => c >= c0 && c <= c1 && r >= r0 && r <= r1));
      assert.equal(hits.length, 1, `tile ${c},${r} belongs to ${hits.length} zones`);
    }));
    assert.equal(zoneAt(level.id, TILE / 2, TILE / 2), zoneAt(level.id, 0, 0));
  });
}
