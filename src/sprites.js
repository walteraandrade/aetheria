// Sheets and hand-drawn sprites. Everything here is art: sizes are world units,
// and the Tiny Swords sheets are used 1:1.

import { image, baked, silhouette, drowned, shaded } from './tileset.js';

// foot: the row of a frame that touches the ground.
const troop = (dir, idle, run, attack, foot = 132) => ({
  idle: { name: `${dir}/idle`, frames: idle, fps: 10, foot },
  run: { name: `${dir}/run`, frames: run, fps: 11, foot },
  attack: { name: `${dir}/attack`, frames: attack, fps: 12, foot },
});

const scoutRow = (row, frames, fps) => ({ name: 'scout/sheet', frames, fps, foot: 128, row });

export const ACTORS = {
  hero: troop('blue-warrior', 8, 6, 4),
  grunt: troop('red-warrior', 8, 6, 4),
  boss: troop('warden', 8, 6, 4),
  archer: troop('archer', 6, 4, 8, 129),
  monk: troop('monk', 6, 4, 11, 131),
  mother: troop('mother', 6, 4, 11, 131),
  scout: { idle: scoutRow(0, 7, 10), run: scoutRow(1, 6, 11), attack: scoutRow(2, 6, 14) },
};

export const ACTOR_SCALE = { hero: 1, scout: 0.95, grunt: 1, boss: 1.45, archer: 1, monk: 1, mother: 2.1 };

const FRAME = 192;

const variantOf = (name, variant) => {
  if (!variant) return image(name);
  if (variant === 'drowned') return drowned(name);
  if (variant.startsWith('shade:')) return shaded(name, variant.slice(6));
  return silhouette(name, variant);
};

// Draws one frame with its feet on (x, y). Returns false until the art loads.
export const drawActor = (ctx, sheet, time, x, y, opts = {}) => {
  const { scale = 1, flip = false, variant, once = false, squash = 1 } = opts;
  const img = variantOf(sheet.name, variant);
  if (!img) return false;
  const at = Math.floor(Math.max(0, time) * sheet.fps);
  const frame = once ? Math.min(sheet.frames - 1, at) : at % sheet.frames;
  const size = FRAME * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip ? -1 : 1, squash);
  ctx.drawImage(img, frame * FRAME, (sheet.row ?? 0) * FRAME, FRAME, FRAME,
    -size / 2, -sheet.foot * scale, size, size);
  ctx.restore();
  return true;
};

// Plateau props: sway strips and single images. ax/ay anchor the base of the art.
export const PROPS = {
  pine: { name: 'trees/1', w: 192, h: 256, ax: 96, ay: 241, frames: 8 },
  spruce: { name: 'trees/2', w: 192, h: 256, ax: 96, ay: 249, frames: 8 },
  oak: { name: 'trees/3', w: 192, h: 192, ax: 96, ay: 170, frames: 8 },
  birch: { name: 'trees/4', w: 192, h: 192, ax: 96, ay: 168, frames: 8 },
  bushWide: { name: 'bushes/1', w: 128, h: 128, ax: 64, ay: 79, frames: 8 },
  bushSmall: { name: 'bushes/2', w: 128, h: 128, ax: 64, ay: 76, frames: 8 },
  leaves: { name: 'bushes/3', w: 128, h: 128, ax: 63, ay: 84, frames: 8 },
  leavesSmall: { name: 'bushes/4', w: 128, h: 128, ax: 63, ay: 79, frames: 8 },
  signpost: { name: 'deco/16', w: 64, h: 128, ax: 33, ay: 104, frames: 1 },
  stump: { name: 'deco/17', w: 64, h: 128, ax: 31, ay: 105, frames: 1 },
  rock: { name: 'deco/06', w: 64, h: 64, ax: 32, ay: 50, frames: 1 },
};

export const drawProp = (ctx, key, x, y, time, scale, variant) => {
  const p = PROPS[key];
  const img = variantOf(p.name, variant);
  if (!img) return;
  const frame = p.frames > 1 ? Math.floor(time * 6) % p.frames : 0;
  ctx.drawImage(img, frame * p.w, 0, p.w, p.h, x - p.ax * scale, y - p.ay * scale, p.w * scale, p.h * scale);
};

export const drawStrip = (ctx, name, frame, size, x, y, w = size) => {
  const img = image(name);
  if (!img) return;
  ctx.drawImage(img, frame * size, 0, size, size, x - w / 2, y - w / 2, w, w);
};

export const drawImageAt = (ctx, name, x, y, w, h, variant) => {
  const img = variantOf(name, variant);
  if (img) ctx.drawImage(img, x, y, w, h);
};

// Fetch everything up front: a first swing or a first death must not show a
// placeholder while its sheet downloads.
let requested = false;
export const preload = () => {
  if (requested) return;
  requested = true;
  [
    ...Object.values(ACTORS).flatMap((set) => Object.values(set).map((sheet) => sheet.name)),
    ...Object.values(PROPS).map((p) => p.name),
    'buildings/house', 'buildings/monastery', 'fx/dust', 'fx/explosion', 'fx/fire',
    ...[1, 2, 3, 4].map((n) => 'clouds/' + n),
    ...['01', '02', '04', '05', '07', '08', '10', '11', '14', '15'].map((n) => 'deco/' + n),
  ].forEach((name) => image(name));
};

// ---- Sprites painted in code ------------------------------------------------

export const glow = (rgb) => baked(`glow:${rgb}`, 128, 128, (ctx) => {
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `rgba(${rgb},1)`);
  g.addColorStop(0.35, `rgba(${rgb},0.45)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
});

export const drawGlow = (ctx, rgb, x, y, w, h = w, alpha = 1) => {
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.drawImage(glow(rgb), x - w / 2, y - h / 2, w, h);
  ctx.globalAlpha = 1;
};

export const shadow = () => baked('shadow', 64, 32, (ctx) => {
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, 'rgba(8,12,30,0.55)');
  g.addColorStop(0.65, 'rgba(8,12,30,0.38)');
  g.addColorStop(1, 'rgba(8,12,30,0)');
  ctx.scale(1, 0.5);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
});

const INK = '#1b1c30';

const shape = (ctx, fill, points) => {
  ctx.beginPath();
  points(ctx);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
};

const block = (ctx, fill, x, y, w, h) => shape(ctx, fill, (c) => c.rect(x, y, w, h));

// Two oak posts and a crossbeam; the bell hangs from it and is drawn apart so
// it can swing.
export const bellFrame = () => baked('bellFrame', 80, 92, (ctx) => {
  block(ctx, '#7a4f38', 8, 18, 11, 70);
  block(ctx, '#7a4f38', 61, 18, 11, 70);
  ctx.fillStyle = '#a8724a';
  ctx.fillRect(10, 20, 3, 66);
  ctx.fillRect(63, 20, 3, 66);
  block(ctx, '#6f8f96', 3, 82, 21, 9);
  block(ctx, '#6f8f96', 56, 82, 21, 9);
  block(ctx, '#8a5a3f', 2, 10, 76, 13);
  ctx.fillStyle = '#c08a58';
  ctx.fillRect(5, 12, 70, 3);
  shape(ctx, '#4b6d8c', (c) => { c.moveTo(2, 10); c.lineTo(40, 1); c.lineTo(78, 10); });
});

// Pivot at (28, 2). Every bell is the same bell: only its voice differs.
export const bellBody = () => baked('bellBody', 56, 56, (ctx) => {
  block(ctx, '#5a3a2e', 24, 2, 8, 9);
  ctx.beginPath();
  ctx.arc(28, 46, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#8c5a2b';
  ctx.fill();
  ctx.stroke();
  const body = (c) => {
    c.moveTo(19, 11);
    c.quadraticCurveTo(28, 5, 37, 11);
    c.quadraticCurveTo(41, 30, 50, 39);
    c.lineTo(51, 45);
    c.lineTo(5, 45);
    c.lineTo(6, 39);
    c.quadraticCurveTo(15, 30, 19, 11);
  };
  shape(ctx, '#d99a3e', body);
  ctx.save();
  ctx.beginPath();
  body(ctx);
  ctx.clip();
  ctx.fillStyle = '#a5662b';
  ctx.fillRect(35, 0, 22, 56);
  ctx.fillStyle = '#ffd57a';
  ctx.fillRect(17, 12, 6, 30);
  ctx.fillStyle = '#fff1bd';
  ctx.fillRect(19, 16, 3, 9);
  ctx.fillStyle = '#7d4a24';
  ctx.fillRect(0, 36, 56, 3);
  ctx.restore();
  ctx.beginPath();
  body(ctx);
  ctx.closePath();
  ctx.stroke();
});

// A wide fire bowl on a ring of stones; cold, it still shows its wood.
export const brazier = () => baked('brazier', 80, 64, (ctx) => {
  block(ctx, '#8aa7a6', 14, 52, 52, 10);
  block(ctx, '#557780', 31, 36, 18, 20);
  shape(ctx, '#a5662b', (c) => { c.moveTo(12, 22); c.lineTo(68, 22); c.quadraticCurveTo(62, 42, 40, 42); c.quadraticCurveTo(18, 42, 12, 22); });
  block(ctx, '#d99a3e', 8, 18, 64, 8);
  shape(ctx, '#5a3a2e', (c) => { c.moveTo(19, 18); c.lineTo(26, 7); c.lineTo(58, 16); c.lineTo(56, 18); });
  shape(ctx, '#7a4f38', (c) => { c.moveTo(61, 18); c.lineTo(52, 6); c.lineTo(23, 16); c.lineTo(25, 18); });
  ctx.fillStyle = '#ff8a3d';
  ctx.fillRect(36, 13, 6, 3);
});

export const standingStone = () => baked('stone', 48, 62, (ctx) => {
  const body = (c) => { c.moveTo(7, 56); c.lineTo(9, 18); c.quadraticCurveTo(24, -3, 39, 18); c.lineTo(41, 56); };
  shape(ctx, '#7fa6a8', body);
  ctx.fillStyle = '#5d8187';
  ctx.fillRect(30, 16, 8, 39);
  ctx.fillStyle = '#a9d0c8';
  ctx.fillRect(12, 17, 4, 34);
  ctx.fillStyle = '#35505c';
  [[18, 22, 14], [16, 31, 17], [19, 40, 12]].forEach(([x, y, w]) => ctx.fillRect(x, y, w, 3));
  block(ctx, '#5d8187', 3, 53, 42, 7);
});

export const crystalHeart = () => baked('heart', 36, 36, (ctx) => {
  const heart = (c) => {
    c.moveTo(18, 33);
    c.lineTo(3, 17);
    c.lineTo(3, 8);
    c.lineTo(9, 3);
    c.lineTo(15, 4);
    c.lineTo(18, 9);
    c.lineTo(21, 4);
    c.lineTo(27, 3);
    c.lineTo(33, 8);
    c.lineTo(33, 17);
  };
  shape(ctx, '#ef4f6e', heart);
  ctx.fillStyle = '#ff9fae';
  ctx.fillRect(8, 8, 6, 7);
  ctx.fillStyle = '#b32c58';
  ctx.fillRect(22, 18, 8, 5);
});
