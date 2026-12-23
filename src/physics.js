import { TILE, SCALE as S } from './levels.js';

// Collision against the tile grid: walls never change, so they are a set of
// cells; doors are checked live because they open.

const EDGE = 1e-3;
const STEP = 8 * S;
const NUDGE = 14 * S;

export const createGrid = ({ level, solids, doors, blocks = [] }) => {
  const cols = level.map[0].length;
  const rows = level.map.length;
  const walls = new Set(solids.map((s) => (s.y / TILE) * cols + s.x / TILE));
  const doorAt = new Map(doors.map((d) => [(d.y / TILE) * cols + d.x / TILE, d]));

  const solidCell = (c, r) => {
    if (c < 0 || r < 0 || c >= cols || r >= rows) return true;
    const key = r * cols + c;
    return walls.has(key) || doorAt.get(key)?.open === false;
  };

  const blocked = (x, y, w, h) => {
    const c1 = Math.floor((x + w / 2 - EDGE) / TILE);
    const r1 = Math.floor((y + h / 2 - EDGE) / TILE);
    for (let r = Math.floor((y - h / 2 + EDGE) / TILE); r <= r1; r++) {
      for (let c = Math.floor((x - w / 2 + EDGE) / TILE); c <= c1; c++) {
        if (solidCell(c, r)) return true;
      }
    }
    return blocks.some((o) =>
      x - w / 2 < o.x + o.w - EDGE && x + w / 2 > o.x + EDGE && y - h / 2 < o.y + o.h - EDGE && y + h / 2 > o.y + EDGE);
  };

  const sees = (a, b) => {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (TILE / 4));
    for (let i = 1; i < steps; i++) {
      const k = i / steps;
      if (solidCell(Math.floor((a.x + (b.x - a.x) * k) / TILE), Math.floor((a.y + (b.y - a.y) * k) / TILE))) return false;
    }
    return true;
  };

  // Moves one axis, stopping flush against whatever is in the way.
  const slide = (body, axis, delta, allowed) => {
    let left = delta;
    while (left !== 0) {
      const step = Math.sign(left) * Math.min(STEP, Math.abs(left));
      const next = { x: body.x, y: body.y };
      next[axis] += step;
      if (allowed && !allowed(next.x, next.y)) return false;
      if (blocked(next.x, next.y, body.w, body.h)) {
        const half = (axis === 'x' ? body.w : body.h) / 2;
        const flush = step > 0
          ? Math.floor((next[axis] + half) / TILE) * TILE - half
          : Math.ceil((next[axis] - half) / TILE) * TILE + half;
        const closer = { x: body.x, y: body.y, [axis]: flush };
        if ((flush - body[axis]) * step > 0 && !blocked(closer.x, closer.y, body.w, body.h)) body[axis] = flush;
        return false;
      }
      body[axis] = next[axis];
      left -= step;
    }
    return true;
  };

  const move = (body, dx, dy, allowed) => {
    const x = slide(body, 'x', dx, allowed);
    const y = slide(body, 'y', dy, allowed);
    return x && y;
  };

  // When only a corner is in the way, slide toward the opening so a one-tile
  // doorway never has to be hit dead centre.
  const assist = (body, axis, delta, reach) => {
    const other = axis === 'x' ? 'y' : 'x';
    const probe = Math.sign(delta) * 2 * S;
    for (let off = 2 * S; off <= NUDGE; off += 2 * S) {
      for (const side of [-off, off]) {
        const to = { x: body.x, y: body.y };
        to[axis] += probe;
        to[other] += side;
        if (blocked(to.x, to.y, body.w, body.h)) continue;
        slide(body, other, Math.sign(side) * Math.min(off, reach));
        return;
      }
    }
  };

  const walk = (body, dx, dy) => {
    const freeX = slide(body, 'x', dx);
    const freeY = slide(body, 'y', dy);
    if (!freeX && Math.abs(dy) < Math.abs(dx) * 0.5) assist(body, 'x', dx, Math.abs(dx));
    if (!freeY && Math.abs(dx) < Math.abs(dy) * 0.5) assist(body, 'y', dy, Math.abs(dy));
  };

  return { blocked, sees, move, walk };
};
