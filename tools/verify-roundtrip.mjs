// Proof that the Aseprite pipeline reproduces every string map exactly.
//   node tools/verify-roundtrip.mjs
import { readFileSync } from 'node:fs';
import { MAPS } from '../src/levels.js';
import { parseMap } from '../src/world.js';
import { fromAseprite } from '../src/maps/fromAseprite.js';

const sortKey = (o) => `${o.y},${o.x}`;
const norm = (v) =>
  Array.isArray(v) ? [...v].sort((a, b) => sortKey(a).localeCompare(sortKey(b))) : v;

let failed = 0;
const check = (name, a, b) => {
  const [sa, sb] = [JSON.stringify(a), JSON.stringify(b)];
  const ok = sa === sb;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${Array.isArray(a) ? ` (${a.length})` : ''}`);
  if (ok) return;
  failed++;
  console.log(`      strings : ${sa?.slice(0, 220)}`);
  console.log(`      aseprite: ${sb?.slice(0, 220)}`);
};

for (const source of MAPS) {
  const doc = JSON.parse(readFileSync(new URL(`../public/maps/${source.id}.json`, import.meta.url), 'utf8'));
  const expected = parseMap(source);
  // A map without a player marker is only ever entered through a portal.
  const entry = expected.playerSpawn ? {} : { spawnAt: expected.portals.find((p) => p.id).id };
  const { level, parsed } = fromAseprite(doc, entry);

  for (const [name, value] of Object.entries(expected)) {
    if (name === 'playerSpawn' && !value) continue;
    check(`${source.id}: ${name}`, norm(value), norm(parsed[name]));
  }
  check(`${source.id}: walls`, source.map.map((row) => row.replace(/[^#]/g, '.')), level.map);
}

console.log(failed === 0 ? '\nround-trip identical' : `\n${failed} check(s) failed`);
process.exit(failed === 0 ? 0 : 1);
