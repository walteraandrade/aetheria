import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMap } from '../src/world.js';
import { WORLD, TILE } from '../src/levels.js';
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
  assert.equal(parsed.crystal, null);
});

test('door pools come from the level legend', () => {
  const parsed = parseMap(WORLD);
  const pools = parsed.doors.map((d) => d.pool);
  assert.ok(pools.some((p) => p.length === 1 && p[0] === 'p8'), 'the first door has no choice in it');
  const bellKeys = new Set(parsed.bells.map((b) => b.key));
  assert.ok(pools.every((p) => p.every((key) => bellKeys.has(key))), 'every door can be answered by some bell');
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
