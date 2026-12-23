import { SCALE as S } from './levels.js';

// Game feel: camera, shake, hit-stop and particles. Pure state, no canvas —
// render.js draws what lives here. Everything counts down on real dt.

const VIEW_H = 704;
const MIN_ASPECT = 1;
const MAX_ASPECT = 21 / 9;

export const viewFor = (cw, ch) => {
  const aspect = Math.max(MIN_ASPECT, Math.min(MAX_ASPECT, cw / ch));
  const vw = VIEW_H * aspect;
  const scale = Math.min(cw / vw, ch / VIEW_H);
  return { vw, vh: VIEW_H, scale, ox: (cw - vw * scale) / 2, oy: (ch - VIEW_H * scale) / 2 };
};

// Attacks start from as far as 170*S, so the camera may only lean by whatever
// half the view has beyond that: an off-screen threat would be a bug.
const REACH = 170 * S;
const lean = (value, half) => {
  const max = Math.max(0, Math.min(28 * S, half - REACH - 2 * S));
  return Math.max(-max, Math.min(max, value));
};

const axis = (player, ahead, view, map) => {
  if (map <= view) return (map - view) / 2;
  return Math.max(0, Math.min(map - view, player + lean(ahead, view / 2) - view / 2));
};

export const cameraFor = (player, ahead, view, map) => ({
  x: axis(player.x, ahead.x, view.vw, map.w),
  y: axis(player.y, ahead.y, view.vh, map.h),
});

const MAX_PARTICLES = 600;
const MAX_SHAKE = 8 * S;
const STOPPED = 0.06;

const PALETTE = {
  spark: ['#fff3c4', '#ffd166', '#ff9f5a'],
  blood: ['#ff6b6b', '#c94f5f', '#ffd1c9'],
  cyan: ['#bff6ff', '#6fd6e8', '#ffffff'],
  gold: ['#ffe9a8', '#e0b45c', '#fffbe8'],
  green: ['#d6ffb0', '#7cc48a', '#ffffff'],
  soul: ['#cbb8ff', '#8f7fd4', '#ffffff'],
};

export const createFx = () => {
  const particles = [];
  let stop = 0;
  let trauma = 0;
  let clock = 0;
  let ahead = { x: 0, y: 0 };
  // Deterministic scatter: effects never need real randomness.
  let seed = 1;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };

  const add = (p) => {
    if (particles.length >= MAX_PARTICLES) particles.shift();
    particles.push({ age: 0, vx: 0, vy: 0, drag: 3, gravity: 0, size: 3 * S, ...p });
  };

  const burst = (x, y, colors, count, speed, extra = {}) => {
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const v = speed * (0.3 + rand() * 0.7);
      add({
        kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: 0.25 + rand() * 0.4, color: PALETTE[colors][i % 3], size: (2 + rand() * 3) * S, ...extra,
      });
    }
  };

  const motes = (x, y, colors, count, spread) => {
    for (let i = 0; i < count; i++) {
      add({
        kind: 'mote', x: x + (rand() - 0.5) * spread, y: y + (rand() - 0.5) * spread,
        vy: -(20 + rand() * 40) * S, drag: 1, life: 0.6 + rand() * 0.9, color: PALETTE[colors][i % 3],
        size: (1.5 + rand() * 2) * S,
      });
    }
  };

  const kick = (amount, freeze = 0) => {
    trauma = Math.min(1, trauma + amount);
    stop = Math.max(stop, freeze);
  };

  const flash = (kind, x, y, size, life) => add({ kind, x, y, size, life, color: '#fff' });

  const handlers = {
    hit: ({ x, y, boss }) => {
      burst(x, y, 'spark', 12, 190 * S);
      flash('impact', x, y, (boss ? 80 : 56) * S, 0.25);
      kick(boss ? 0.35 : 0.25, boss ? 0.09 : 0.06);
    },
    kill: ({ x, y }) => {
      burst(x, y, 'soul', 26, 170 * S);
      motes(x, y, 'soul', 18, 30 * S);
      flash('explosion', x, y, 96 * S, 0.5);
      kick(0.45, 0.12);
    },
    hurt: ({ x, y }) => {
      burst(x, y, 'blood', 16, 160 * S);
      kick(0.7, 0.1);
    },
    swing: ({ x, y, fx: dx = 1, fy: dy = 0 }) => {
      add({ kind: 'arc', x, y, angle: Math.atan2(dy, dx), size: 30 * S, life: 0.18, color: '#fff' });
    },
    dodge: ({ x, y, fx: dx = 1, fy: dy = 0 }) => {
      for (let i = 0; i < 4; i++) {
        add({
          kind: 'dust', x: x - dx * i * 6 * S + (rand() - 0.5) * 8 * S, y: y + 8 * S + (rand() - 0.5) * 6 * S,
          vx: -dx * 30 * S, vy: -dy * 30 * S, life: 0.35 + i * 0.05, size: 32 * S, color: '#fff',
        });
      }
    },
    deflect: ({ x, y }) => {
      burst(x, y, 'cyan', 18, 210 * S);
      flash('ringlet', x, y, 34 * S, 0.3);
      kick(0.25, 0.08);
    },
    shrine: ({ x, y }) => { motes(x, y, 'gold', 36, 36 * S); flash('ringlet', x, y, 70 * S, 0.7); },
    vessel: ({ x, y }) => { burst(x, y, 'blood', 20, 120 * S); motes(x, y, 'gold', 20, 24 * S); },
    door: ({ x, y }) => {
      burst(x, y, 'green', 30, 150 * S);
      motes(x, y, 'soul', 40, 34 * S);
      kick(0.3);
    },
    lift: () => kick(0.3),
    phase: ({ x, y }) => { burst(x, y, 'soul', 36, 260 * S); flash('ringlet', x, y, 120 * S, 0.6); kick(0.6, 0.12); },
    stone: ({ x, y } = {}) => { if (x !== undefined) motes(x, y, 'cyan', 10, 20 * S); },
    unseal: ({ x, y }) => { motes(x, y, 'gold', 50, 60 * S); flash('ringlet', x, y, 110 * S, 0.9); kick(0.4); },
    strike: ({ x, y, move }) => {
      if (move === 'dash') handlers.dodge({ x, y, fx: 0, fy: 0 });
      else kick(0.15);
    },
  };

  const reset = () => {
    particles.length = 0;
    stop = 0;
    trauma = 0;
    ahead = { x: 0, y: 0 };
  };

  return {
    particles,
    emit: (type, data = {}) => handlers[type]?.(data),
    timeScale: () => (stop > 0 ? STOPPED : 1),
    update: (dt) => {
      clock += dt;
      stop = Math.max(0, stop - dt);
      trauma = Math.max(0, trauma - dt * 1.6);
      for (const p of particles) {
        p.age += dt;
        const keep = Math.exp(-p.drag * dt);
        p.vx *= keep;
        p.vy = p.vy * keep + p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        if (particles[i].age >= particles[i].life) particles.splice(i, 1);
      }
    },
    // Camera lean eases toward where the player is heading; the follow itself
    // is rigid, so a fast roll can never outrun the screen.
    lookAhead: (player, dt) => {
      const speed = player.moving ? 40 * S : 0;
      const k = 1 - Math.exp(-2.5 * dt);
      ahead = { x: ahead.x + (player.fx * speed - ahead.x) * k, y: ahead.y + (player.fy * speed - ahead.y) * k };
      return ahead;
    },
    shakeOffset: (amount) => {
      const power = MAX_SHAKE * amount * trauma * trauma;
      if (power <= 0) return { x: 0, y: 0 };
      return { x: Math.sin(clock * 91 + 1) * power, y: Math.cos(clock * 77) * power };
    },
    reset,
  };
};

export const fx = createFx();
