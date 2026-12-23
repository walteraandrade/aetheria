import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/maps/session.js';
import { stubFetch } from './support/maps.js';
import { room, boot, run, at, aboutTo, S } from './support/arena.js';

stubFetch();

const phrase = (song) => {
  const b = boot(room([[2, 6, 'P'], [6, 6, '1'], [10, 6, '2'], [20, 6, 'D']],
    { doors: { D: { pool: ['p5', 'm3'], chain: song.length } } }));
  const [door] = b.world.doors;
  Object.assign(door, { song, heard: true });
  b.game.activeDoor = door;
  const strike = (i) => {
    at(b.p, b.world.bells[i].x + 10 * S, b.world.bells[i].y);
    run(b.world, 0.4);
    b.world.swing();
  };
  return { ...b, door, strike };
};

test('a wrong bell starts the phrase over, as the door does when it sings again', () => {
  const { door, strike } = phrase(['p5', 'm3']);
  strike(0);
  assert.equal(door.step, 1);
  strike(0);
  assert.equal(door.step, 0);
  strike(0);
  strike(1);
  assert.equal(door.open, true);
});

test('the same bell can answer twice at the pace of the sword', () => {
  const { door, strike } = phrase(['p5', 'p5']);
  strike(0);
  strike(0);
  assert.equal(door.open, true);
});

test('a run ends once, even when both sides land the last blow together', () => {
  const { world, log, game, p } = boot(room([[4, 6, 'P'], [10, 6, 'Q'], [5, 6, 'S']]));
  const mother = game.enemies.find((e) => e.kind === 'mother');
  const scout = game.enemies.find((e) => e.kind === 'scout');
  p.hp = 1;
  mother.hp = 1;
  aboutTo(scout, 'dash');
  at(scout, p.x + 14 * S, p.y);
  game.bolts.push({ x: mother.x, y: mother.y, vx: 0, vy: 0, r: 6 * S, returned: true, travelled: 0, owner: mother });
  run(world, 0.1);
  assert.equal(log.ended.length, 1);
});

const session = async (extra = {}) => {
  const saves = [];
  const s = createSession({
    urlFor: (name) => `/maps/${name}.json`, setHint: () => {}, onEnd: () => {}, onSave: (j) => saves.push(j), ...extra,
  });
  await s.restart('overworld', undefined, { keepProgress: false });
  return { s, saves };
};

test('a kill, the zone it wakes and a fall are all saved as they happen', async () => {
  const { s, saves } = await session();
  const { world } = s.state;
  const scout = world.game.enemies.find((e) => e.kind === 'scout');
  Object.assign(scout, { hp: 1, state: 'recover', t: 5 });
  Object.assign(world.game.player, { x: scout.x - 34 * S, y: scout.y, fx: 1, fy: 0 });
  world.swing();
  run(world, 0.05);
  assert.equal(saves.at(-1).maps.overworld.slain.length, 1);
  assert.ok(saves.at(-1).lifted.includes('bridge'));

  const grunt = world.game.enemies.find((e) => e.kind === 'grunt');
  world.game.player.hp = 1;
  world.game.grace = 0;
  aboutTo(grunt, 'dash');
  at(world.game.player, grunt.x + 20 * S, grunt.y);
  run(world, 0.3);
  assert.equal(saves.at(-1).stats.falls, 1);
});

test('a map that fails to load gives the player back their feet', async () => {
  const { s } = await session({ urlFor: (name) => (name === 'house' ? '/missing.json' : `/maps/${name}.json`) });
  const { world } = s.state;
  const portal = world.portals.find((p) => p.to === 'house');
  at(world.game.player, portal.x + 32, portal.y + 32);
  run(world, 0.02);
  await new Promise((done) => setTimeout(done, 20));
  assert.equal(s.state.world, world);
  assert.equal(world.game.running, true);
});
