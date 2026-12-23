import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readState, formatTime } from '../src/hud.js';
import { TILE } from '../src/levels.js';

const enemy = (over) => ({ kind: 'grunt', boss: false, dead: false, state: 'patrol', hp: 3, hpMax: 3, ...over });

const world = (over = {}) => ({
  game: {
    player: { x: TILE, y: TILE, hp: 2, maxHp: 4 },
    enemies: [],
    ...over,
  },
  stones: [],
});

test('hearts, zone and a quiet world', () => {
  const s = readState(world(), 'overworld');
  assert.equal(s.hp, 2);
  assert.equal(s.maxHp, 4);
  assert.equal(s.zone.id, 'clearing');
  assert.equal(s.boss, null);
  assert.equal(s.stone, null);
  assert.equal(s.danger, false);
});

test('the boss bar belongs to an awake, living boss', () => {
  const boss = enemy({ kind: 'boss', boss: true, hp: 5, hpMax: 10 });
  const read = (e) => readState(world({ enemies: [e] }), 'overworld').boss;
  assert.equal(read({ ...boss, awake: false }), null);
  assert.deepEqual(read({ ...boss, awake: true }), { kind: 'boss', ratio: 0.5 });
  assert.equal(read({ ...boss, awake: true, dead: true }), null);
});

test('danger is any awake creature', () => {
  const read = (e) => readState(world({ enemies: [e] }), 'overworld').danger;
  assert.equal(read(enemy({ awake: true })), true);
  assert.equal(read(enemy({ awake: false })), false);
  assert.equal(read(enemy({ awake: true, dead: true })), false);
});

test('a stone speaks only while the player is near it', () => {
  const w = { ...world(), stones: [{ id: 'bridge', near: false }, { id: 'clearing', near: true }] };
  assert.equal(readState(w, 'overworld').stone, 'clearing');
});

test('time reads as minutes, then hours', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(75.9), '1:15');
  assert.equal(formatTime(3725), '1:02:05');
});
