import { test } from 'node:test';
import assert from 'node:assert/strict';
import { room, boot, run, until, at, aboutTo, S, TILE } from './support/arena.js';
import { t } from '../src/strings.js';

const duel = (foe, gap = 30, extra = []) => {
  const b = boot(room([[2, 6, 'P'], [12, 6, foe], ...extra]));
  const e = b.game.enemies[0];
  at(b.p, e.x - gap * S, e.y);
  return { ...b, e };
};
const swingAt = ({ world, p }, target) => {
  const d = Math.hypot(target.x - p.x, target.y - p.y) || 1;
  p.fx = (target.x - p.x) / d;
  p.fy = (target.y - p.y) / d;
  p.swordCd = 0;
  world.swing();
};
const said = (log, key) => log.hints.some((h) => h.includes(t(key)));

test('hp starts at 5 and a hit leaves about 1 s of invulnerability', () => {
  const { world, p, e } = duel('E', 50);
  assert.equal(p.hp, 5);
  assert.equal(p.maxHp, 5);
  aboutTo(e, 'ring');
  until(world, () => p.hp === 4);
  assert.ok(p.inv > 0.9 && p.inv <= 1);
});

test('the sword connects in an arc in front, not behind', () => {
  const b = duel('E', 34);
  b.p.fx = -1;
  b.p.fy = 0;
  b.world.swing();
  assert.equal(b.e.hp, 3);
  b.p.swordCd = 0;
  b.p.fx = Math.cos(1);
  b.p.fy = Math.sin(1);
  b.world.swing();
  assert.equal(b.e.hp, 2);
  assert.ok(b.log.events.some((ev) => ev.type === 'hit' && ev.boss === false));
  assert.ok(b.log.events.some((ev) => ev.type === 'swing'));
});

test('a hit knocks a creature back, a boss barely', () => {
  const push = (foe) => {
    const b = duel(foe);
    Object.assign(b.e, { awake: true, state: 'recover', t: 5 });
    const x = b.e.x;
    swingAt(b, b.e);
    run(b.world, 0.4);
    return b.e.x - x;
  };
  assert.ok(push('E') > 10 * S);
  assert.ok(push('B') < 4 * S);
});

test('knockback never leaves a creature inside a wall', () => {
  const b = boot(room([[20, 6, 'P'], [22, 6, 'E']]));
  const e = b.game.enemies[0];
  Object.assign(e, { awake: true, state: 'recover', t: 5 });
  at(b.p, e.x - 30 * S, e.y);
  swingAt(b, e);
  run(b.world, 0.4, 0.05);
  assert.ok(e.x + e.w / 2 <= 23 * TILE);
});

test('a boss only bleeds while winded', () => {
  const b = duel('B', 34);
  Object.assign(b.e, { awake: true, state: 'sing', t: 5, queue: [] });
  swingAt(b, b.e);
  assert.equal(b.e.hp, 10);
  Object.assign(b.e, { state: 'recover', t: 5 });
  swingAt(b, b.e);
  assert.equal(b.e.hp, 9);
});

test('killing a creature gives back 1 hp when hurt, never above the maximum', () => {
  const b = duel('S');
  b.p.hp = 3;
  b.e.hp = 1;
  swingAt(b, b.e);
  assert.equal(b.p.hp, 4);
  assert.ok(b.log.events.some((ev) => ev.type === 'kill' && ev.kind === 'scout'));
  assert.ok(said(b.log, 'hint.enemyDies'));
  const whole = duel('S');
  whole.e.hp = 1;
  swingAt(whole, whole.e);
  assert.equal(whole.p.hp, 5);
});

test('p4: a flying note hurts when it overlaps the body', () => {
  const { world, game, p, e, log } = duel('A', 100);
  aboutTo(e, 'bolt');
  world.update(0.005);
  assert.equal(game.bolts.length, 1);
  assert.equal(p.hp, 5);
  until(world, () => p.hp < 5);
  assert.equal(game.bolts.length, 0);
  assert.ok(said(log, 'hint.hurtBolt'));
  assert.ok(log.events.some((ev) => ev.type === 'strike' && ev.move === 'bolt'));
});

test('a struck note flies back and kills the archer', () => {
  const b = duel('A', 100);
  aboutTo(b.e, 'bolt');
  b.world.update(0.005);
  const [bolt] = b.game.bolts;
  until(b.world, () => Math.hypot(bolt.x - b.p.x, bolt.y - b.p.y) < 30 * S);
  swingAt(b, bolt);
  assert.equal(bolt.returned, true);
  until(b.world, () => b.e.dead);
  assert.equal(b.p.hp, 5);
  assert.ok(b.log.events.some((ev) => ev.type === 'deflect'));
});

test('a returned note hurts the mother for 2, winded or not', () => {
  const b = duel('Q', 100);
  aboutTo(b.e, 'bolt');
  b.world.update(0.005);
  const [bolt] = b.game.bolts;
  until(b.world, () => Math.hypot(bolt.x - b.p.x, bolt.y - b.p.y) < 30 * S);
  swingAt(b, bolt);
  until(b.world, () => b.game.bolts.length === 0);
  assert.equal(b.e.hp, 14);
});

test('p8: the monk heals the creatures around it', () => {
  const { world, game, e, log } = duel('M', 100, [[13, 6, 'E']]);
  const other = game.enemies[1];
  other.hp = 1;
  e.hp = 1;
  aboutTo(e, 'mend');
  until(world, () => e.state === 'recover');
  assert.equal(other.hp, 2);
  assert.equal(e.hp, 2);
  assert.ok(said(log, 'hint.mended'));
});

test('a hit while the monk sings silences it', () => {
  const b = duel('M', 30, [[13, 6, 'E']]);
  const other = b.game.enemies[1];
  other.hp = 1;
  aboutTo(b.e, 'mend');
  b.e.t = 1;
  swingAt(b, b.e);
  assert.equal(b.e.state, 'recover');
  assert.ok(said(b.log, 'hint.silenced'));
  run(b.world, 1.2);
  assert.equal(other.hp, 1);
});

test('an archer keeps its distance and a monk backs away', () => {
  for (const foe of ['A', 'M']) {
    const { world, p, e } = duel(foe, 50);
    Object.assign(e, { awake: true, state: 'stalk', t: 5 });
    const before = e.x - p.x;
    run(world, 0.5);
    assert.ok(e.x - p.x > before + 8 * S, foe);
  }
});

test('a swing takes the note first, then creatures, and a bell only if nothing else', () => {
  const b = boot(room([[2, 6, 'P'], [6, 6, '1'], [7, 6, 'S']]));
  const e = b.game.enemies[0];
  const bell = b.world.bells[0];
  at(b.p, bell.x, bell.y - 20 * S);
  at(e, b.p.x + 30 * S, b.p.y);
  swingAt(b, e);
  assert.equal(e.hp, 1);
  assert.equal(bell.cooldown, 0);
  at(e, b.p.x + 30 * S, b.p.y);
  e.hp = 1;
  b.game.bolts.push({ x: b.p.x + 20 * S, y: b.p.y, vx: 0, vy: 0, r: 6 * S, returned: false, travelled: 0, owner: e });
  b.p.swordCd = 0;
  b.world.swing();
  assert.equal(b.game.bolts[0].returned, true);
  assert.equal(e.dead, true);
  assert.equal(bell.cooldown, 0);
  b.game.bolts.length = 0;
  swingAt(b, e);
  assert.ok(bell.cooldown > 0);
});

test('the roll is a short burst with a cooldown', () => {
  const { world, p, log } = boot(room([[5, 6, 'P']]));
  const x = p.x;
  world.dodge();
  assert.ok(Math.abs(p.dodge - 0.2) < 1e-9);
  assert.ok(Math.abs(p.dodgeCd - 0.55) < 1e-9);
  run(world, 0.2);
  assert.ok(p.x - x > 60 * S && p.x - x < 100 * S, `rolled ${(p.x - x) / S}`);
  world.dodge();
  assert.equal(p.dodge, 0);
  run(world, 0.4);
  world.dodge();
  assert.ok(p.dodge > 0);
  assert.equal(log.events.filter((ev) => ev.type === 'dodge').length, 2);
});

test('the roll cannot cross walls', () => {
  const { world, p } = boot(room([[5, 6, 'P'], [6, 6, '#']]));
  world.dodge();
  run(world, 0.2, 0.05);
  assert.ok(p.x + p.w / 2 <= 6 * TILE);
});

test('the analog stick moves the player', () => {
  const { world, game, p } = boot(room([[5, 6, 'P']]));
  const { x, y } = p;
  game.stick.x = 0.5;
  run(world, 0.5);
  assert.ok(p.x - x > 25 * S && p.x - x < 45 * S);
  assert.equal(p.y, y);
});

test('movement and combat do not depend on the frame rate', () => {
  const walk = (dt) => {
    const { world, game, p } = boot(room([[2, 6, 'P']]));
    game.keys.d = true;
    run(world, 1, dt);
    return p.x;
  };
  assert.ok(Math.abs(walk(0.05) - walk(0.004)) < 2 * S);
  const blast = (dt) => {
    const { world, p, e } = duel('E', 50);
    aboutTo(e, 'ring');
    run(world, 1, dt);
    return p.hp;
  };
  assert.equal(blast(0.05), 4);
  assert.equal(blast(0.004), 4);
});

test('a corner nudges the player into a one-tile doorway', () => {
  const marks = [[3, 6, 'P']];
  for (let r = 1; r < 12; r++) if (r !== 6) marks.push([6, r, '#']);
  for (const off of [-12, 12]) {
    const { world, game, p } = boot(room(marks));
    p.y += off * S;
    game.keys.d = true;
    run(world, 1.2);
    assert.ok(p.x > 7 * TILE, `stuck at offset ${off}`);
  }
});

test('one opening is worth at most two hits on a boss', () => {
  const b = duel('B', 34);
  Object.assign(b.e, { awake: true, state: 'recover', t: 5 });
  for (let i = 0; i < 4; i++) {
    at(b.p, b.e.x - 34 * S, b.e.y);
    swingAt(b, b.e);
  }
  assert.equal(b.e.hp, 8);
});
