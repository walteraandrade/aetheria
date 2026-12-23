// Renderer bench: real maps, a mock world built to docs/steam-demo-design.md.
//   /bench/render.html?scene=clearing[&live]
// Sets window.__bench = { ms } once the frame is up, with the cost per frame.
import { draw } from '../src/render.js';
import { fx } from '../src/fx.js';
import { fromAseprite } from '../src/maps/fromAseprite.js';
import { buildDeco } from '../src/deco.js';
import { ZONES } from '../src/zones.js';
import { TILE, SCALE as S } from '../src/levels.js';

const at = (c, r) => ({ x: c * TILE + TILE / 2, y: r * TILE + TILE / 2 });
const foe = (kind, c, r, extra = {}) => {
  const size = { scout: 20, grunt: 22, boss: 30, archer: 20, monk: 20, mother: 40 }[kind] * S;
  return {
    ...at(c, r), w: size, h: size, kind, boss: kind === 'boss' || kind === 'mother', hp: 2, hpMax: 3, dead: false,
    state: 'patrol', t: 0, dx: 0, dy: 0, ring: 0, flash: 0, song: [], songT: 0, ...extra,
  };
};
const zonesOf = (map) => ZONES[map].map((z) => z.id);
const allBut = (map, ...misted) => new Set(zonesOf(map).filter((id) => !misted.includes(id)));

// hero: [col, row, fx, fy]
const SCENES = {
  clearing: {
    map: 'overworld', hero: [9, 6, 1, 0], lifted: ['clearing'],
  },
  bridge: {
    map: 'overworld', hero: [20, 7, 1, 0], lifted: ['clearing'],
    enemies: () => [foe('scout', 24, 6, { state: 'sing', song: ['p5'], songT: 0.4 })],
  },
  crossroads: {
    map: 'overworld', hero: [36, 8, 1, 0], lifted: ['clearing', 'bridge', 'crossroads'],
    setup: (w) => { w.doors.forEach((d) => { d.song = ['p8', 'p5']; d.step = 1; }); w.bells.forEach((b) => { b.cooldown = 0.5; }); w.shrines.forEach((s) => { s.lit = true; }); },
    enemies: () => [foe('grunt', 40, 6, { state: 'ring', ring: 80 * S }), foe('grunt', 33, 10, { state: 'recover' })],
  },
  arena: {
    map: 'overworld', hero: [10, 21, 1, 0], lifted: ['clearing', 'bridge', 'crossroads', 'ruins', 'gate', 'arena'],
    setup: (w) => { w.shrines.forEach((s) => { s.lit = true; }); },
    enemies: () => [foe('boss', 15, 21, { state: 'sweep', ring: 120 * S, hp: 7, hpMax: 10 })],
    bolts: [{ ...at(8, 19), vx: 200 * S, vy: 40 * S, r: 8 * S, returned: false }, { ...at(13, 23), vx: -30 * S, vy: -200 * S, r: 8 * S, returned: true }],
  },
  ruins: {
    map: 'overworld', hero: [49, 20, 0, 1], lifted: ['clearing', 'bridge', 'crossroads'],
    enemies: () => [foe('grunt', 53, 19, { state: 'sing', song: ['m3'], songT: 0.2 }), foe('archer', 46, 22), foe('monk', 52, 23, { state: 'mend' })],
  },
  nave: {
    map: 'choir', hero: [10, 44, 1, 0], lifted: ['nave'],
    enemies: () => [foe('archer', 15, 42, { state: 'bolt' })],
    bolts: [{ ...at(12, 43), vx: -160 * S, vy: 40 * S, r: 8 * S, returned: false }],
  },
  sanctum: {
    map: 'choir', hero: [20, 9, 0, -1], lifted: zonesOf('choir'),
    enemies: () => [foe('mother', 20, 6, { state: 'sing', song: ['p5', 'tritone'], songT: 1.2, hp: 12, hpMax: 16 })],
  },
  well: {
    map: 'choir', hero: [28, 26, 1, 0], lifted: ['nave', 'cloister', 'well'],
    enemies: () => [foe('monk', 31, 24, { state: 'sing', song: ['p8'], songT: 0.1 }), foe('scout', 25, 25, { state: 'dash', dx: -1, dy: 0 })],
  },
  action: {
    map: 'overworld', hero: [48, 20, 1, 0], lifted: zonesOf('overworld'),
    setup: (w) => { w.doors.forEach((d) => { d.open = false; }); },
    enemies: () => [foe('grunt', 50, 20, { hp: 1 }), foe('scout', 45, 22), foe('archer', 52, 22, { state: 'recover' })],
    after: (w) => {
      const [a, b] = w.game.enemies;
      const p = w.game.player;
      a.flash = 0.2; b.dead = true;
      p.dodge = 0.1; p.swordCd = 0.22; p.sword = 0.1; w.game.flash = 0.25;
      fx.emit('swing', { x: p.x, y: p.y, fx: 1, fy: 0 });
      fx.emit('dodge', { x: p.x, y: p.y, fx: 1, fy: 0 });
      fx.emit('hit', { x: a.x, y: a.y });
      fx.emit('kill', { x: b.x, y: b.y });
    },
  },
  house: { map: 'house', hero: [7, 6, 0, -1], lifted: ['house'] },
  lift: {
    map: 'overworld', hero: [22, 7, 1, 0], lifted: ['clearing'], liftNext: 'bridge', liftFor: 0.85,
  },
  sealed: { map: 'overworld', hero: [6, 20, -1, 0], lifted: ['arena'], setup: (w) => { w.portals.forEach((p) => { p.sealed = true; }); } },
};

const params = new URLSearchParams(location.search);
const spec = SCENES[params.get('scene') ?? 'clearing'];
const cv = document.getElementById('cv');
cv.width = Math.round(innerWidth * devicePixelRatio);
cv.height = Math.round(innerHeight * devicePixelRatio);
const ctx = cv.getContext('2d');

const doc = await (await fetch(`/maps/${spec.map}.json`)).json();
const { level, parsed } = fromAseprite({ ...doc, entities: [...doc.entities, { kind: 'player', x: 0, y: 0 }] }, {});
const [hc, hr, hfx, hfy] = spec.hero;
const lifted = new Set(spec.lifted);
const world = {
  level, ...parsed,
  deco: buildDeco(level, parsed),
  game: {
    player: { ...at(hc, hr), w: 18 * S, h: 18 * S, hp: 3, maxHp: 3, inv: 0, fx: hfx, fy: hfy, moving: false, sword: 0, swordCd: 0, dodge: 0, dodgeCd: 0 },
    enemies: spec.enemies?.() ?? [],
    bolts: spec.bolts ?? [],
    ripples: [], flash: 0, activeDoor: null, lifted,
  },
};
world.doors.forEach((d) => { d.song = [d.pool[0]]; });
spec.setup?.(world);

const frame = () => draw(ctx, world, { dt: 1 / 60, seeLeap: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Art loads lazily: keep drawing until the network has been quiet for a while.
for (let i = 0; i < 30; i++) { frame(); await wait(60); }
for (let i = 0; i < 30; i++) frame();
fx.reset();

// Frame cost: draw, then force the GPU to finish so queued work is counted.
const probe = () => ctx.getImageData(0, 0, 1, 1);
probe();
window.__world = world;
window.__frame = frame;
// ?pan walks the camera over the whole map, one step per display frame, with
// no readbacks (those push Chromium's canvas into software).
if (params.has('pan')) {
  const p = world.game.player;
  const cost = [];
  const gap = [];
  let before = await new Promise(requestAnimationFrame);
  for (let i = 0; i < 600; i++) {
    p.x = 600 + i * 5.3;
    p.y = 400 + Math.abs((i % 400) - 200) * 6;
    const a = performance.now();
    frame();
    cost.push(performance.now() - a);
    const now = await new Promise(requestAnimationFrame);
    gap.push(now - before);
    before = now;
  }
  const stats = (v) => { v.sort((x, y) => x - y); return { median: v[300], p95: v[570], p99: v[594], max: v[599] }; };
  window.__bench = { draw: stats(cost), frame: stats(gap) };
  await new Promise(() => {});
}
const N = 90;
const start = performance.now();
for (let i = 0; i < N; i++) { frame(); if (i % 10 === 9) probe(); }
const flushed = (performance.now() - start) / N;

const gaps = [];
let last = await new Promise(requestAnimationFrame);
for (let i = 0; i < 90; i++) {
  frame();
  const now = await new Promise(requestAnimationFrame);
  gaps.push(now - last);
  last = now;
}
gaps.sort((a, b) => a - b);
// Transient moments are staged last, so the screenshot catches them mid-way.
if (spec.liftNext) {
  lifted.add(spec.liftNext);
  for (let i = 0; i <= spec.liftFor * 60; i++) frame();
}
if (spec.after) {
  fx.reset();
  spec.after(world);
  for (let i = 0; i < 5; i++) frame();
}
window.__bench = { ms: flushed, median: gaps[45], p95: gaps[85] };

if (params.has('live')) {
  const loop = () => { frame(); requestAnimationFrame(loop); };
  loop();
}
