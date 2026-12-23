import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/world.js';
import { SCALE as S } from '../src/levels.js';

// A corridor: player, one bell, one door, one enemy slot (grunt or boss).
const level = (enemyChar) => ({
  id: 'test',
  startHint: '',
  bellKeys: ['p5', 'm3'],
  doors: { D: { pool: ['p5'], chain: 1 } },
  // The bell sits far enough from the door that interact() near the door
  // cannot reach the bell (nearestBell wins over the door when both are close).
  map: [
    '###########',
    `#P.1...D.${enemyChar}#`,
    '###########',
  ],
});

const boot = (enemyChar = 'E') => {
  const ended = { called: false, won: null };
  const world = createGame({
    level: level(enemyChar),
    setHint: () => {},
    onEnd: (won) => { ended.called = true; ended.won = won; },
  });
  world.resetRun(false);
  world.game.running = true;
  return { world, ended };
};

const settle = (world, e) => {
  // Step until the attack resolves; small dt so the resolution frame is tight.
  for (let i = 0; i < 400 && e.state !== 'recover'; i++) world.update(0.005);
  assert.equal(e.state, 'recover');
};

test('striking the matching bell after hearing the door opens it', () => {
  const { world } = boot();
  const p = world.game.player;
  const door = world.doors[0];

  p.x = door.x - 20 * S;
  world.interact();
  assert.equal(world.game.activeDoor, door);
  assert.equal(door.song[0], 'p5');

  const bell = world.bells[0];
  p.x = bell.x;
  p.y = bell.y;
  world.swing();
  assert.equal(door.open, true);
});

test('an enemy in aggro range telegraphs before striking', () => {
  const { world } = boot();
  const e = world.game.enemies[0];
  world.game.player.x = e.x - 100 * S;
  world.game.player.y = e.y;
  world.update(0.016);
  assert.equal(e.state, 'sing');
  assert.ok(e.attack, 'the telegraph picks an attack');
});

// Design rule 3: area attacks land when the visible ring reaches the player,
// never before, and never outside it.
test('ring blast: no damage while the ring expands, damage on arrival inside it', () => {
  const { world } = boot();
  const e = world.game.enemies[0];
  const p = world.game.player;
  p.x = e.x - 50 * S; // inside RING_RADIUS (95 * S), outside touch range
  p.y = e.y;
  e.attack = { move: 'ring', interval: 'm3' };
  e.state = 'sing';
  e.t = 0.001;

  world.update(0.005); // strike: ring starts expanding
  assert.equal(e.state, 'ring');
  world.update(0.005);
  assert.equal(p.hp, 3, 'expanding ring must not hurt before it arrives');

  settle(world, e);
  assert.equal(p.hp, 2, 'ring reached a player standing inside it');
});

test('ring blast: a player beyond the ring is safe', () => {
  const { world } = boot();
  const e = world.game.enemies[0];
  const p = world.game.player;
  p.x = e.x - 120 * S; // beyond RING_RADIUS
  p.y = e.y;
  e.attack = { move: 'ring', interval: 'm3' };
  e.state = 'sing';
  e.t = 0.001;

  settle(world, e);
  assert.equal(p.hp, 3);
});

test('sweep: pressing in against the singer is the safe answer', () => {
  const { world } = boot('B');
  const e = world.game.enemies[0];
  const p = world.game.player;
  p.x = e.x - 25 * S; // inside SWEEP_SAFE (62 * S), outside touch range (20 * S)
  p.y = e.y;
  e.attack = { move: 'sweep', interval: 'tritone' };
  e.state = 'sing';
  e.t = 0.001;

  settle(world, e);
  assert.equal(p.hp, 3, 'inside the safe radius the closing ring misses');
});

test('sweep: standing in the band gets hit', () => {
  const { world } = boot('B');
  const e = world.game.enemies[0];
  const p = world.game.player;
  p.x = e.x - 150 * S; // between SWEEP_SAFE (62 * S) and SWEEP_RADIUS (230 * S)
  p.y = e.y;
  e.attack = { move: 'sweep', interval: 'tritone' };
  e.state = 'sing';
  e.t = 0.001;

  settle(world, e);
  assert.equal(p.hp, 2);
});

test('killing the boss ends the run as a win', () => {
  const { world, ended } = boot('B');
  const e = world.game.enemies[0];
  const p = world.game.player;
  e.hp = 1;
  p.x = e.x - 30 * S; // sword tip (24 * S ahead) lands within reach
  p.y = e.y;
  p.fx = 1;
  p.fy = 0;
  world.swing();
  assert.equal(e.dead, true);
  assert.equal(ended.called, true);
  assert.equal(ended.won, true);
});
