import { TILE, SCALE as S } from './levels.js';

// Purely cosmetic props. Nothing here is solid, nothing here is read by the
// game — only by the renderer. So the rule is visual: anything that looks solid
// stays wholly over wall cells.

// Opaque size of one frame of each plateau prop, in world units (art is 1:1).
export const FLORA = {
  pine: { w: 119, h: 190 },
  spruce: { w: 106, h: 244 },
  oak: { w: 90, h: 146 },
  birch: { w: 80, h: 122 },
  bushWide: { w: 67, h: 46 },
  bushSmall: { w: 46, h: 34 },
  leaves: { w: 78, h: 59 },
  leavesSmall: { w: 46, h: 42 },
  signpost: { w: 52, h: 100 },
  stump: { w: 58, h: 90 },
  rock: { w: 40, h: 34 },
};

const TREES = ['pine', 'oak', 'birch', 'pine', 'oak', 'spruce'];
const SHRUBS = ['bushWide', 'bushSmall', 'leaves', 'leavesSmall', 'rock', 'bushSmall'];

const mulberry32 = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const isWall = (map, c, r) => (map[r]?.[c] ?? '#') === '#';

const fits = (map, key, x, y, scale) => {
  const w = FLORA[key].w * scale;
  const h = FLORA[key].h * scale;
  for (let r = Math.floor((y - h) / TILE); r <= Math.floor((y - 1) / TILE); r++) {
    for (let c = Math.floor((x - w / 2) / TILE); c <= Math.floor((x + w / 2 - 1) / TILE); c++) {
      if (!isWall(map, c, r)) return false;
    }
  }
  return true;
};

// The ring of cells past the border lets forest run off the edge of the map.
const MARGIN = 6;

export const buildFlora = (map) => {
  const rand = mulberry32(11);
  const out = [];
  for (let r = -MARGIN; r < map.length + MARGIN; r++) {
    for (let c = -MARGIN; c < map[0].length + MARGIN; c++) {
      if (!isWall(map, c, r)) continue;
      const x = c * TILE + TILE / 2 + Math.round((rand() - 0.5) * 20) * S;
      const y = r * TILE + TILE / 2 + Math.round((rand() - 0.2) * 14) * S;
      const scale = 0.8 + rand() * 0.25;
      const roll = rand();
      const tree = TREES[Math.floor(rand() * TREES.length)];
      const shrub = SHRUBS[Math.floor(rand() * SHRUBS.length)];
      const phase = rand() * 8;
      // Trees thicken into woods where there is room; thin walls get shrubs.
      if ((c + r * 2) % 2 === 0 && roll < 0.75 && fits(map, tree, x, y, scale)) {
        out.push({ key: tree, x, y, scale, phase });
      } else if (roll > 0.55 && fits(map, shrub, x, y, scale)) {
        out.push({ key: shrub, x, y, scale, phase });
      } else if (roll > 0.985) {
        const post = rand() < 0.5 ? 'signpost' : 'stump';
        if (fits(map, post, x, y, scale)) out.push({ key: post, x, y, scale, phase });
      }
    }
  }
  return out.sort((a, b) => a.y - b.y);
};

// Small things only: tufts, mushrooms, pebbles, old bones.
const FLOOR_PROPS = ['07', '08', '10', '07', '08', '10', '04', '05', '01', '02', '14', '15', '11'];

const cell = ({ x, y }) => Math.floor(x / TILE) + ':' + Math.floor(y / TILE);

// An exported map's `level.map` is only '#' and '.' — entities live in the
// parsed bundle, so keep props off them by their real positions.
const occupiedCells = (parsed) => new Set(
  ['bells', 'doors', 'enemySpawns', 'portals', 'shrines', 'vessels', 'stones']
    .flatMap((k) => parsed[k] ?? [])
    .concat(parsed.playerSpawn ?? [])
    .map(cell),
);

export const buildDeco = (level, parsed = {}) => {
  const rand = mulberry32(7);
  const occupied = occupiedCells(parsed);
  const out = [];
  level.map.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      if (ch === '#' || occupied.has(c + ':' + r)) return;
      // Undergrowth gathers against the cliffs and leaves the open ground open.
      const edge = isWall(level.map, c, r - 1) || isWall(level.map, c - 1, r) || isWall(level.map, c + 1, r);
      const roll = rand();
      const pick = FLOOR_PROPS[Math.floor(rand() * FLOOR_PROPS.length)];
      const dx = rand() - 0.5;
      const dy = rand() - 0.5;
      if (roll > (edge ? 0.3 : 0.07)) return;
      out.push({
        key: pick,
        x: c * TILE + TILE / 2 + Math.round(dx * 16) * S,
        y: r * TILE + TILE / 2 + Math.round(dy * 16) * S,
        size: TILE,
      });
    });
  });
  return out;
};
