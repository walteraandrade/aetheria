export const TILE = 64;

// The game's distances, speeds and hitboxes were all authored against a 32px
// tile. SCALE keeps them proportional when the tile size changes, so switching
// tile size stays a one-line edit instead of a hunt through every literal.
export const SCALE = TILE / 32;

// Map legend:
//   #  solid wall
//   P  player spawn
//   D,F,G  doors — each sings an interval drawn from doorPools[char];
//        striking the matching bell after hearing the door opens it
//   E  grunt spawn (charge and blast)
//   S  scout spawn (charge only)
//   B  boss spawn (its defeat ends the run)
//   1-9  bells, indexed into bellKeys
//
// World fields:
//   doorPools: { char: [interval keys] } — what each door may sing
//
// Player-facing copy lives in src/strings.js, not here: this map feeds
// tools/map-defs.mjs, which knows about geometry and nothing about language.

export const WORLD = {
  id: 'overworld',
  bellKeys: ['p8', 'p5', 'm3', 'M3'],
  // One new sound per zone, in contrast pairs from far to close:
  //   1 clearing   D sings p8 only; one bell, no choice — learn the verb
  //   2 bridge     a scout sings p5 and charges — learn to leave the line
  //   3 crossroads F sings p8 or p5; the bells sit at the ends of two
  //                separate branches, so choosing is walking, not picking
  //   4 ruins      grunts add m3 (blast) to the known p5
  //   5 gate hall  G sings M3 or m3, the close pair, bells in far alcoves
  //   6 arena      the boss adds the tritone sweep
  doorPools: {
    D: ['p8'],
    F: ['p8', 'p5'],
    G: ['M3', 'm3'],
  },
  map: [
    '############################################################',
    '#..............#############################################',
    '#..............#............#.....................1#########',
    '#..............#......S.....#......................#########',
    '#.....P........#............#........#######################',
    '#..............#.....................#....................##',
    '#..............D.....................F....................##',
    '#..............#.....................#....................##',
    '#..............#............#........##################...##',
    '#..............#............#......................####...##',
    '#.1............#............#.....................2####...##',
    '#..............########################################...##',
    '#######################################################...##',
    '#######################################################...##',
    '#######################################################...##',
    '#......................###3.###########################...##',
    '#......................###..##############.................#',
    '#......................###..##############.................#',
    '#....#............#....#.................#...#....#........#',
    '#......................#.................#...#..E.#........#',
    '#.......B..............#...................................#',
    '#......................G..............................#....#',
    '#......................#..............................#....#',
    '#....#............#....#.................#...........E.....#',
    '#......................#.................#...#....#........#',
    '#......................##############..###...#....#........#',
    '#......................##############.4###.................#',
    '############################################################',
  ],
};
