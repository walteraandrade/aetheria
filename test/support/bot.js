import { TILE, SCALE as S } from '../../src/levels.js';

// A scripted player. With `ear` it reads what creatures sing and answers each
// leap with its move; without, it walks up and swings.

export const DT = 1 / 60;

// All the ear knows: which move each leap announces.
const MOVE_FOR = { p5: 'dash', m3: 'ring', tritone: 'sweep', p4: 'bolt', p8: 'mend' };

const key = (c, r) => `${c},${r}`;
const cellOf = (o) => [Math.floor(o.x / TILE), Math.floor(o.y / TILE)];
const centre = (c, r) => ({ x: c * TILE + TILE / 2, y: r * TILE + TILE / 2 });
const middle = (o) => ({ x: o.x + TILE / 2, y: o.y + TILE / 2 });
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Breadth-first from the player: distances and first parents for every cell
// that can be walked to. Portals are obstacles unless they are the goal.
export const flood = (world, goal) => {
  const { level, game, grid } = world;
  const { w, h } = game.player;
  const closed = new Set(world.doors.filter((d) => !d.open).map((d) => key(...cellOf(middle(d)))));
  const gates = new Set(world.portals.map((o) => key(...cellOf(middle(o)))));
  if (goal) gates.delete(key(...cellOf(goal)));
  const start = cellOf(game.player);
  const parents = new Map([[key(...start), null]]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const [c, r] = queue[i];
    for (const [dc, dr] of NEIGHBOURS) {
      const k = key(c + dc, r + dr);
      if (parents.has(k) || closed.has(k) || gates.has(k)) continue;
      if ((level.map[r + dr]?.[c + dc] ?? '#') === '#') continue;
      // Buildings are thinner than a cell, so ask the grid about the step itself.
      const there = centre(c + dc, r + dr);
      const from = centre(c, r);
      if (grid.blocked((from.x + there.x) / 2, (from.y + there.y) / 2, w, h) || grid.blocked(there.x, there.y, w, h)) continue;
      parents.set(k, [c, r]);
      queue.push([c + dc, r + dr]);
    }
  }
  return { parents, cells: queue };
};

export const reachable = (field, o) => field.parents.has(key(...cellOf(o)));

const pathTo = (field, o) => {
  const path = [];
  for (let cell = cellOf(o); cell; cell = field.parents.get(key(...cell))) path.push(cell);
  return path.reverse();
};

const push = (game, from, to) => {
  const d = gap(from, to) || 1;
  game.stick.x = (to.x - from.x) / d;
  game.stick.y = (to.y - from.y) / d;
};

export const walk = (world, to, field = flood(world, to)) => {
  const { game } = world;
  if (!reachable(field, to)) return false;
  const path = pathTo(field, to);
  if (path.length <= 1) {
    push(game, game.player, to);
    return true;
  }
  const here = centre(...path[0]);
  const next = centre(...path[1]);
  // Line up with the cell before turning a corner.
  const off = Math.abs(next.x === here.x ? game.player.x - here.x : game.player.y - here.y);
  push(game, game.player, off > 10 * S ? here : next);
  return true;
};

const face = (p, o) => {
  const d = gap(p, o) || 1;
  p.fx = (o.x - p.x) / d;
  p.fy = (o.y - p.y) / d;
};

const strike = (world, o) => {
  const p = world.game.player;
  face(p, o);
  world.swing();
};

const inBlade = (p, e) => gap(p, e) < 30 * S + e.w / 2;

const approach = (world, e) => {
  const p = world.game.player;
  if (inBlade(p, e)) {
    world.game.stick.x = 0;
    world.game.stick.y = 0;
    strike(world, e);
  } else {
    walk(world, e);
  }
};

// Somewhere to stand at least `want` from the singer, as close by as possible.
const flee = (world, e, want) => {
  const field = flood(world);
  const cell = field.cells.find((c) => gap(centre(...c), e) > want);
  if (cell) walk(world, centre(...cell), field);
  const p = world.game.player;
  if (gap(p, e) < want - 30 * S && (world.game.stick.x || world.game.stick.y)) world.dodge();
};

const sidestep = (world, e) => {
  const { game } = world;
  const p = game.player;
  const line = e.aimed || e.state === 'dash' ? { x: e.dx, y: e.dy } : null;
  if (!line) return;
  const field = flood(world);
  const off = (o) => Math.abs((o.x - e.x) * line.y - (o.y - e.y) * line.x);
  if (off(p) > 34 * S) {
    game.stick.x = 0;
    game.stick.y = 0;
    return;
  }
  const cell = field.cells.find((c) => off(centre(...c)) > 40 * S);
  if (cell) walk(world, centre(...cell), field);
};

export const createBot = ({ ear }) => {
  const heard = new Map();

  // Which move to answer right now: the one striking, or the next one sung.
  const listen = (e) => {
    if (e.state === 'sing' && e.songT >= 0.6) heard.set(e, MOVE_FOR[e.song[0]]);
    if (e.state === 'stalk' || e.state === 'recover') heard.delete(e);
    return heard.get(e);
  };

  // Returns true when answering a creature took over the frame.
  const answer = (world, e) => {
    const { game } = world;
    const p = game.player;
    const move = listen(e);
    const note = game.bolts.find((b) => !b.returned);
    if (note && gap(p, note) < 90 * S) {
      game.stick.x = 0;
      game.stick.y = 0;
      face(p, note);
      if (gap(p, note) < 36 * S) world.swing();
      return true;
    }
    if (!move || !['sing', 'dash', 'ring', 'sweep'].includes(e.state)) return false;
    if (move === 'dash') {
      if (e.state === 'sing' && !e.aimed) return false;
      sidestep(world, e);
    } else if (move === 'ring') {
      flee(world, e, 105 * S);
    } else if (move === 'sweep') {
      if (gap(p, e) > 45 * S) walk(world, e);
      else {
        game.stick.x = 0;
        game.stick.y = 0;
      }
    } else if (move === 'mend') {
      approach(world, e);
    } else {
      face(p, e);
    }
    return true;
  };

  const fight = (world, e) => {
    if (ear) {
      const singer = world.game.enemies.find((o) => !o.dead && ['sing', 'dash', 'ring', 'sweep', 'bolt'].includes(o.state));
      if (singer && answer(world, singer)) return;
    }
    approach(world, e);
  };

  return { fight };
};
