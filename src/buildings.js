import { TILE } from './levels.js';

// Buildings stand over the portal that leads into them, keyed by destination.
// The art is wider than the doorway, so its walls are real: `footprint` is what
// world.js makes solid and `art` is what render.js draws, from one table.
//   foot — where the building meets the ground, in unscaled art pixels
const HOUSE = { name: 'buildings/house', w: 128, h: 192, foot: 172, scale: 0.84 };
const MONASTERY = { name: 'buildings/monastery', w: 192, h: 320, foot: 300, scale: 0.66 };
const BUILDINGS = { house: HOUSE, choir: MONASTERY };

const DEPTH = 0.6 * TILE;

export const buildingOver = (portal) => BUILDINGS[portal.to] ?? null;

// Two side walls and a back: the doorway cell itself stays open from the front.
export const footprint = (portal) => {
  const build = buildingOver(portal);
  if (!build) return [];
  const side = (build.w * build.scale - TILE) / 2;
  const top = portal.y - DEPTH;
  const h = DEPTH + TILE - 6;
  return [
    { x: portal.x - side, y: top, w: side, h },
    { x: portal.x + TILE, y: top, w: side, h },
    { x: portal.x, y: top, w: TILE, h: DEPTH },
  ];
};
