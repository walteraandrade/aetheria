// Turns the maps in src/levels.js into what tools/strings-to-aseprite.lua reads.
//
//   node tools/map-defs.mjs <outDir>
import { writeFileSync, mkdirSync } from 'node:fs';
import { MAPS, TILE } from '../src/levels.js';

const outDir = process.argv[2];
if (!outDir) throw new Error('usage: node tools/map-defs.mjs <outDir>');
mkdirSync(outDir, { recursive: true });
for (const level of MAPS) {
  const path = `${outDir}/${level.id}.json`;
  writeFileSync(path, JSON.stringify({ ...level, name: level.id, tile: TILE }, null, 2));
  console.log(`map-defs: ${level.id} ${level.map[0].length}x${level.map.length} -> ${path}`);
}
