import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDeco, buildFlora, FLORA } from '../src/deco.js';
import { TILE, WORLD, CHOIR, HOUSE } from '../src/levels.js';
import { parseMap } from '../src/world.js';

const cellOf = (x, y) => [Math.floor(x / TILE), Math.floor(y / TILE)];
const wall = (map, c, r) => (map[r]?.[c] ?? '#') === '#';

test('nothing that looks solid overlaps a walkable cell', () => {
  for (const level of [WORLD, CHOIR, HOUSE]) {
    const flora = buildFlora(level.map);
    assert.ok(flora.length > 10, level.id);
    for (const f of flora) {
      const { w, h } = FLORA[f.key];
      const [c0, r0] = cellOf(f.x - (w * f.scale) / 2, f.y - h * f.scale);
      const [c1, r1] = cellOf(f.x + (w * f.scale) / 2 - 1, f.y - 1);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) assert.ok(wall(level.map, c, r), `${level.id} ${f.key} covers ${c},${r}`);
      }
    }
  }
});

test('floor props are small, sit on floor and keep off entities', () => {
  for (const level of [WORLD, CHOIR, HOUSE]) {
    const parsed = parseMap(level);
    const deco = buildDeco(level, parsed);
    assert.ok(deco.length > 5, level.id);
    const taken = new Set(
      [...parsed.bells, ...parsed.shrines, ...parsed.vessels, ...parsed.stones, ...parsed.enemySpawns]
        .map((e) => cellOf(e.x, e.y).join()),
    );
    for (const d of deco) {
      const [c, r] = cellOf(d.x, d.y);
      assert.ok(!wall(level.map, c, r));
      assert.ok(!taken.has([c, r].join()));
      assert.ok(d.size <= TILE);
    }
  }
});
