import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { room, boot, run, until, at, aboutTo, S } from './support/arena.js';

const ANSWERS = { dash: 'p5', ring: 'm3', sweep: 'tritone', bolt: 'p4', mend: 'p8' };
const TABLE = {
  S: { kind: 'scout', hp: 2, moves: ['dash'] },
  E: { kind: 'grunt', hp: 3, moves: ['dash', 'ring'] },
  A: { kind: 'archer', hp: 2, moves: ['bolt'] },
  M: { kind: 'monk', hp: 2, moves: ['mend'] },
  B: { kind: 'boss', hp: 10, moves: ['dash', 'ring', 'sweep'] },
  Q: { kind: 'mother', hp: 16, moves: ['dash', 'ring', 'sweep', 'bolt'] },
};

const duel = (foe, gap = 100) => {
  const b = boot(room([[2, 6, 'P'], [12, 6, foe]]));
  const e = b.game.enemies[0];
  at(b.p, e.x - gap * S, e.y);
  return { ...b, e };
};

// Sings `count` fresh songs at the given health and returns them as move lists.
const songs = (foe, hp, count = 200) => {
  const { world, p, e, game } = duel(foe);
  const out = [];
  for (let i = 0; i < count; i++) {
    Object.assign(e, { state: 'stalk', t: 0, hp, awake: true, queue: [] });
    at(e, e.homeX, e.homeY);
    at(p, e.x - 100 * S, e.y);
    game.bolts.length = 0;
    world.update(0.001);
    assert.equal(e.state, 'sing');
    out.push({ moves: e.queue.map((a) => a.move), intervals: [...e.song], duration: e.t });
  }
  return out;
};

for (const [ch, { kind, hp, moves }] of Object.entries(TABLE)) {
  test(`${kind}: ${hp} hp, and each leap always means the same move`, () => {
    const { e } = duel(ch);
    assert.equal(e.kind, kind);
    assert.equal(e.hp, hp);
    const sung = songs(ch, hp);
    assert.deepEqual([...new Set(sung.flatMap((s) => s.moves))].sort(), [...moves].sort());
    for (const s of sung) assert.deepEqual(s.intervals, s.moves.map((m) => ANSWERS[m]));
  });
}

test('singing lasts one second per leap plus a reaction of at least 0.45 s', () => {
  for (const [ch, { hp }] of Object.entries(TABLE)) {
    for (const health of [hp, 1]) {
      for (const s of songs(ch, health, 20)) {
        const reaction = s.duration - s.intervals.length;
        assert.ok(reaction >= 0.45 - 0.01 && reaction <= 1.5, `${ch} reaction ${reaction}`);
      }
    }
  }
});

test('the Warden sings two leaps from half health', () => {
  assert.ok(songs('B', 6, 20).every((s) => s.moves.length === 1));
  assert.ok(songs('B', 5, 20).every((s) => s.moves.length === 2));
});

test('the mother sings pairs at two thirds and triples at one third, answering faster', () => {
  assert.ok(songs('Q', 11, 20).every((s) => s.moves.length === 1));
  const pairs = songs('Q', 10, 20);
  const triples = songs('Q', 5, 20);
  assert.ok(pairs.every((s) => s.moves.length === 2));
  assert.ok(triples.every((s) => s.moves.length === 3));
  assert.ok(triples[0].duration - 3 < pairs[0].duration - 2);
});

test('a queued song never puts sweep after ring, nor ring after dash', () => {
  for (const { moves } of [...songs('B', 3, 600), ...songs('Q', 3, 600)]) {
    for (let i = 1; i < moves.length; i++) {
      assert.ok(!(moves[i - 1] === 'ring' && moves[i] === 'sweep'), moves.join());
      assert.ok(!(moves[i - 1] === 'dash' && moves[i] === 'ring'), moves.join());
    }
  }
});

test('queued strikes: the next starts 1.2 s after the previous resolves, behind a replay of its leap', () => {
  const { world, e, p } = duel('Q');
  Object.assign(e, { hp: 3, state: 'stalk', t: 0, awake: true });
  world.update(0.001);
  const [, second] = e.queue;
  const striking = () => ['dash', 'ring', 'sweep', 'bolt'].includes(e.state);
  const park = () => { p.inv = 1; };
  park();
  until(world, striking);
  until(world, () => { park(); return !striking(); });
  assert.equal(e.state, 'sing');
  assert.deepEqual(e.song, [second.interval]);
  assert.ok(e.songT < 0.02);
  const gap = until(world, () => { park(); return striking(); });
  assert.ok(gap >= 1.2 - 0.01, `gap ${gap}`);
});

test('nothing notices or attacks from farther than 170 * S', () => {
  for (const ch of Object.keys(TABLE)) {
    const { world, e } = duel(ch, 190);
    run(world, 0.05);
    assert.notEqual(e.state, 'sing', ch);
  }
});

test('a bolt flies no farther than 170 * S', () => {
  const { world, game, e, p } = duel('A', 100);
  aboutTo(e, 'bolt');
  world.update(0.005);
  const [bolt] = game.bolts;
  const from = { x: bolt.x, y: bolt.y };
  at(p, e.x, e.y + 200 * S);
  let far = 0;
  until(world, () => {
    far = Math.max(far, Math.hypot(bolt.x - from.x, bolt.y - from.y));
    return !game.bolts.includes(bolt);
  });
  assert.ok(far <= 170 * S + 1, `flew ${far / S}`);
});

test('arriving or waking gives 2 s of grace', () => {
  const b = boot(room([[2, 6, 'P'], [6, 6, 'E']]), { grace: true });
  const e = b.game.enemies[0];
  run(b.world, 1.9);
  assert.equal(e.state, 'patrol');
  run(b.world, 0.3);
  assert.notEqual(e.state, 'patrol');
});

test('a creature sings at once on first notice, one voice at a time', () => {
  const { world, game, p } = boot(room([[2, 6, 'P'], [10, 4, 'E'], [10, 8, 'S'], [12, 6, 'A']]));
  at(p, 7 * 64, 6 * 64 + 32);
  world.update(0.001);
  assert.equal(game.enemies.filter((e) => e.state === 'sing').length, 1);
  for (let i = 0; i < 3000; i++) {
    p.inv = 1;
    world.update(0.005);
    assert.ok(game.enemies.filter((e) => e.state === 'sing').length <= 1);
  }
});

test('a creature behind a wall is silent', () => {
  const marks = [[2, 6, 'P'], [6, 6, 'E']];
  for (let r = 1; r < 12; r++) marks.push([4, r, '#']);
  const { world, game } = boot(room(marks));
  run(world, 1);
  assert.equal(game.enemies[0].state, 'patrol');
});

test('game logic never schedules with setTimeout', () => {
  const dir = new URL('../src/', import.meta.url);
  for (const file of readdirSync(dir, { recursive: true })) {
    // The shell and the music scheduler run on wall-clock time by design.
    if (!String(file).endsWith('.js') || /^(main|audio.*)\.js$/.test(String(file))) continue;
    assert.doesNotMatch(readFileSync(new URL(String(file), dir), 'utf8'), /setTimeout|setInterval/, String(file));
  }
});
