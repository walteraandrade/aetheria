import { createGame } from '../../src/world.js';
import { TILE, SCALE as S } from '../../src/levels.js';

export { S, TILE };

// An open room. `marks` places characters as [col, row, char].
export const room = (marks, extra = {}, cols = 24, rows = 13) => {
  const map = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => (r === 0 || c === 0 || r === rows - 1 || c === cols - 1 ? '#' : '.')));
  for (const [c, r, ch] of marks) map[r][c] = ch;
  return {
    id: 'test',
    startHint: '',
    bellKeys: ['p5', 'm3'],
    doors: { D: { pool: ['p5'], chain: 1 } },
    ...extra,
    map: map.map((row) => row.join('')),
  };
};

export const boot = (level, { grace = false, ...options } = {}) => {
  const log = { hints: [], events: [], ended: [] };
  const world = createGame({
    level,
    setHint: (html) => log.hints.push(html),
    onEnd: (won) => log.ended.push(won),
    emit: (type, data) => log.events.push({ type, ...data }),
    ...options,
  });
  world.resetRun(false);
  world.game.running = true;
  if (!grace) world.game.grace = 0;
  return { world, log, game: world.game, p: world.game.player };
};

export const run = (world, seconds, dt = 0.005) => {
  for (let left = seconds; left > 1e-9; left -= dt) world.update(Math.min(dt, left));
};

export const until = (world, done, limit = 20, dt = 0.005) => {
  let elapsed = 0;
  while (!done()) {
    world.update(dt);
    elapsed += dt;
    if (elapsed > limit) throw new Error('condition never held');
  }
  return elapsed;
};

export const at = (body, x, y) => Object.assign(body, { x, y });

// Puts a creature a hair before striking with `move`, as if its song just ended.
export const aboutTo = (e, move) => {
  const interval = { dash: 'p5', ring: 'm3', sweep: 'tritone', bolt: 'p4', mend: 'p8' }[move];
  Object.assign(e, { awake: true, attack: { move, interval }, queue: [], song: [interval], state: 'sing', t: 0.001 });
};
