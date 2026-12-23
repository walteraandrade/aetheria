import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/maps/session.js';
import { stubFetch } from './support/maps.js';
import { createBot, flood, reachable, walk, DT } from './support/bot.js';
import { TILE, SCALE as S } from '../src/levels.js';

stubFetch();

const settle = () => new Promise((done) => setImmediate(done));
const middle = (o) => ({ x: o.x + TILE / 2, y: o.y + TILE / 2 });
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const nearest = (p, list) => [...list].sort((a, b) => gap(p, a) - gap(p, b))[0];
const beside = (field, o) => [[1, 0], [-1, 0], [0, 1], [0, -1]]
  .map(([dc, dr]) => ({ x: o.x + dc * TILE, y: o.y + dr * TILE }))
  .find((c) => reachable(field, c));

// Seeded so a failing run can be replayed.
const seed = (n) => {
  Math.random = () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const newSession = async (onEnd = () => {}) => {
  const session = createSession({ urlFor: (n) => `/maps/${n}.json`, setHint: () => {}, onEnd });
  await session.restart('overworld', undefined, { keepProgress: false });
  return session;
};

// What the bot does next when nothing is attacking it.
const objective = (session, bot, visited) => {
  const world = session.state.world;
  const { game } = world;
  const p = game.player;
  const field = flood(world);
  const alive = game.enemies.filter((e) => !e.dead);
  const singing = alive.filter((e) => e.awake && gap(p, e) < 200 * S);
  const foes = alive.filter((e) => reachable(field, e));

  if (singing.length) {
    const monk = singing.find((e) => e.kind === 'monk' && reachable(field, e));
    const target = monk ?? nearest(p, singing.filter((e) => reachable(field, e)));
    if (target) return bot.fight(world, target);
  }
  const shrine = world.shrines.find((s) => !s.lit && reachable(field, s));
  if (shrine) return walk(world, shrine);
  const vessel = world.vessels.find((v) => !v.taken && reachable(field, v));
  if (vessel) return walk(world, vessel);

  if (session.state.name === 'overworld' && !visited.has('house')) {
    const house = world.portals.find((o) => o.to === 'house');
    return walk(world, middle(house));
  }
  if (session.state.name === 'house') return walk(world, middle(world.portals[0]));

  if (foes.length) return bot.fight(world, nearest(p, foes));

  for (const door of world.doors.filter((d) => !d.open)) {
    const stand = beside(field, middle(door));
    if (!stand || !door.pool.every((k) => world.bells.some((b) => b.key === k && reachable(field, b)))) continue;
    if (game.activeDoor !== door) {
      if (gap(p, middle(door)) > 40 * S) return walk(world, stand);
      return world.interact();
    }
    const bell = world.bells.find((b) => b.key === door.song[door.step] && reachable(field, b));
    if (gap(p, bell) > 26 * S) return walk(world, bell);
    game.stick.x = 0;
    game.stick.y = 0;
    return world.swing();
  }

  const onward = world.portals.find((o) => o.to === 'choir' && o.open);
  if (onward) return walk(world, middle(onward));
  throw new Error(`bot: nothing left to do on ${session.state.name}`);
};

const playThrough = async (n) => {
  seed(n);
  const ended = [];
  const session = await newSession((won) => ended.push(won));
  const bot = createBot({ ear: true });
  const visited = new Set();
  const fights = {};
  let frames = 0;
  while (!ended.includes(true)) {
    const { world, name } = session.state;
    visited.add(name);
    if (!world.game.running) {
      if (ended.at(-1) === false && world.game.player.hp <= 0) {
        ended.pop();
        await session.respawn();
      }
      await settle();
      continue;
    }
    world.game.stick.x = 0;
    world.game.stick.y = 0;
    objective(session, bot, visited);
    world.update(DT);
    for (const e of world.game.enemies) {
      if (e.boss && e.awake) fights[e.kind] = (fights[e.kind] ?? 0) + DT;
    }
    if (++frames > 60 * 60 * 15) {
      const p = world.game.player;
      throw new Error(`bot: stuck on ${name} at ${Math.floor(p.x / TILE)},${Math.floor(p.y / TILE)}; alive ${
        world.game.enemies.filter((e) => !e.dead).map((e) => `${e.kind}@${Math.floor(e.x / TILE)},${Math.floor(e.y / TILE)}:${e.state}:${e.hp}`).join(' ')}; doors ${world.doors.map((d) => d.open)}`);
    }
  }
  return { time: session.state.stats.time, falls: session.state.stats.falls, fights, visited };
};

// A boss alone with the player, on its real ground.
const duel = async (map, spawn, kind, ear, n) => {
  seed(n);
  const session = await newSession();
  if (map !== 'overworld') await session.enter(map, spawn);
  const world = session.state.world;
  const boss = world.game.enemies.find((e) => e.kind === kind);
  world.game.enemies = [boss];
  const p = world.game.player;
  Object.assign(p, { x: boss.x + 2 * TILE, y: boss.y + TILE, hp: 1000, maxHp: 1000 });
  const bot = createBot({ ear });
  let time = 0;
  while (!boss.dead) {
    world.game.stick.x = 0;
    world.game.stick.y = 0;
    bot.fight(world, boss);
    world.update(DT);
    time += DT;
    assert.ok(time < 300, `${kind} never fell (ear: ${ear}, boss hp ${boss.hp})`);
  }
  return { time, lost: 1000 - p.hp };
};

test('a player with a perfect ear can finish the game', async () => {
  const run = await playThrough(1);
  console.log(`perfect ear: ${run.time.toFixed(0)} s, ${run.falls} falls, boss fights ${
    Object.entries(run.fights).map(([k, s]) => `${k} ${s.toFixed(0)} s`).join(', ')}`);
  assert.deepEqual([...run.visited].sort(), ['choir', 'house', 'overworld']);
});

for (const [kind, map, spawn] of [['boss', 'overworld'], ['mother', 'choir', 'nave']]) {
  test(`against the ${kind}, ignoring the song costs far more than listening`, async () => {
    const total = { true: { time: 0, lost: 0 }, false: { time: 0, lost: 0 } };
    for (const ear of [true, false]) {
      for (let n = 1; n <= 5; n++) {
        const run = await duel(map, spawn, kind, ear, n);
        total[ear].time += run.time / 5;
        total[ear].lost += run.lost / 5;
      }
    }
    for (const ear of [true, false]) {
      console.log(`${kind} ${ear ? 'listening' : 'deaf'}: ${total[ear].time.toFixed(1)} s, ${total[ear].lost.toFixed(1)} hp lost`);
    }
    const rate = (r) => r.lost / r.time;
    assert.ok(rate(total.false) > 3 * rate(total.true) + 0.05, 'listening must matter');
  });
}
