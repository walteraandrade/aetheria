import { TILE } from './levels.js';

// A zone is a named set of tile rectangles [c0, r0, c1, r1], inclusive. Zones cover
// their whole map without overlapping, so every point belongs to exactly one.
//   palette — which of the five Tiny Swords ground colours the zone wears
//   mode    — the scale its music is drawn from; the tonic is random per run
// Names live in src/strings.js as `zone.<id>`.
export const ZONES = {
  overworld: [
    { id: 'clearing', rects: [[0, 0, 15, 14]], palette: 2, mode: 'lydian' },
    { id: 'bridge', rects: [[16, 0, 28, 14]], palette: 1, mode: 'mixolydian' },
    { id: 'crossroads', rects: [[29, 0, 59, 14]], palette: 3, mode: 'dorian' },
    { id: 'ruins', rects: [[41, 15, 59, 27]], palette: 4, mode: 'aeolian' },
    { id: 'gate', rects: [[23, 15, 40, 27]], palette: 4, mode: 'phrygian' },
    { id: 'arena', rects: [[0, 15, 22, 27]], palette: 5, mode: 'locrian' },
  ],
  house: [{ id: 'house', rects: [[0, 0, 14, 10]], palette: 2, mode: 'lydian' }],
  choir: [
    { id: 'nave', rects: [[0, 31, 24, 49]], palette: 5, mode: 'dorian' },
    { id: 'cloister', rects: [[25, 31, 33, 49], [34, 37, 59, 49]], palette: 3, mode: 'mixolydian' },
    { id: 'well', rects: [[34, 17, 59, 36]], palette: 4, mode: 'aeolian' },
    { id: 'belfry', rects: [[0, 17, 33, 30]], palette: 1, mode: 'phrygian' },
    { id: 'sanctum', rects: [[0, 0, 59, 16]], palette: 5, mode: 'locrian' },
  ],
};

export const zoneAt = (mapId, x, y) => {
  const c = Math.floor(x / TILE);
  const r = Math.floor(y / TILE);
  return ZONES[mapId]?.find((z) =>
    z.rects.some(([c0, r0, c1, r1]) => c >= c0 && c <= c1 && r >= r0 && r <= r1)) ?? null;
};
