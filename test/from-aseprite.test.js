import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromAseprite } from '../src/maps/fromAseprite.js';
import { TILE } from '../src/levels.js';

const entity = (kind, col, row, props = {}) =>
  ({ kind, x: col * TILE, y: row * TILE, w: TILE, h: TILE, props });

const doc = (overrides = {}) => ({
  name: 'testmap',
  cols: 3,
  rows: 3,
  tileWidth: TILE,
  tileHeight: TILE,
  layers: [
    { name: 'ground', cells: [0, 0, 0, 0, 0, 0, 0, 0, 0], tiles: { 0: {} }, tileset: {} },
    { name: 'terrain', cells: [1, 1, 1, 1, 0, 1, 1, 1, 1], tiles: { 1: { solid: true } }, tileset: {} },
  ],
  entities: [entity('player', 1, 1)],
  ...overrides,
});

test('solid tiles on any layer become walls', () => {
  const { level, parsed } = fromAseprite(doc());
  assert.deepEqual(level.map, ['###', '#.#', '###']);
  assert.equal(parsed.solids.length, 8);
});

test('entity kinds map to the shapes parseMap builds', () => {
  const { parsed } = fromAseprite(doc({
    entities: [
      entity('player', 1, 1),
      entity('bell', 1, 1, { interval: 'p5' }),
      entity('door', 1, 1, { pool: 'p5, m3' }),
      entity('enemy', 1, 1),
      entity('boss', 1, 1),
      entity('scout', 1, 1),
    ],
  }));
  assert.equal(parsed.bells[0].key, 'p5');
  assert.deepEqual(parsed.doors[0].pool, ['p5', 'm3']);
  assert.deepEqual(parsed.enemySpawns.map((e) => e.kind).sort(), ['boss', 'grunt', 'scout']);
});

test('a portal with an id doubles as an arrival point', () => {
  const { parsed } = fromAseprite(doc({
    entities: [
      entity('player', 1, 1),
      entity('portal', 1, 1, { to: 'house', spawn: 'front-door', id: 'house-exit' }),
    ],
  }));
  assert.equal(parsed.portals.length, 1);
  assert.ok(parsed.spawnPoints['house-exit']);
});

test('spawnAt picks the arrival point over the player marker', () => {
  const { parsed } = fromAseprite(doc({
    entities: [
      entity('player', 1, 1),
      entity('spawn', 2, 1, { id: 'east' }),
    ],
  }), { spawnAt: 'east' });
  assert.equal(parsed.playerSpawn.x, 2 * TILE + TILE / 2);
});

test('contract violations fail loudly', () => {
  assert.throws(() => fromAseprite(doc({ tileWidth: 32 })), /32x64/);
  assert.throws(() => fromAseprite(doc({ layers: [] })), /no terrain layers/);
  assert.throws(
    () => fromAseprite(doc({ entities: [entity('player', 1, 1), entity('bell', 1, 1)] })),
    /without an "interval"/,
  );
  assert.throws(() => fromAseprite(doc(), { spawnAt: 'nowhere' }), /no spawn point/);
  assert.throws(() => fromAseprite(doc({ entities: [] })), /no entity of kind "player"/);
});
