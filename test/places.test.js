import { test } from 'node:test';
import assert from 'node:assert/strict';
import { room, boot, run, at, S, TILE } from './support/arena.js';
import { t } from '../src/strings.js';

const said = (log, key) => log.hints.some((h) => h.includes(t(key)));
const count = (log, type) => log.events.filter((e) => e.type === type).length;
const sangAt = (game, o) => game.ripples.some((r) => r.x === o.x + TILE / 2 && r.y === o.y + TILE / 2);

const strikeBell = ({ world, p }, bell) => {
  at(p, bell.x, bell.y + 20 * S);
  p.swordCd = 0;
  world.swing();
};

test('a door sings by itself when the player first comes near, and again on listen', () => {
  const b = boot(room([[2, 6, 'P'], [12, 6, 'D']]));
  const [door] = b.world.doors;
  run(b.world, 0.1);
  assert.equal(b.game.activeDoor, null);
  at(b.p, door.x - 60 * S, door.y + TILE / 2);
  run(b.world, 0.05);
  assert.equal(b.game.activeDoor, door);
  assert.ok(sangAt(b.game, door));
  assert.ok(said(b.log, 'hint.doorSang'));
  run(b.world, 3);
  assert.ok(!sangAt(b.game, door));
  at(b.p, door.x - 20 * S, door.y + TILE / 2);
  b.world.interact();
  assert.ok(sangAt(b.game, door));
});

test('the matching bell opens the door from any distance', () => {
  const b = boot(room([[2, 6, 'P'], [20, 2, '1'], [5, 6, 'D']]));
  const [door] = b.world.doors;
  run(b.world, 0.05);
  strikeBell(b, b.world.bells[0]);
  assert.equal(door.open, true);
  assert.ok(said(b.log, 'hint.doorOpened'));
  assert.equal(count(b.log, 'door'), 1);
});

test('a chain door takes its leaps in order', () => {
  const level = room([[2, 6, 'P'], [20, 2, '1'], [20, 9, '2'], [5, 6, 'D']], { doors: { D: { pool: ['p5', 'm3'], chain: 2 } } });
  const b = boot(level);
  const [door] = b.world.doors;
  door.song = ['m3', 'p5'];
  run(b.world, 0.05);
  const [p5, m3] = b.world.bells;
  strikeBell(b, m3);
  assert.equal(door.step, 1);
  assert.equal(door.open, false);
  assert.ok(said(b.log, 'hint.doorStep'));
  strikeBell(b, p5);
  assert.equal(door.open, true);
});

test('the wrong bell bites for 1, never kills, and the door sings again', () => {
  const b = boot(room([[2, 6, 'P'], [20, 9, '2'], [5, 6, 'D']]));
  const [door] = b.world.doors;
  run(b.world, 0.05);
  run(b.world, 2);
  strikeBell(b, b.world.bells[0]);
  assert.equal(b.p.hp, 4);
  assert.ok(said(b.log, 'hint.wrongBell'));
  assert.ok(!sangAt(b.game, door));
  run(b.world, 0.7);
  assert.ok(sangAt(b.game, door));
  b.p.hp = 1;
  b.world.bells[0].cooldown = 0;
  strikeBell(b, b.world.bells[0]);
  assert.equal(b.p.hp, 1);
  assert.deepEqual(b.log.ended, []);
});

test('a shrine heals, lights and announces itself once per visit', () => {
  const b = boot(room([[2, 6, 'P'], [8, 6, 'H']]));
  const [shrine] = b.world.shrines;
  b.p.hp = 2;
  at(b.p, shrine.x, shrine.y);
  run(b.world, 0.5);
  assert.equal(b.p.hp, 5);
  assert.equal(shrine.lit, true);
  assert.equal(count(b.log, 'shrine'), 1);
  assert.ok(said(b.log, 'hint.shrine'));
});

test('a vessel adds one heart and heals fully, once', () => {
  const b = boot(room([[2, 6, 'P'], [8, 6, 'V']]));
  const [vessel] = b.world.vessels;
  b.p.hp = 2;
  at(b.p, vessel.x, vessel.y);
  run(b.world, 0.5);
  assert.equal(b.p.maxHp, 6);
  assert.equal(b.p.hp, 6);
  assert.equal(vessel.taken, true);
  assert.equal(count(b.log, 'vessel'), 1);
});

test('a stone speaks when the player stands by it', () => {
  const b = boot(room([[2, 6, 'P'], [8, 6, 'a']], { stones: { a: 'bridge' } }));
  const [stone] = b.world.stones;
  at(b.p, stone.x - 20 * S, stone.y);
  run(b.world, 0.2);
  assert.equal(stone.near, true);
  assert.ok(said(b.log, 'stone.bridge'));
  assert.equal(count(b.log, 'stone'), 1);
});

const sealedRoom = () => room(
  [[2, 6, 'P'], [8, 6, 'U'], [12, 6, 'B']],
  { portals: { U: { to: 'choir', spawn: 'nave', sealed: true } } },
);

test('a sealed portal stays shut and says so; killing the boss breaks the seal', () => {
  const through = [];
  const b = boot(sealedRoom(), { onPortal: (o) => through.push(o), grace: true });
  const [portal] = b.world.portals;
  assert.equal(portal.open, false);
  at(b.p, portal.x + TILE / 2, portal.y + TILE / 2);
  run(b.world, 0.3);
  assert.equal(through.length, 0);
  assert.equal(b.log.hints.filter((h) => h.includes(t('hint.sealed'))).length, 1);

  const boss = b.game.enemies[0];
  Object.assign(boss, { hp: 1, state: 'recover', t: 5, awake: true });
  at(b.p, boss.x - 34 * S, boss.y);
  b.p.fx = 1;
  b.p.fy = 0;
  b.world.swing();
  assert.equal(portal.open, true);
  assert.equal(count(b.log, 'unseal'), 1);
  assert.ok(said(b.log, 'hint.unsealed'));
  assert.deepEqual(b.log.ended, []);
  run(b.world, 0.05);
  at(b.p, portal.x + TILE / 2, portal.y + TILE / 2);
  run(b.world, 0.1);
  assert.equal(through.length, 1);
});

test('a boss on a map with no sealed portal ends the run as a win', () => {
  const b = boot(room([[2, 6, 'P'], [12, 6, 'Q']]));
  const boss = b.game.enemies[0];
  Object.assign(boss, { hp: 1, state: 'recover', t: 5, awake: true });
  at(b.p, boss.x - 34 * S, boss.y);
  b.world.swing();
  assert.deepEqual(b.log.ended, [true]);
});

// Real zone rectangles: on the overworld, columns 0-15 are the clearing.
test('a zone lifts when its doors are open and its creatures silent, and stays lifted', () => {
  const level = room([[2, 6, 'P'], [10, 6, 'D'], [20, 6, 'S']], { id: 'overworld' }, 28, 13);
  const b = boot(level);
  const [door] = b.world.doors;
  run(b.world, 0.05);
  assert.equal(b.game.zone.id, 'clearing');
  assert.ok(!b.game.lifted.has('clearing'));
  assert.ok(!b.game.lifted.has('bridge'));
  door.open = true;
  run(b.world, 0.05);
  assert.ok(b.game.lifted.has('clearing'));
  assert.equal(count(b.log, 'lift'), 1);
  assert.ok(said(b.log, 'hint.lifted'));
  door.open = false;
  b.game.enemies[0].dead = true;
  run(b.world, 0.05);
  assert.ok(b.game.lifted.has('clearing') && b.game.lifted.has('bridge'));
  assert.equal(count(b.log, 'lift'), 2);
});

test('a creature never leaves its zone far behind', () => {
  const level = room([[2, 6, 'P'], [13, 6, 'E']], { id: 'overworld' }, 28, 13);
  const b = boot(level);
  const e = b.game.enemies[0];
  Object.assign(e, { awake: true });
  for (let x = e.x; x < 25 * TILE; x += 1) {
    at(b.p, x, e.y);
    b.p.inv = 1;
    b.world.update(0.01);
  }
  assert.ok(e.x < 19 * TILE, `wandered to column ${e.x / TILE}`);
});

test('game.time counts seconds played', () => {
  const b = boot(room([[2, 6, 'P']]));
  run(b.world, 1.5, 0.05);
  assert.ok(Math.abs(b.game.time - 1.5) < 1e-6);
});
