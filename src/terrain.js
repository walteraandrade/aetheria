import { TILE } from './levels.js';
import { image, shaded, baked, canvas } from './tileset.js';

// Terrain is derived from the collision map alone, so the picture cannot
// disagree with what blocks: every stone and grass cap stays inside its '#' cell.

// Off the map counts as solid: borders read as more forest, never as an edge.
export const isWall = (map, c, r) => (map[r]?.[c] ?? '#') === '#';

const isFace = (map, c, r) => isWall(map, c, r) && !isWall(map, c, r + 1);

// A face with solid ground behind it is all stone; a lone row has to carry
// both the grass cap and the stone in one cell.
const isFullFace = (map, c, r) => isFace(map, c, r) && isWall(map, c, r - 1);

// Sheet columns 5..8: left end, middle, right end, single.
const column = (west, east) => {
  if (west && east) return 6;
  if (east) return 5;
  if (west) return 7;
  return 8;
};

export const cellShape = (map, c, r) => {
  if (!isWall(map, c, r)) return { type: 'floor' };
  if (isFace(map, c, r)) {
    const thin = !isWall(map, c, r - 1);
    // Faces only join faces of the same build, or the caps would not line up.
    const joins = (x) => isFace(map, x, r) && isFullFace(map, x, r) === !thin;
    return { type: 'face', col: column(joins(c - 1), joins(c + 1)), thin };
  }
  const level = (x) => isWall(map, x, r) && !isFullFace(map, x, r);
  const north = isWall(map, c, r - 1);
  const south = isWall(map, c, r + 1) && !isFullFace(map, c, r + 1);
  const row = north ? (south ? 1 : 2) : (south ? 0 : 3);
  return { type: 'top', col: column(level(c - 1), level(c + 1)), row };
};

// ---- Prerender (browser only) ----------------------------------------------

export const CHUNK_TILES = 8;
export const CHUNK = CHUNK_TILES * TILE;

// Which sheet the cliffs wear over each ground palette: always darker or colder
// than the ground beside it, so what blocks never reads as walkable.
const PLATEAU = { 1: 3, 2: 5, 3: 5, 4: 5, 5: 3 };
const PALETTES = [1, 2, 3, 4, 5];
const SHEET_NAMES = PALETTES.map((p) => `terrain/palette-${p}`);
const CLIFF_SHADE = 'rgba(8,22,48,0.34)';

export const terrainReady = () => SHEET_NAMES.map((n) => image(n)).every(Boolean);

const hash = (c, r, n = 0) => {
  let h = Math.imul(c + 101, 374761393) ^ Math.imul(r + 307, 668265263) ^ Math.imul(n + 1, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// A soft round patch of one ground palette, for ragged seams between zones.
const stamp = (palette) => baked(`stamp:${palette}`, 96, 96, (ctx) => {
  const sheet = image(`terrain/palette-${palette}`);
  ctx.drawImage(sheet, TILE, TILE, TILE, TILE, 0, 0, 96, 96);
  const g = ctx.createRadialGradient(48, 48, 12, 48, 48, 48);
  g.addColorStop(0, '#000');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 96, 96);
});

const blot = (color) => baked(`blot:${color}`, 128, 128, (ctx) => {
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, color);
  g.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
});

const paintGround = (ctx, map, paletteAt, c, r) => {
  const x = c * TILE;
  const y = r * TILE;
  const palette = paletteAt(c, r);
  ctx.drawImage(image(`terrain/palette-${palette}`), TILE, TILE, TILE, TILE, x, y, TILE, TILE);
};

const paintSeams = (ctx, paletteAt, c, r) => {
  const own = paletteAt(c, r);
  [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(([dc, dr], i) => {
    const other = paletteAt(c + dc, r + dr);
    if (other === own) return;
    for (let n = 0; n < 4; n++) {
      const along = (hash(c, r, i * 8 + n) - 0.5) * TILE;
      const into = (hash(c, r, i * 8 + n + 4) * 0.55 - 0.1) * TILE;
      const cx = c * TILE + TILE / 2 + dc * (TILE / 2 - into) + (dr ? along : 0);
      const cy = r * TILE + TILE / 2 + dr * (TILE / 2 - into) + (dc ? along : 0);
      const size = 44 + hash(c, r, i * 8 + n + 9) * 40;
      ctx.globalAlpha = 0.75;
      ctx.drawImage(stamp(other), cx - size / 2, cy - size / 2, size, size);
      ctx.globalAlpha = 1;
    }
  });
};

// Sunlit walkable ground: warmer and lighter than anything that blocks, with
// enough mottling and tufts that the repeat never shows.
const paintSunlight = (ctx, map, c, r) => {
  const x = c * TILE;
  const y = r * TILE;
  // Under walls too: their ragged edges show the ground behind them.
  ctx.fillStyle = 'rgba(255,226,140,0.13)';
  ctx.fillRect(x, y, TILE, TILE);
  if (isWall(map, c, r)) return;
  if (hash(c, r, 50) < 0.45) {
    const size = 110 + hash(c, r, 51) * 130;
    const color = hash(c, r, 52) < 0.55 ? 'rgba(255,240,150,0.20)' : 'rgba(30,90,80,0.17)';
    ctx.drawImage(blot(color), x + hash(c, r, 53) * TILE - size / 2, y + hash(c, r, 54) * TILE - size / 2, size, size);
  }
  for (let n = 0; n < 3; n++) {
    if (hash(c, r, 60 + n) > 0.3) continue;
    const tx = x + 6 + Math.floor(hash(c, r, 63 + n) * 26) * 2;
    const ty = y + 8 + Math.floor(hash(c, r, 66 + n) * 25) * 2;
    ctx.fillStyle = 'rgba(32,82,62,0.42)';
    ctx.fillRect(tx, ty, 2, 6);
    ctx.fillRect(tx + 4, ty - 2, 2, 8);
    ctx.fillRect(tx + 8, ty + 2, 2, 4);
    ctx.fillStyle = 'rgba(224,240,140,0.5)';
    ctx.fillRect(tx + 4, ty - 4, 2, 2);
  }
  if (hash(c, r, 70) < 0.05) {
    const colors = ['#f7f3d0', '#ffd86b', '#e9b7ff'];
    ctx.fillStyle = colors[Math.floor(hash(c, r, 71) * 3)];
    for (let n = 0; n < 4; n++) {
      ctx.fillRect(x + 10 + Math.floor(hash(c, r, 72 + n) * 22) * 2, y + 10 + Math.floor(hash(c, r, 76 + n) * 22) * 2, 4, 4);
    }
  }
};

// One soft cast shadow for all the walls together, so no cell shows its box.
// Blurred here, once, at prerender.
const paintShadows = (ctx, map, cells) => {
  ctx.save();
  ctx.filter = 'blur(9px)';
  ctx.fillStyle = 'rgba(12,20,40,0.5)';
  ctx.beginPath();
  cells((c, r) => {
    if (isWall(map, c, r)) ctx.rect(c * TILE - 7, r * TILE + 6, TILE + 14, TILE + 14);
  });
  ctx.fill();
  ctx.restore();
};

const paintWall = (ctx, map, paletteAt, c, r) => {
  const shape = cellShape(map, c, r);
  if (shape.type === 'floor') return;
  const sheet = shaded(`terrain/palette-${PLATEAU[paletteAt(c, r)]}`, CLIFF_SHADE);
  const x = c * TILE;
  const y = r * TILE;
  const sx = shape.col * TILE;
  const slice = (row, from, h, at) => ctx.drawImage(sheet, sx, row * TILE + from, TILE, h, x, y + at, TILE, h);
  if (shape.type === 'top') slice(shape.row, 0, TILE, 0);
  else if (!shape.thin) slice(4, 0, TILE, 0);
  else {
    // Grass cap and stone base squeezed into the one cell that blocks.
    slice(3, 0, 22, 0);
    slice(3, 46, 18, 22);
    slice(4, 40, 24, 40);
  }
};

// Canopy shade deepens away from the cliff edge, so big masses read as woods.
const paintDepth = (ctx, map, c, r) => {
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) if (!isWall(map, c + dc, r + dr)) return;
  }
  ctx.drawImage(blot('rgba(8,24,44,0.20)'), c * TILE - 48, r * TILE - 48, TILE + 96, TILE + 96);
};

// Lazy chunks of the static world. `paletteAt(c, r)` answers for any cell,
// including the margin past the map.
export const createTerrain = (map, paletteAt) => {
  const chunks = new Map();
  return (cx, cy) => {
    const key = cx + ',' + cy;
    let cv = chunks.get(key);
    if (cv) return cv;
    cv = canvas(CHUNK, CHUNK);
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.translate(-cx * CHUNK, -cy * CHUNK);
    // One cell of overdraw, so whatever spills across a chunk edge matches.
    const each = (pad, fn) => {
      for (let r = cy * CHUNK_TILES - pad; r < (cy + 1) * CHUNK_TILES + pad; r++) {
        for (let c = cx * CHUNK_TILES - pad; c < (cx + 1) * CHUNK_TILES + pad; c++) fn(c, r);
      }
    };
    each(0, (c, r) => paintGround(ctx, map, paletteAt, c, r));
    each(1, (c, r) => paintSeams(ctx, paletteAt, c, r));
    each(2, (c, r) => paintSunlight(ctx, map, c, r));
    paintShadows(ctx, map, (fn) => each(2, fn));
    each(0, (c, r) => paintWall(ctx, map, paletteAt, c, r));
    each(2, (c, r) => { if (isWall(map, c, r)) paintDepth(ctx, map, c, r); });
    chunks.set(key, cv);
    return cv;
  };
};
