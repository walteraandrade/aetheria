import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMap } from '../src/world.js';
import { WORLD, MAPS, TILE } from '../src/levels.js';
import { INTERVALS, randomRoot } from '../src/intervals.js';

const HALF = TILE / 2;

test('overworld string map parses into the expected entities', () => {
  const parsed = parseMap(WORLD);

  assert.equal(parsed.bells.length, 5);
  assert.deepEqual(parsed.bells.map((b) => b.key).sort(), ['M3', 'm3', 'p5', 'p8', 'p8']);
  assert.equal(parsed.doors.length, 3);
  assert.equal(parsed.enemySpawns.filter((e) => e.kind === 'scout').length, 1);
  assert.equal(parsed.enemySpawns.filter((e) => e.kind === 'grunt').length, 2);
  assert.equal(parsed.enemySpawns.filter((e) => e.kind === 'boss').length, 1);
  assert.ok(parsed.playerSpawn);
});

test('door pools come from the level legend', () => {
  const parsed = parseMap(WORLD);
  const pools = parsed.doors.map((d) => d.pool);
  assert.ok(pools.some((p) => p.length === 1 && p[0] === 'p8'), 'the first door has no choice in it');
  assert.ok(pools.every((p) => p.every((key) => INTERVALS[key])), 'every pool key is a known interval');
});

test('point entities are tile-centered, solids are tile-sized', () => {
  const parsed = parseMap(WORLD);
  for (const b of parsed.bells) {
    assert.equal((b.x - HALF) % TILE, 0);
    assert.equal((b.y - HALF) % TILE, 0);
  }
  for (const s of parsed.solids) {
    assert.equal(s.w, TILE);
    assert.equal(s.h, TILE);
  }
});

test('randomRoot stays inside the singable band', () => {
  for (let i = 0; i < 500; i++) {
    const r = randomRoot();
    assert.ok(r >= 48 && r < 72, `root ${r} out of [48, 72)`);
  }
});

// Opens doors the way a player must: only once every sound the door may sing
// has a bell on the near side. A map that fails this can lock a run for good.
for (const level of MAPS) {
  test(`${level.id}: every place is reachable and every door answerable in time`, () => {
    const parsed = parseMap(level);
    const cellOf = ({ x, y }) => `${Math.floor(x / TILE)},${Math.floor(y / TILE)}`;
    const closed = new Map(parsed.doors.map((d) => [cellOf(d), d]));
    const start = parsed.playerSpawn ?? parsed.portals[0];

    const flood = () => {
      const seen = new Set([cellOf(start)]);
      const queue = [...seen];
      while (queue.length) {
        const [c, r] = queue.pop().split(',').map(Number);
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const key = `${c + dc},${r + dr}`;
          if (seen.has(key) || closed.has(key) || (level.map[r + dr]?.[c + dc] ?? '#') === '#') continue;
          seen.add(key);
          queue.push(key);
        }
      }
      return seen;
    };

    for (;;) {
      const seen = flood();
      const heard = new Set(parsed.bells.filter((b) => seen.has(cellOf(b))).map((b) => b.key));
      const next = [...closed].find(([key, door]) => {
        const [c, r] = key.split(',').map(Number);
        const touching = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => seen.has(`${c + dc},${r + dr}`));
        return touching && door.pool.every((k) => heard.has(k));
      });
      if (!next) break;
      closed.delete(next[0]);
    }

    assert.equal(closed.size, 0, `unanswerable doors at ${[...closed.keys()].join(' ')}`);
    const seen = flood();
    for (const kind of ['bells', 'portals', 'enemySpawns', 'shrines', 'vessels', 'stones']) {
      for (const e of parsed[kind]) assert.ok(seen.has(cellOf(e)), `${kind} at ${cellOf(e)} is walled off`);
    }
  });
}

test('every portal lands on a portal that exists', () => {
  const ids = Object.fromEntries(MAPS.map((l) => [l.id, parseMap(l).portals.map((p) => p.id)]));
  for (const level of MAPS) {
    for (const p of parseMap(level).portals) assert.ok(ids[p.to]?.includes(p.spawn), `${level.id} -> ${p.to}#${p.spawn}`);
  }
});
