import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/maps/session.js';
import { stubFetch } from './support/maps.js';
import { at, run, S } from './support/arena.js';

stubFetch();

const settle = () => new Promise((done) => setTimeout(done, 20));

const start = async () => {
  const log = { saves: [], ended: [], events: [], hints: [] };
  const session = createSession({
    urlFor: (name) => `/maps/${name}.json`,
    setHint: (h) => log.hints.push(h),
    onEnd: (won) => log.ended.push(won),
    onSave: (json) => log.saves.push(json),
    emit: (type) => log.events.push(type),
  });
  await session.restart('overworld', undefined, { keepProgress: false });
  return { session, log };
};

const touch = (world, o) => {
  at(world.game.player, o.x, o.y);
  run(world, 0.05, 0.01);
};
const kill = (world, e) => {
  const p = world.game.player;
  Object.assign(e, { hp: 1, state: 'recover', t: 5, awake: true });
  at(p, e.x - 34 * S, e.y);
  p.fx = 1;
  p.fy = 0;
  p.swordCd = 0;
  world.swing();
};

test('the checkpoint starts at the overworld player marker and moves to shrines', async () => {
  const { session, log } = await start();
  const { world } = session.state;
  const spawn = { x: world.game.player.x, y: world.game.player.y };
  assert.deepEqual(session.serialize().checkpoint, { map: 'overworld', ...spawn });
  const [shrine] = world.shrines;
  touch(world, shrine);
  assert.deepEqual(session.serialize().checkpoint, { map: 'overworld', x: shrine.x, y: shrine.y });
  assert.equal(log.saves.length, 1);
  assert.ok(log.events.includes('shrine'));
});

test('a fall wakes the player at the last shrine, healed, with doors open and the slain still slain', async () => {
  const { session, log } = await start();
  const { world } = session.state;
  const shrine = world.shrines[0];
  touch(world, shrine);
  world.doors[0].open = true;
  const scout = world.game.enemies.find((e) => e.kind === 'scout');
  kill(world, scout);
  const boss = world.game.enemies.find((e) => e.kind === 'boss');
  boss.hp = 3;
  world.game.player.hp = 0;
  await session.respawn();
  const next = session.state.world;
  assert.notEqual(next, world);
  assert.equal(next.game.player.x, shrine.x);
  assert.equal(next.game.player.y, shrine.y);
  assert.equal(next.game.player.hp, 5);
  assert.equal(next.doors[0].open, true);
  assert.ok(!next.game.enemies.some((e) => e.kind === 'scout' && !e.dead));
  assert.equal(next.game.enemies.find((e) => e.kind === 'boss').hp, 10);
});

test('a fall before any shrine works, and falls are counted', async () => {
  const { session, log } = await start();
  const { world } = session.state;
  const spawn = world.game.player.x;
  world.game.keys.d = true;
  run(world, 0.5, 0.01);
  world.game.player.hp = 1;
  const e = world.game.enemies[0];
  world.game.grace = 0;
  at(world.game.player, e.x - 40 * S, e.y);
  Object.assign(e, { awake: true, attack: { move: 'ring', interval: 'm3' }, queue: [], state: 'sing', t: 0.001 });
  run(world, 1, 0.01);
  assert.deepEqual(log.ended, [false]);
  assert.equal(session.state.stats.falls, 1);
  await session.respawn();
  assert.equal(session.state.world.game.player.x, spawn);
  assert.ok(session.state.stats.time >= 0.5);
});

test('serialize and resume round-trip through plain JSON', async () => {
  const first = await start();
  let { world } = first.session.state;
  const vessel = world.vessels[0];
  touch(world, vessel);
  world.doors[0].open = true;
  run(world, 0.05, 0.01);
  kill(world, world.game.enemies.find((e) => e.kind === 'scout'));
  touch(world, world.shrines[1]);
  const save = first.session.serialize();
  assert.equal(typeof save.version, 'number');
  assert.deepEqual(JSON.parse(JSON.stringify(save)), save);

  const second = await start();
  assert.equal(await second.session.resume(JSON.parse(JSON.stringify(save))), true);
  assert.deepEqual(second.session.serialize(), save);
  world = second.session.state.world;
  assert.equal(world.game.player.maxHp, 6);
  assert.equal(world.game.player.hp, 6);
  assert.equal(world.doors[0].open, true);
  assert.equal(world.vessels[0].taken, true);
  assert.equal(world.shrines[1].lit, true);
  assert.ok(world.game.lifted.has('bridge'));
});

test('resume of malformed or old data returns false without throwing', async () => {
  const { session } = await start();
  const good = session.serialize();
  for (const bad of [
    null, undefined, 3, 'nonsense', [], {},
    { ...good, version: 0 },
    { ...good, checkpoint: null },
    { ...good, checkpoint: { map: 'nowhere', x: 1, y: 1 } },
    { ...good, maps: null },
    { ...good, maps: { overworld: 5 } },
    { ...good, stats: undefined },
    { ...good, lifted: 'x' },
    { ...good, completed: true },
  ]) {
    assert.equal(await session.resume(bad), false, JSON.stringify(bad));
  }
  assert.ok(session.state.world.game.running);
});

test('portals land on their partners and the choir leads back to where it was entered', async () => {
  const { session, log } = await start();
  const through = async (to) => {
    const { world } = session.state;
    const portal = world.portals.find((o) => o.to === to);
    world.game.portalLock = false;
    at(world.game.player, portal.x + 32, portal.y + 32);
    world.update(0.01);
    await settle();
    return session.state.world;
  };
  const overworld = session.state.world;
  const sealed = overworld.portals.find((o) => o.to === 'choir');
  assert.equal((await through('choir')), overworld);
  kill(overworld, overworld.game.enemies.find((e) => e.kind === 'boss'));
  assert.equal(sealed.open, true);
  const choir = await through('choir');
  assert.equal(session.state.name, 'choir');
  assert.equal(log.saves.at(-1).checkpoint.map, 'overworld');
  const back = await through('overworld');
  assert.equal(back.game.player.x, sealed.x + 32);
  assert.equal(back.game.player.y, sealed.y + 32);
  assert.equal(back.portals.find((o) => o.to === 'choir').open, true);
  assert.notEqual(back, choir);
});

test('the final win saves a completed run that cannot be resumed', async () => {
  const { session, log } = await start();
  await session.enter('choir', 'nave');
  const { world } = session.state;
  kill(world, world.game.enemies.find((e) => e.kind === 'mother'));
  assert.deepEqual(log.ended, [true]);
  const save = log.saves.at(-1);
  assert.equal(save.completed, true);
  assert.equal(await session.resume(save), false);
});

test('a new game forgets everything', async () => {
  const { session } = await start();
  touch(session.state.world, session.state.world.vessels[0]);
  session.state.world.doors[0].open = true;
  await session.restart('overworld', undefined, { keepProgress: false });
  assert.equal(session.state.world.game.player.maxHp, 5);
  assert.equal(session.state.world.doors[0].open, false);
  assert.equal(session.state.stats.falls, 0);
});
