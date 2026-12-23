import { singInterval, sfx } from './audio.js';
import { INTERVALS, randomRoot } from './intervals.js';
import { TILE, SCALE as S } from './levels.js';
import { zoneAt } from './zones.js';
import { t } from './strings.js';

// Each attack is a sung interval and the move it announces. The interval is
// the only tell: nothing on screen names it.
//   dash  — a straight charge; step out of the line
//   ring  — a blast that expands; get far
//   sweep — a ring that closes in; press against the singer
//   bolt  — a flying note; strike it back
//   mend  — heals the creatures around it; strike the singer before it ends
export const LEAPS = { dash: 'p5', ring: 'm3', sweep: 'tritone', bolt: 'p4', mend: 'p8' };

// Sizes, speeds and ranges are written against a 32px tile and scaled by S at
// use, the same as every other distance in this file.
//   reaction — silence left to act in after the last leap
//   keep     — the band of distance a creature holds while stalking
export const KINDS = {
  scout: { hp: 2, size: 20, speed: 45, aggro: 160, reaction: 0.6, keep: [30, 40], moves: ['dash'] },
  grunt: { hp: 3, size: 22, speed: 40, aggro: 160, reaction: 0.55, keep: [30, 40], moves: ['dash', 'ring'] },
  archer: { hp: 2, size: 20, speed: 45, aggro: 170, reaction: 0.55, keep: [100, 135], moves: ['bolt'] },
  monk: { hp: 2, size: 22, speed: 35, aggro: 160, reaction: 1, keep: [105, 140], moves: ['mend'] },
  boss: { hp: 10, size: 30, speed: 55, aggro: 170, reaction: 0.75, keep: [45, 60], moves: ['dash', 'ring', 'sweep'] },
  mother: { hp: 16, size: 30, speed: 50, aggro: 170, reaction: 0.75, keep: [70, 100], moves: ['dash', 'ring', 'sweep', 'bolt'] },
};

// The view is 704 units tall: anything farther than this would attack from
// off screen.
export const MAX_RANGE = 170 * S;
export const RING_RADIUS = 95 * S;
export const SWEEP_SAFE = 62 * S;
export const SWEEP_RADIUS = MAX_RANGE;
const BLAST_TIME = 0.45;
const DASH_TIME = 0.55;
const DASH_SPEED = 300 * S;
// The charge picks its line this long before launching, which is what lets a
// player who heard the fifth step off it.
const DASH_AIM = 0.25;
const BOLT_SPEED = 125 * S;
const MEND_RADIUS = 130 * S;
const WINDED = { boss: 1.5, mother: 1.4 };
const STALK = 0.7;
const LEAP_TIME = 1;
const REPLAY_GAP = 1.2;
const FORGET = 270 * S;

// A queued sweep cannot be answered from where a ring leaves you, nor a ring
// from where a charge does.
const NEVER_AFTER = { ring: 'sweep', dash: 'ring' };

export const phaseOf = (e) => {
  if (e.kind === 'boss') return e.hp <= e.hpMax / 2 ? 2 : 1;
  if (e.kind === 'mother') return e.hp <= e.hpMax / 3 ? 3 : e.hp <= (e.hpMax * 2) / 3 ? 2 : 1;
  return 1;
};

export const spawnEnemy = (mapId) => (s) => {
  const name = KINDS[s.kind] ? s.kind : 'grunt';
  const kind = KINDS[name];
  return {
    x: s.x, y: s.y, w: kind.size * S, h: kind.size * S, hp: kind.hp, hpMax: kind.hp,
    kind: name, boss: name === 'boss' || name === 'mother', dead: false,
    state: 'patrol', t: 0, dir: 1, attack: null, queue: [], song: [], songT: 0, root: null,
    dx: 0, dy: 0, kx: 0, ky: 0, ring: 0, gap: 0, aimed: false, hit: false,
    flash: 0, phase: 1, awake: false, opened: 0,
    homeX: s.x, homeY: s.y, zone: zoneAt(mapId, s.x, s.y)?.id ?? null,
  };
};

export const silence = (e) => {
  e.queue = [];
  e.song = [];
  e.ring = 0;
};

export const wind = (e) => {
  silence(e);
  e.opened = 0;
  e.state = 'recover';
  e.t = WINDED[e.kind] ?? 1.1;
};

export const createEnemyAI = ({ game, level, grid, pan, hurtPlayer, ripple, setHint, emit }) => {
  const told = {};

  // Two tiles of slack around the home zone, so a chase can spill over a
  // border without emptying the zone it belongs to.
  const leash = (e) => (x, y) => !e.zone || [-2 * TILE, 0, 2 * TILE].some((ox) =>
    [-2 * TILE, 0, 2 * TILE].some((oy) => zoneAt(level.id, x + ox, y + oy)?.id === e.zone));

  const voiceFree = (e) => game.voice <= 0 && game.enemies.every((o) =>
    o === e || o.dead || (o.state !== 'sing' && o.queue.length === 0));

  const distance = (e) => Math.hypot(game.player.x - e.x, game.player.y - e.y);

  const sing = (e, seconds) => {
    const { interval } = e.queue[0];
    e.state = 'sing';
    e.t = seconds;
    e.songT = 0;
    e.aimed = false;
    e.attack = e.queue[0];
    e.song.forEach((key, i) =>
      singInterval(INTERVALS[key].semitones, e.root, e.kind, 0.16, pan(e.x), i * LEAP_TIME));
    ripple(e.x, e.y, '#d05a5a', (e.boss ? 160 : 110) * S);
    return interval;
  };

  const compose = (e) => {
    const kind = KINDS[e.kind];
    const moves = [];
    for (let i = 0; i < phaseOf(e); i++) {
      const banned = NEVER_AFTER[moves[i - 1]];
      const pool = kind.moves.filter((m) => m !== banned);
      moves.push(pool[Math.floor(Math.random() * pool.length)]);
    }
    return moves.map((move) => ({ move, interval: LEAPS[move] }));
  };

  const startSong = (e) => {
    e.queue = compose(e);
    e.song = e.queue.map((a) => a.interval);
    e.root = randomRoot();
    const reaction = Math.max(0.45, KINDS[e.kind].reaction - 0.12 * (phaseOf(e) - 1));
    sing(e, e.queue.length * LEAP_TIME + reaction);
    // Said a few times, then left to the ear.
    const line = e.boss ? 'hint.bossSings' : 'hint.enemySings';
    told[line] = (told[line] ?? 0) + 1;
    if (told[line] <= 2) setHint(t(line));
  };

  const aim = (e) => {
    const d = Math.max(1, distance(e));
    e.dx = (game.player.x - e.x) / d;
    e.dy = (game.player.y - e.y) / d;
    e.aimed = true;
  };

  const shoot = (e) => {
    aim(e);
    game.bolts.push({
      x: e.x, y: e.y, vx: e.dx * BOLT_SPEED, vy: e.dy * BOLT_SPEED,
      r: 6 * S, returned: false, travelled: 0, owner: e,
    });
    sfx.shoot(pan(e.x));
  };

  const mend = (e) => {
    game.enemies.forEach((o) => {
      if (o.dead || Math.hypot(o.x - e.x, o.y - e.y) > MEND_RADIUS) return;
      o.hp = Math.min(o.hpMax, o.hp + 1);
      ripple(o.x, o.y, '#7cc48a');
    });
    sfx.mend(pan(e.x));
    setHint(t('hint.mended'));
  };

  const strike = (e) => {
    const { move } = e.queue.shift() ?? e.attack;
    e.song = [];
    e.hit = false;
    emit('strike', { x: e.x, y: e.y, move });
    e.state = move;
    if (move === 'dash') {
      if (!e.aimed) aim(e);
      e.t = DASH_TIME;
      return;
    }
    if (move === 'bolt') {
      shoot(e);
      return;
    }
    if (move === 'mend') {
      mend(e);
      e.t = 0.4;
      return;
    }
    e.t = BLAST_TIME;
    e.ring = move === 'ring' ? 0 : SWEEP_RADIUS;
    e.gap = e.ring - distance(e);
  };

  const resolve = (e) => {
    e.ring = 0;
    if (!e.queue.length) {
      wind(e);
      return;
    }
    e.song = [e.queue[0].interval];
    sing(e, REPLAY_GAP);
  };

  // The ring is its own hitbox: it hurts when its radius crosses the player.
  const blast = (e, radius, key) => {
    const gap = radius - distance(e);
    if (!e.hit && Math.sign(gap) !== Math.sign(e.gap)) {
      e.hit = true;
      hurtPlayer(key);
    }
    e.gap = gap;
    e.ring = radius;
  };

  const stalk = (e, dt) => {
    const kind = KINDS[e.kind];
    const d = distance(e);
    const [near, far] = kind.keep;
    const way = d > far * S ? 1 : d < near * S ? -1 : 0;
    if (way) {
      const v = (way * kind.speed * S * dt) / Math.max(1, d);
      grid.move(e, (game.player.x - e.x) * v, (game.player.y - e.y) * v, leash(e));
    }
    e.t -= dt;
    if (d > FORGET) {
      e.awake = false;
      e.state = 'patrol';
    } else if (e.t <= 0 && game.grace <= 0 && d <= MAX_RANGE && voiceFree(e) && grid.sees(e, game.player)) {
      startSong(e);
    }
  };

  const patrol = (e, dt) => {
    const kind = KINDS[e.kind];
    const step = kind.speed * S * dt;
    const back = Math.hypot(e.homeX - e.x, e.homeY - e.y);
    if (back > 2 * TILE) {
      grid.move(e, ((e.homeX - e.x) / back) * step, ((e.homeY - e.y) / back) * step);
    } else {
      const far = (e.y - e.homeY) * e.dir > 1.5 * TILE;
      if (far || !grid.move(e, 0, e.dir * step)) e.dir = -e.dir;
    }
    if (game.grace > 0 || distance(e) > kind.aggro * S || !grid.sees(e, game.player)) return;
    e.awake = true;
    e.state = 'stalk';
    e.t = 0;
    stalk(e, 0);
  };

  const step = {
    patrol,
    stalk,
    sing: (e, dt) => {
      e.t -= dt;
      e.songT += dt;
      if (!e.aimed && e.attack.move === 'dash' && e.t <= DASH_AIM) aim(e);
      if (e.t <= 0) strike(e);
    },
    dash: (e, dt) => {
      e.t -= dt;
      const free = grid.move(e, e.dx * DASH_SPEED * dt, e.dy * DASH_SPEED * dt, leash(e));
      const p = game.player;
      if (!e.hit && distance(e) < (e.w + p.w) / 2 + 3 * S) {
        e.hit = true;
        hurtPlayer('hint.hurtDash');
      }
      if (e.t <= 0 || !free) resolve(e);
    },
    ring: (e, dt) => {
      e.t = Math.max(0, e.t - dt);
      blast(e, RING_RADIUS * (1 - e.t / BLAST_TIME), 'hint.hurtRing');
      if (e.t === 0) resolve(e);
    },
    sweep: (e, dt) => {
      e.t = Math.max(0, e.t - dt);
      blast(e, SWEEP_SAFE + (SWEEP_RADIUS - SWEEP_SAFE) * (e.t / BLAST_TIME), 'hint.hurtSweep');
      if (e.t === 0) resolve(e);
    },
    // The singer waits on its own note: the strike resolves when the note no
    // longer threatens the player.
    bolt: (e) => {
      if (!game.bolts.some((b) => b.owner === e && !b.returned)) resolve(e);
    },
    mend: (e, dt) => {
      e.t -= dt;
      if (e.t <= 0) resolve(e);
    },
    recover: (e, dt) => {
      e.t -= dt;
      if (e.t > 0) return;
      e.state = 'stalk';
      e.t = STALK;
    },
  };

  const push = (e) => {
    const p = game.player;
    const d = distance(e);
    const overlap = (e.w + p.w) / 2 - d;
    if (overlap <= 0) return;
    const nx = d ? (p.x - e.x) / d : 1;
    const ny = d ? (p.y - e.y) / d : 0;
    const x = p.x;
    const y = p.y;
    grid.move(p, nx * overlap, ny * overlap);
    const rest = overlap - Math.hypot(p.x - x, p.y - y);
    if (rest > 0.01) grid.move(e, -nx * rest, -ny * rest);
  };

  return (e, dt) => {
    if (e.dead) return;
    e.flash = Math.max(0, e.flash - dt);
    if (e.kx || e.ky) {
      grid.move(e, e.kx * dt, e.ky * dt, leash(e));
      const decay = Math.exp(-14 * dt);
      e.kx = Math.abs(e.kx * decay) < 1 ? 0 : e.kx * decay;
      e.ky = Math.abs(e.ky * decay) < 1 ? 0 : e.ky * decay;
    }
    step[e.state](e, dt);
    if (e.state !== 'dash') push(e);
  };
};
