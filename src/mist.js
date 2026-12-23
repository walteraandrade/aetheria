import { TILE } from './levels.js';
import { canvas } from './tileset.js';
import { CHUNK, CHUNK_TILES } from './terrain.js';

// Which zones are still drowned, and how far the colour has flooded back.

export const LIFT_TIME = 2.5;

export const liftRadius = (t, maxR) => {
  const k = Math.max(0, Math.min(1, t / LIFT_TIME));
  return maxR * k * k * (3 - 2 * k);
};

// Zones already lifted when a map is first seen stay quiet; only a zone that
// lifts in front of the player floods, outward from where they stand.
export const createLiftTracker = (zoneIds) => {
  let known = null;
  const waves = new Map();
  return {
    step: (lifted, dt, player) => {
      if (!lifted) return { misted: [], lifting: [] };
      for (const wave of waves.values()) wave.t += dt;
      if (known) {
        for (const id of lifted) {
          if (!known.has(id)) waves.set(id, { id, t: 0, x: player.x, y: player.y });
        }
      }
      known = new Set(lifted);
      for (const [id, wave] of waves) if (wave.t >= LIFT_TIME) waves.delete(id);
      return { misted: zoneIds.filter((id) => !lifted.has(id)), lifting: [...waves.values()] };
    },
  };
};

// ---- Overlays (browser only) -----------------------------------------------

// The mask is coarse on purpose: stretched back up it gives soft zone edges.
const CELL = 4;
const MARGIN = 14;

// A drowned copy of each terrain chunk, cut to the shape of the misted zones.
// Both are cached, so a still frame costs one extra drawImage per chunk.
export const createMistLayer = (zones, cols, rows, terrain) => {
  const masks = new Map();
  const greys = new Map();
  const overlays = new Map();

  const maskFor = (ids) => {
    const key = ids.join();
    if (!masks.has(key)) {
      const hard = canvas((cols + MARGIN * 2) * CELL, (rows + MARGIN * 2) * CELL);
      const h = hard.getContext('2d');
      h.fillStyle = '#000';
      for (const zone of zones.filter((z) => ids.includes(z.id))) {
        for (const [c0, r0, c1, r1] of zone.rects) {
          // Zones on the border also drown the forest beyond it.
          const x0 = c0 <= 0 ? -MARGIN : c0;
          const y0 = r0 <= 0 ? -MARGIN : r0;
          const x1 = c1 >= cols - 1 ? cols + MARGIN : c1 + 1;
          const y1 = r1 >= rows - 1 ? rows + MARGIN : r1 + 1;
          h.fillRect((x0 + MARGIN) * CELL, (y0 + MARGIN) * CELL, (x1 - x0) * CELL, (y1 - y0) * CELL);
        }
      }
      const soft = canvas(hard.width, hard.height);
      const s = soft.getContext('2d');
      s.filter = 'blur(3px)';
      s.drawImage(hard, 0, 0);
      masks.set(key, soft);
    }
    return masks.get(key);
  };

  const grey = (cx, cy) => {
    const key = cx + ',' + cy;
    if (!greys.has(key)) {
      const cv = canvas(CHUNK, CHUNK);
      const g = cv.getContext('2d');
      g.drawImage(terrain(cx, cy), 0, 0);
      const wash = (op, color) => {
        g.globalCompositeOperation = op;
        g.fillStyle = color;
        g.fillRect(0, 0, CHUNK, CHUNK);
      };
      wash('saturation', '#808080');
      wash('multiply', '#93a8d2');
      wash('source-over', 'rgba(104,122,170,0.24)');
      greys.set(key, cv);
    }
    return greys.get(key);
  };

  // null when the chunk touches none of the zones.
  return (cx, cy, ids) => {
    if (!ids.length) return null;
    const key = `${cx},${cy}|${ids.join()}`;
    if (!overlays.has(key)) {
      const c0 = cx * CHUNK_TILES;
      const r0 = cy * CHUNK_TILES;
      const clampC = (c) => Math.max(0, Math.min(cols - 1, c));
      const clampR = (r) => Math.max(0, Math.min(rows - 1, r));
      const touches = zones.some((z) => ids.includes(z.id) && z.rects.some(([a, b, c, d]) =>
        clampC(c0 - 2) <= c && clampC(c0 + CHUNK_TILES + 1) >= a
        && clampR(r0 - 2) <= d && clampR(r0 + CHUNK_TILES + 1) >= b));
      let cv = null;
      if (touches) {
        cv = canvas(CHUNK, CHUNK);
        const g = cv.getContext('2d');
        g.drawImage(grey(cx, cy), 0, 0);
        g.globalCompositeOperation = 'destination-in';
        const k = CELL / TILE;
        g.drawImage(maskFor(ids), (cx * CHUNK_TILES + MARGIN) * CELL, (cy * CHUNK_TILES + MARGIN) * CELL,
          CHUNK * k, CHUNK * k, 0, 0, CHUNK, CHUNK);
      }
      overlays.set(key, cv);
      // Old zone sets are never asked for again once something lifts.
      if (overlays.size > 160) overlays.delete(overlays.keys().next().value);
    }
    return overlays.get(key);
  };
};
