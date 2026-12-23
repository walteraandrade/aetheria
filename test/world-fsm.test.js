import { test } from 'node:test';
import assert from 'node:assert/strict';
import { room, boot, run, until, at, aboutTo, S } from './support/arena.js';

const duel = (foe = 'E', gap = 50) => {
  const b = boot(room([[2, 6, 'P'], [12, 6, foe]]));
  const e = b.game.enemies[0];
  at(b.p, e.x - gap * S, e.y);
  return { ...b, e };
};

const resolve = (world, e) => until(world, () => e.state === 'recover');

// Design rule 3: area attacks land when the visible ring reaches the player,
// never before, and never outside it.
test('ring blast: hurts the moment the expanding ring reaches the player, not before', () => {
  const { world, p, e } = duel('E', 50);
  aboutTo(e, 'ring');
  world.update(0.005);
  assert.equal(e.state, 'ring');
  until(world, () => p.hp < 5 || e.state !== 'ring');
  assert.equal(p.hp, 4);
  assert.ok(Math.abs(e.ring - 50 * S) < 8 * S, `hit at radius ${e.ring}`);
});

test('ring blast: a player beyond the ring is safe', () => {
  const { world, p, e } = duel('E', 120);
  aboutTo(e, 'ring');
  resolve(world, e);
  assert.equal(p.hp, 5);
});

test('sweep: pressing in against the singer is the safe answer', () => {
  const { world, p, e } = duel('B', 30);
  aboutTo(e, 'sweep');
  resolve(world, e);
  assert.equal(p.hp, 5);
});

test('sweep: standing in the band gets hit when the ring closes on you', () => {
  const { world, p, e } = duel('B', 150);
  aboutTo(e, 'sweep');
  world.update(0.005);
  assert.equal(p.hp, 5);
  until(world, () => p.hp < 5 || e.state !== 'sweep');
  assert.equal(p.hp, 4);
  assert.ok(Math.abs(e.ring - 150 * S) < 8 * S, `hit at radius ${e.ring}`);
});

test('sweep never reaches from farther than 170 * S', () => {
  const { world, p, e } = duel('B', 180);
  aboutTo(e, 'sweep');
  resolve(world, e);
  assert.equal(p.hp, 5);
});

test('dash: standing on the line is hit, stepping off it is not', () => {
  const still = duel('S', 100);
  aboutTo(still.e, 'dash');
  resolve(still.world, still.e);
  assert.equal(still.p.hp, 4);

  const moving = duel('S', 100);
  aboutTo(moving.e, 'dash');
  moving.e.t = 0.25;
  moving.game.keys.s = true;
  resolve(moving.world, moving.e);
  assert.equal(moving.p.hp, 5);
});

test('the dodge roll grants no invulnerability', () => {
  const { world, p, e } = duel('E', 90);
  aboutTo(e, 'ring');
  world.update(0.005);
  p.fx = 1;
  p.fy = 0;
  world.dodge();
  run(world, 0.1);
  assert.ok(p.dodge > 0 || p.hp < 5);
  resolve(world, e);
  assert.equal(p.hp, 4);
});

test('touching a creature that is not charging pushes and does not hurt', () => {
  const { world, p, e } = duel('E', 5);
  Object.assign(e, { awake: true, state: 'recover', t: 5 });
  run(world, 0.3);
  assert.equal(p.hp, 5);
  assert.ok(Math.hypot(p.x - e.x, p.y - e.y) >= (p.w + e.w) / 2 - 1);
});

test('after an attack the creature is winded, then stalks about 0.7 s and sings again', () => {
  const { world, e } = duel('E', 60);
  aboutTo(e, 'ring');
  resolve(world, e);
  const winded = until(world, () => e.state !== 'recover');
  assert.ok(winded >= 0.8, `winded for ${winded}`);
  assert.equal(e.state, 'stalk');
  const stalked = until(world, () => e.state !== 'stalk');
  assert.ok(Math.abs(stalked - 0.7) < 0.05, `stalked ${stalked}`);
  assert.equal(e.state, 'sing');
});
