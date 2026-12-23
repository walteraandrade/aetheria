import { TILE, SCALE as S } from './levels.js';
import { INTERVALS } from './intervals.js';
import { ZONES } from './zones.js';
import { buildFlora } from './deco.js';
import { CHUNK, createTerrain, terrainReady } from './terrain.js';
import { createLiftTracker, createMistLayer, liftRadius } from './mist.js';
import { fx, viewFor, cameraFor } from './fx.js';
import { canvas, baked } from './tileset.js';
import { buildingOver } from './buildings.js';
import {
  ACTORS, ACTOR_SCALE, drawActor, drawProp, drawStrip, drawImageAt, drawGlow, shadow,
  bellFrame, bellBody, brazier, standingStone, crystalHeart, preload,
} from './sprites.js';

const HALF = TILE / 2;
const TAU = Math.PI * 2;
const VOID = '#10202c';
const ATTACKING = new Set(['ring', 'sweep', 'bolt', 'mend']);

// Cosmetic memory, keyed by the world's own objects so a new map starts clean.
const scenes = new WeakMap();
const memos = new WeakMap();
let clock = 0;

const memo = (key, init) => {
  if (!memos.has(key)) memos.set(key, init());
  return memos.get(key);
};

const zoneFinder = (zones, cols, rows) => (c, r) => {
  const cc = Math.max(0, Math.min(cols - 1, c));
  const rr = Math.max(0, Math.min(rows - 1, r));
  return zones.find((z) => z.rects.some(([c0, r0, c1, r1]) => cc >= c0 && cc <= c1 && rr >= r0 && rr <= r1));
};

const sceneOf = (level) => {
  if (!scenes.has(level)) {
    const map = level.map;
    const cols = map[0].length;
    const rows = map.length;
    const zones = ZONES[level.id] ?? [];
    const find = zoneFinder(zones, cols, rows);
    const terrain = createTerrain(map, (c, r) => find(c, r)?.palette ?? 2);
    scenes.set(level, {
      map, cols, rows, terrain,
      zoneId: (x, y) => find(Math.floor(x / TILE), Math.floor(y / TILE))?.id,
      mist: createMistLayer(zones, cols, rows, terrain),
      lift: createLiftTracker(zones.map((z) => z.id)),
      flora: buildFlora(map),
    });
  }
  return scenes.get(level);
};

const visible = (cam, view, x, y, pad = 160) =>
  x > cam.x - pad && x < cam.x + view.vw + pad && y > cam.y - pad && y < cam.y + view.vh + pad * 1.6;

const eachChunk = (cam, view, fn) => {
  for (let cy = Math.floor(cam.y / CHUNK); cy * CHUNK < cam.y + view.vh; cy++) {
    for (let cx = Math.floor(cam.x / CHUNK); cx * CHUNK < cam.x + view.vw; cx++) fn(cx, cy);
  }
};

// Chunks are placed on whole device pixels: a fractional edge shows as a seam.
const drawChunk = (ctx, cv, cx, cy) => {
  const m = ctx.getTransform();
  const x = Math.round(cx * CHUNK * m.a + m.e);
  const y = Math.round(cy * CHUNK * m.d + m.f);
  const w = Math.round((cx + 1) * CHUNK * m.a + m.e) - x;
  const h = Math.round((cy + 1) * CHUNK * m.d + m.f) - y;
  ctx.drawImage(cv, (x - m.e) / m.a, (y - m.f) / m.d, w / m.a, h / m.d);
};

const drawGround = (ctx, scene, cam, view, state) => {
  eachChunk(cam, view, (cx, cy) => {
    drawChunk(ctx, scene.terrain(cx, cy), cx, cy);
    const misted = scene.mist(cx, cy, state.misted);
    if (misted) drawChunk(ctx, misted, cx, cy);
  });
  // A lifting zone keeps its mist only outside the wave.
  for (const wave of state.lifting) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(cam.x, cam.y, view.vw, view.vh);
    ctx.arc(wave.x, wave.y, wave.r, 0, TAU);
    ctx.clip('evenodd');
    eachChunk(cam, view, (cx, cy) => {
      const misted = scene.mist(cx, cy, [wave.id]);
      if (misted) drawChunk(ctx, misted, cx, cy);
    });
    ctx.restore();
  }
};

const drawWave = (ctx, wave) => {
  const fade = 1 - wave.t / 2.5;
  ctx.globalCompositeOperation = 'lighter';
  [[46 * S, 0.1], [16 * S, 0.22], [3 * S, 0.8]].forEach(([width, alpha]) => {
    ctx.strokeStyle = `rgba(255,224,150,${alpha * fade})`;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(wave.x, wave.y, wave.r, 0, TAU);
    ctx.stroke();
  });
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * TAU + i;
    const r = wave.r - ((i * 37) % 60);
    drawGlow(ctx, '255,236,170', wave.x + Math.cos(a) * r, wave.y + Math.sin(a) * r, 16 * S, 16 * S, fade);
  }
  ctx.globalCompositeOperation = 'source-over';
};

// Banks of fog that drift over whatever is still drowned.
const drawFog = (ctx, cam, view, drownedAt) => {
  const step = 260;
  const drift = clock * 16;
  for (let j = Math.floor(cam.y / step) - 1; j * step < cam.y + view.vh + step; j++) {
    const slide = drift * (j % 2 ? 1 : 0.6) + j * 97;
    for (let i = Math.floor((cam.x - slide) / step) - 1; i * step + slide < cam.x + view.vw + step; i++) {
      const seed = Math.abs(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1;
      const x = i * step + slide + seed * 120;
      const y = j * step + seed * 190 + Math.sin(clock * 0.4 + seed * 9) * 18;
      if (!drownedAt(x, y)) continue;
      drawGlow(ctx, '190,208,240', x, y, 420 + seed * 200, 190 + seed * 90, 0.2 + seed * 0.1);
      if (seed > 0.72) {
        ctx.globalAlpha = 0.09;
        drawImageAt(ctx, 'clouds/' + (1 + Math.floor(seed * 40) % 4), x - 288, y - 128, 576, 256);
        ctx.globalAlpha = 1;
      }
    }
  }
  // Slow motes of cold light.
  for (let i = 0; i < 46; i++) {
    const x = cam.x + ((i * 211 + clock * (6 + (i % 5))) % (view.vw + 40));
    const y = cam.y + ((i * 137 + Math.sin(clock * 0.7 + i) * 24 + view.vh) % view.vh);
    if (!drownedAt(x, y)) continue;
    ctx.fillStyle = `rgba(214,230,255,${0.25 + 0.2 * Math.sin(clock * 1.7 + i)})`;
    ctx.fillRect(Math.round(x), Math.round(y), 2 * S, 2 * S);
  }
};

const drawShadow = (ctx, x, y, w) => ctx.drawImage(shadow(), x - w / 2, y - w / 4, w, w / 2);

// ---- Fixtures ---------------------------------------------------------------

const drawBell = (ctx, bell) => {
  const base = bell.y + 26;
  drawShadow(ctx, bell.x, base, 92);
  const ringing = Math.max(0, 1 - (bell.sungT ?? Infinity) / 0.9);
  if (ringing > 0) {
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, '255,200,110', bell.x, bell.y - 18, 150, 150, ringing * 0.7);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.drawImage(bellFrame(), bell.x - 40, base - 90);
  ctx.save();
  ctx.translate(bell.x, base - 68);
  ctx.rotate(Math.sin(Math.min(1, bell.sungT ?? 0) * 17) * 0.55 * ringing);
  ctx.drawImage(bellBody(), -28, -2);
  ctx.restore();
};

const drawCurtain = (ctx, door, alpha, rise) => {
  const cx = door.x + HALF;
  ctx.save();
  ctx.globalAlpha = alpha;
  // The body fills the whole cell, because the whole cell blocks.
  ctx.fillStyle = 'rgba(50,38,104,0.9)';
  ctx.beginPath();
  ctx.roundRect(door.x, door.y - rise, TILE, TILE, 14);
  ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const a = clock * (0.7 + (i % 3) * 0.3) + i * 0.9;
    drawGlow(ctx, i % 2 ? '130,100,240' : '110,170,255',
      cx + Math.cos(a) * 17, door.y + HALF - rise + Math.sin(a * 1.4) * 17, 44, 44, alpha * 0.5);
  }
  for (let i = 0; i < 9; i++) {
    const p = (clock * 0.45 + i * 0.371) % 1;
    drawGlow(ctx, '225,215,255', door.x + 8 + ((i * 23) % (TILE - 16)), door.y + TILE - p * (TILE + 14) - rise,
      13, 13, alpha * Math.sin(p * Math.PI));
  }
  ctx.restore();
};

// The seal's four cornerstones, inside the cell it closes.
const cornerstone = (ctx, x, y) => {
  ctx.fillStyle = '#1b1c30';
  ctx.beginPath();
  ctx.roundRect(x - 9, y - 16, 18, 28, 7);
  ctx.fill();
  ctx.fillStyle = '#7fa9ad';
  ctx.beginPath();
  ctx.roundRect(x - 6, y - 13, 12, 22, 5);
  ctx.fill();
  ctx.fillStyle = '#b4e0d8';
  ctx.fillRect(x - 4, y - 11, 3, 16);
  ctx.fillStyle = '#e4dbff';
  ctx.fillRect(x - 2, y - 6, 4, 7);
};

const sealRune = (ctx, x, y, alpha) => {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(clock * 0.5);
  ctx.strokeStyle = `rgba(226,218,255,${alpha})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i <= 3; i++) ctx.lineTo(Math.cos((i / 3) * TAU) * 17, Math.sin((i / 3) * TAU) * 17);
  ctx.stroke();
  ctx.restore();
};

const drawDoor = (ctx, door, active) => {
  const cx = door.x + HALF;
  const state = memo(door, () => ({ wasClosed: !door.open, openedAt: null }));
  if (state.wasClosed && door.open) state.openedAt = clock;
  state.wasClosed = !door.open;
  const [l, r, t, b] = [door.x + 5, door.x + TILE - 5, door.y + 8, door.y + TILE - 8];
  if (!door.open) {
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, '130,110,230', cx, door.y + HALF, 170, 170, active ? 0.65 + 0.2 * Math.sin(clock * 5) : 0.38);
    ctx.globalCompositeOperation = 'source-over';
  }
  cornerstone(ctx, l, t);
  cornerstone(ctx, r, t);
  if (!door.open) {
    drawCurtain(ctx, door, 1, 0);
    sealRune(ctx, cx, door.y + HALF, 0.55 + 0.25 * Math.sin(clock * 3));
    cornerstone(ctx, l, t);
    cornerstone(ctx, r, t);
  } else if (state.openedAt !== null && clock - state.openedAt < 0.9) {
    const k = (clock - state.openedAt) / 0.9;
    drawCurtain(ctx, door, 1 - k, k * 34);
  }
  cornerstone(ctx, l, b);
  cornerstone(ctx, r, b);
  if (door.open) return;
  const count = door.song?.length ?? 0;
  for (let i = 0; i < count; i++) {
    const x = cx + (i - (count - 1) / 2) * 26;
    const y = door.y - 40 + Math.sin(clock * 2 + i) * 2;
    const lit = i < door.step;
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, lit ? '255,214,120' : '140,120,240', x, y, 50, 50, lit ? 0.95 : 0.55);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#1b1c30';
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, TAU);
    ctx.fill();
    ctx.fillStyle = lit ? '#ffe39a' : '#8578c8';
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = lit ? '#ffffff' : '#c7bcff';
    ctx.fillRect(x - 4, y - 4, 4, 4);
  }
};

const flame = (ctx, x, y, t) => {
  [['#ff7a3d', 17, 34], ['#ffb347', 12, 25], ['#fff1b0', 6, 14]].forEach(([color, w, h], i) => {
    const lick = Math.sin(t * (9 + i * 2) + i) * 3;
    const tall = h * (0.9 + 0.14 * Math.sin(t * 13 + i * 2));
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.quadraticCurveTo(x - w * 0.9, y - tall * 0.55, x + lick, y - tall);
    ctx.quadraticCurveTo(x + w * 0.9, y - tall * 0.5, x + w, y);
    ctx.quadraticCurveTo(x, y + w * 0.45, x - w, y);
    ctx.fill();
  });
};

const drawShrine = (ctx, shrine) => {
  const base = shrine.y + 22;
  drawShadow(ctx, shrine.x, base, 74);
  ctx.drawImage(brazier(), shrine.x - 40, base - 52);
  if (!shrine.lit) return;
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, '255,150,60', shrine.x, base - 44, 96, 96, 0.7);
  ctx.globalCompositeOperation = 'source-over';
  flame(ctx, shrine.x, base - 36, clock);
  for (let i = 0; i < 3; i++) {
    const p = (clock * 0.7 + i / 3) % 1;
    drawStrip(ctx, 'fx/fire', Math.floor(p * 8), 64, shrine.x + (i - 1) * 9, base - 62 - p * 26, 56);
  }
};

const drawVessel = (ctx, vessel) => {
  const float = Math.sin(clock * 2.4 + vessel.x) * 5;
  drawShadow(ctx, vessel.x, vessel.y + 22, 42 - float);
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, '255,90,130', vessel.x, vessel.y - 6 + float, 110, 110, 0.55 + 0.15 * Math.sin(clock * 4));
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(crystalHeart(), vessel.x - 18, vessel.y - 24 + float);
};

const drawStone = (ctx, stone) => {
  drawShadow(ctx, stone.x, stone.y + 22, 62);
  ctx.drawImage(standingStone(), stone.x - 24, stone.y - 36);
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, '110,230,240', stone.x, stone.y - 8, 70, 80, stone.near ? 0.6 + 0.2 * Math.sin(clock * 5) : 0.12);
  ctx.globalCompositeOperation = 'source-over';
};

const drawBuilding = (ctx, portal, build, player, variant) => {
  const w = build.w * build.scale;
  const h = build.h * build.scale;
  const x = portal.x + HALF;
  const foot = portal.y + TILE - 6;
  const top = foot - build.foot * build.scale;
  // Step behind it and it thins, so the player is never lost.
  const behind = player.y < portal.y + 10 && player.y > top - 20 && Math.abs(player.x - x) < w / 2 + 16;
  ctx.globalAlpha = behind ? 0.4 : 1;
  drawShadow(ctx, x, foot - 6, w * 1.15);
  drawImageAt(ctx, build.name, x - w / 2, top, w, h, portal.sealed ? 'rgba(14,10,40,0.66)' : variant);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'lighter';
  if (portal.sealed) {
    for (let i = 0; i < 5; i++) {
      drawGlow(ctx, '130,90,220', x + Math.sin(clock * 1.4 + i * 2.1) * 22, foot - 16 - i * 9, 66, 34, 0.45);
    }
  } else {
    drawGlow(ctx, '255,205,120', x, foot - 24, 64, 72, 0.45 + 0.12 * Math.sin(clock * 3));
  }
  ctx.globalCompositeOperation = 'source-over';
};

// The way out of an interior: light on the floor, nothing solid.
const drawExit = (ctx, portal) => {
  const x = portal.x + HALF;
  const y = portal.y + HALF;
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, portal.sealed ? '110,80,190' : '255,214,140', x, y, 160, 130, 0.65 + 0.12 * Math.sin(clock * 3));
  if (!portal.sealed) {
    for (let i = 0; i < 12; i++) {
      const p = (clock * 0.45 + i * 0.29) % 1;
      drawGlow(ctx, '255,236,180', x + ((i * 19) % 56) - 28, y + 24 - p * 70, 12, 12, 1 - p);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
};

// ---- Creatures --------------------------------------------------------------

const facing = (m, x, dx) => {
  if (dx > 0.05) m.flip = false;
  else if (dx < -0.05) m.flip = true;
  m.moving = m.x !== undefined && Math.abs(x - m.x) > 0.05;
};

const drawEnemy = (ctx, e, player) => {
  const m = memo(e, () => ({ flip: false, seenAlive: false, diedAt: null, since: 0, state: null }));
  const sheets = ACTORS[e.kind] ?? ACTORS.grunt;
  const scale = ACTOR_SCALE[e.kind] ?? 1;
  const feet = e.y + e.h / 2 + 4;
  const girth = 62 * scale;

  if (e.dead) {
    if (!m.seenAlive) return;
    m.diedAt ??= clock;
    const k = (clock - m.diedAt) / 0.8;
    if (k >= 1) return;
    // Death dissolve: the body burns white and comes apart upward.
    ctx.globalAlpha = 1 - k;
    drawActor(ctx, sheets.idle, 0, e.x, feet - k * 36, { scale, flip: m.flip, variant: '#d9ccff', squash: 1 + k * 0.5 });
    ctx.globalAlpha = 1;
    for (let i = 0; i < 14; i++) {
      drawGlow(ctx, '200,180,255', e.x + Math.sin(i * 7) * 30 * scale, feet - 30 - k * (30 + (i * 13) % 70), 14, 14, 1 - k);
    }
    return;
  }
  m.seenAlive = true;
  m.diedAt = null;
  if (m.state !== e.state) {
    m.state = e.state;
    m.since = clock;
  }

  const moved = m.x === undefined ? 0 : Math.hypot(e.x - m.x, e.y - m.y);
  facing(m, e.x, e.state === 'dash' ? e.dx : (player.x - e.x) / 100);
  m.x = e.x;
  m.y = e.y;

  const singing = e.state === 'sing';
  const winded = e.state === 'recover';
  drawShadow(ctx, e.x, feet - 2, girth * 1.3);

  if (e.kind === 'mother') {
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, '150,80,230', e.x, e.y - 30, 330, 300, 0.5 + 0.15 * Math.sin(clock * 2));
    for (let i = 0; i < 10; i++) {
      const a = clock * 0.8 + (i / 10) * TAU;
      drawGlow(ctx, '190,140,255', e.x + Math.cos(a) * 92, e.y - 20 + Math.sin(a) * 44, 26, 26, 0.9);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // The telegraph: one look for every song. The ear decides what it means.
  if (singing) {
    const beat = (clock * 1.6) % 1;
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, '255,238,205', e.x, feet - 4, girth * 2.4, girth * 1.2, 0.4 + 0.2 * Math.sin(clock * 10));
    ctx.strokeStyle = `rgba(255,242,215,${0.75 * (1 - beat)})`;
    ctx.lineWidth = 2 * S;
    ctx.beginPath();
    ctx.ellipse(e.x, feet - 2, girth * (0.5 + beat * 0.7), girth * (0.25 + beat * 0.35), 0, 0, TAU);
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
  }

  const attacking = ATTACKING.has(e.state);
  const sheet = attacking ? sheets.attack : (e.state === 'dash' || (!singing && !winded && moved > 0.05)) ? sheets.run : sheets.idle;
  const time = attacking ? clock - m.since : clock * (e.state === 'dash' ? 1.6 : winded ? 0.45 : 1) + (e.x % 7) / 7;
  const opts = {
    scale, flip: m.flip, once: attacking,
    squash: winded ? 0.93 + 0.04 * Math.sin(clock * 9) : singing ? 1 + 0.035 * Math.sin(clock * 12) : 1,
  };

  if (e.state === 'dash') {
    for (let i = 3; i > 0; i--) {
      ctx.globalAlpha = 0.34 - i * 0.08;
      drawActor(ctx, sheet, time - i * 0.04, e.x - e.dx * i * 34, feet - e.dy * i * 34, { ...opts, variant: '#ffb08a' });
    }
    ctx.globalAlpha = 1;
  }
  if (!drawActor(ctx, sheet, time, e.x, feet, opts)) {
    ctx.fillStyle = '#d05a5a';
    ctx.fillRect(e.x - e.w / 2, e.y - e.h / 2, e.w, e.h);
  }
  const overlay = e.flash > 0 ? ['#ffffff', Math.min(1, e.flash * 6)]
    : winded ? ['#4f74d8', 0.34]
      : singing ? ['#fff3d0', 0.09 + 0.09 * Math.sin(clock * 10)] : null;
  if (overlay) {
    ctx.globalAlpha = Math.max(0, overlay[1]);
    drawActor(ctx, sheet, time, e.x, feet, { ...opts, variant: overlay[0] });
    ctx.globalAlpha = 1;
  }
};

const note = (ctx, x, y, size, color) => {
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = size * 0.22;
  ctx.beginPath();
  ctx.ellipse(x, y, size * 0.48, size * 0.35, -0.4, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + size * 0.38, y - size * 0.05);
  ctx.lineTo(x + size * 0.38, y - size * 1.25);
  ctx.quadraticCurveTo(x + size * 1.05, y - size * 0.95, x + size * 0.85, y - size * 0.45);
  ctx.stroke();
};

const headHeight = (e) => (e.kind === 'mother' ? 150 : e.kind === 'boss' ? 124 : 88);

// Two dots, as far apart as the two notes. It shows, it never names. Kept inside
// the view, because a far door can still be heard.
const drawLeap = (ctx, song, sungT, at, top, frame) => {
  const leap = sungT < song.length ? INTERVALS[song[Math.floor(sungT)]]?.semitones : null;
  if (leap == null) return;
  const x = Math.max(frame.x + 30, Math.min(frame.x + frame.w - 30, at));
  const base = Math.max(frame.y + 14 + leap * 5, Math.min(frame.y + frame.h - 20, top));
  [[x - 11, base], [x + 11, base - leap * 5]].forEach(([cx, cy]) => {
    ctx.fillStyle = '#1b1c30';
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, TAU);
    ctx.fill();
  });
};

// What floats over a creature: its song, its wounds, its weariness.
const drawCrown = (ctx, e, seeLeap, frame) => {
  if (e.dead) return;
  const top = e.y + e.h / 2 + 4 - headHeight(e);
  if (e.state === 'sing') {
    for (let i = 0; i < 3; i++) {
      const p = (clock * 0.9 + i / 3) % 1;
      ctx.globalAlpha = Math.sin(p * Math.PI);
      const x = e.x + (i % 2 ? 36 : -36) + Math.sin(clock * 3 + i * 2) * 7;
      note(ctx, x + 2, top + 16 - p * 36, 14, '#1b1c30');
      note(ctx, x, top + 14 - p * 36, 14, '#fff5dc');
    }
    ctx.globalAlpha = 1;
    if (seeLeap) drawLeap(ctx, e.song ?? [], e.songT ?? 0, e.x, top - 14, frame);
  }
  if (e.state === 'recover') {
    for (let i = 0; i < 3; i++) {
      const a = clock * 4 + (i / 3) * TAU;
      ctx.fillStyle = '#bcd4ff';
      ctx.fillRect(Math.round(e.x + Math.cos(a) * 22) - 3, Math.round(top + 14 + Math.sin(a) * 7) - 3, 6, 6);
    }
  }
  if (!e.boss && e.kind !== 'mother' && e.hp < e.hpMax) {
    for (let i = 0; i < e.hpMax; i++) {
      const x = e.x + (i - e.hpMax / 2) * 14 + 2;
      ctx.fillStyle = '#1b1c30';
      ctx.fillRect(x - 2, top + 20, 14, 9);
      ctx.fillStyle = i < e.hp ? '#ff6b6b' : '#4a4560';
      ctx.fillRect(x, top + 22, 10, 5);
    }
  }
};

const drawHero = (ctx, p) => {
  const m = memo(p, () => ({ flip: false }));
  if (p.fx > 0.01) m.flip = false;
  else if (p.fx < -0.01) m.flip = true;
  const moved = m.x === undefined ? 0 : Math.hypot(p.x - m.x, p.y - m.y);
  const moving = p.moving ?? moved > 0.1;
  m.x = p.x;
  m.y = p.y;
  const feet = p.y + p.h / 2 + 4;
  const attacking = p.swordCd > 0.02;
  const rolling = p.dodge > 0;
  const sheet = attacking ? ACTORS.hero.attack : (moving || rolling) ? ACTORS.hero.run : ACTORS.hero.idle;
  const time = attacking ? 0.35 - p.swordCd : clock * (rolling ? 2 : 1);
  const opts = { flip: m.flip, once: attacking, squash: rolling ? 0.84 : 1 };
  drawShadow(ctx, p.x, feet - 2, 78);
  if (rolling) {
    for (let i = 3; i > 0; i--) {
      ctx.globalAlpha = 0.4 - i * 0.09;
      drawActor(ctx, sheet, time - i * 0.05, p.x - p.fx * i * 26, feet - p.fy * i * 26, { ...opts, variant: '#9fd8ff' });
    }
    ctx.globalAlpha = 1;
  }
  ctx.globalAlpha = p.inv > 0 && Math.floor(p.inv * 12) % 2 === 0 ? 0.4 : 1;
  if (!drawActor(ctx, sheet, time, p.x, feet, opts)) {
    ctx.fillStyle = '#e0b45c';
    ctx.fillRect(p.x - p.w / 2, p.y - p.h / 2, p.w, p.h);
  }
  ctx.globalAlpha = 1;
};

// ---- Hazards ----------------------------------------------------------------

// The ring is the hitbox made visible: drawn exactly at e.ring.
const drawRing = (ctx, e) => {
  if (e.dead || !(e.ring > 0)) return;
  const closing = e.state === 'sweep';
  const rgb = closing ? '255,184,70' : '255,86,96';
  const stroke = (style, width) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.ring, 0, TAU);
    ctx.stroke();
  };
  stroke(`rgba(${rgb},0.20)`, 14 * S);
  stroke('rgba(30,12,36,0.7)', 7 * S);
  stroke(`rgb(${rgb})`, 4.5 * S);
  stroke('#fff4e0', 1.5 * S);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU + clock * (closing ? -2 : 2);
    drawGlow(ctx, rgb, e.x + Math.cos(a) * e.ring, e.y + Math.sin(a) * e.ring, 13 * S, 13 * S);
  }
};

const drawBolt = (ctx, b) => {
  const rgb = b.returned ? '90,240,255' : '255,80,150';
  const r = b.r ?? 8 * S;
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 7; i >= 1; i--) {
    drawGlow(ctx, rgb, b.x - b.vx * i * 0.022, b.y - b.vy * i * 0.022, r * (3.4 - i * 0.3), r * (3.4 - i * 0.3), 0.75 - i * 0.08);
  }
  drawGlow(ctx, rgb, b.x, b.y, r * 6, r * 6, 0.9);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#1b1c30';
  ctx.beginPath();
  ctx.arc(b.x, b.y, r * 1.05, 0, TAU);
  ctx.fill();
  ctx.fillStyle = `rgb(${rgb})`;
  ctx.beginPath();
  ctx.arc(b.x, b.y, r * 0.85, 0, TAU);
  ctx.fill();
  note(ctx, b.x - r * 0.12, b.y + r * 0.25, r * 0.95, '#ffffff');
};

const drawParticle = (ctx, p) => {
  const k = p.age / p.life;
  if (p.kind === 'dust') {
    ctx.globalAlpha = 0.75 * (1 - k);
    drawStrip(ctx, 'fx/dust', Math.floor(k * 8), 64, p.x, p.y, p.size);
  } else if (p.kind === 'explosion') {
    drawStrip(ctx, 'fx/explosion', Math.floor(k * 8), 192, p.x, p.y, p.size * 2);
  } else if (p.kind === 'impact') {
    drawStrip(ctx, 'fx/fire', Math.floor(k * 8), 64, p.x, p.y - 8 * S, p.size);
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, '255,240,200', p.x, p.y, p.size * 1.4, p.size * 1.4, 1 - k);
  } else if (p.kind === 'ringlet') {
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = '#fff3d0';
    ctx.lineWidth = 3 * S * (1 - k) + 1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.3 + k), 0, TAU);
    ctx.stroke();
  } else if (p.kind === 'arc') {
    // A crescent sweeping across the facing direction.
    const span = 2.3;
    const from = p.angle - span / 2 + Math.max(0, k - 0.45) * span;
    const to = p.angle - span / 2 + Math.min(1, k * 1.9) * span;
    ctx.globalAlpha = 1 - k * 0.7;
    ctx.fillStyle = '#f4fbff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * 1.45, from, to);
    ctx.arc(p.x - Math.cos(p.angle) * 10, p.y - Math.sin(p.angle) * 10, p.size * 1.05, to, from, true);
    ctx.fill();
  } else {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = p.color;
    const size = p.size * (1 - k * 0.6);
    ctx.fillRect(p.x - size / 2, p.y - size / 2, size, size);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
};

// ---- Light ------------------------------------------------------------------

const vignette = () => baked('vignette', 480, 270, (ctx) => {
  ctx.scale(1, 270 / 480);
  const g = ctx.createRadialGradient(240, 240, 120, 240, 240, 340);
  g.addColorStop(0, 'rgba(8,12,34,0)');
  g.addColorStop(0.6, 'rgba(8,12,34,0.18)');
  g.addColorStop(1, 'rgba(6,8,26,0.72)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 480, 480);
});

const redEdge = () => baked('redEdge', 480, 270, (ctx) => {
  ctx.scale(1, 270 / 480);
  const g = ctx.createRadialGradient(240, 240, 150, 240, 240, 330);
  g.addColorStop(0, 'rgba(220,40,60,0)');
  g.addColorStop(1, 'rgba(220,40,60,1)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 480, 480);
});

// ---- Frame ------------------------------------------------------------------

export const draw = (ctx, world, { dt = 1 / 60, seeLeap = false, shake = 1, flash = true } = {}) => {
  const { game, level, bells, doors, deco = [], portals = [], shrines = [], vessels = [], stones = [] } = world;
  const cv = ctx.canvas;
  preload();
  clock += dt;
  fx.update(dt);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = VOID;
  ctx.fillRect(0, 0, cv.width, cv.height);
  const p = game.player;
  if (!p || !terrainReady()) return;

  const scene = sceneOf(level);
  const view = viewFor(cv.width, cv.height);
  const base = cameraFor(p, fx.lookAhead(p, dt), view, { w: scene.cols * TILE, h: scene.rows * TILE });
  const jolt = fx.shakeOffset(shake);
  // Snapped to device pixels so chunk edges never show a seam.
  const snap = (v) => Math.round(v * view.scale) / view.scale;
  const cam = { x: snap(base.x + jolt.x), y: snap(base.y + jolt.y) };

  const lift = scene.lift.step(game.lifted, dt, p);
  const reach = Math.hypot(view.vw, view.vh);
  const state = {
    misted: lift.misted,
    lifting: lift.lifting.map((w) => ({ ...w, r: liftRadius(w.t, reach) })),
  };
  const drownedAt = (x, y) => {
    const zone = scene.zoneId(x, y);
    if (state.misted.includes(zone)) return true;
    return state.lifting.some((w) => w.id === zone && Math.hypot(x - w.x, y - w.y) > w.r);
  };
  const variant = (x, y) => (drownedAt(x, y) ? 'drowned' : undefined);

  ctx.save();
  ctx.beginPath();
  ctx.rect(view.ox, view.oy, view.vw * view.scale, view.vh * view.scale);
  ctx.clip();
  ctx.translate(view.ox, view.oy);
  ctx.scale(view.scale, view.scale);
  ctx.translate(-cam.x, -cam.y);
  ctx.imageSmoothingEnabled = false;

  drawGround(ctx, scene, cam, view, state);

  for (const d of deco) {
    if (visible(cam, view, d.x, d.y, TILE)) {
      drawImageAt(ctx, 'deco/' + d.key, d.x - d.size / 2, d.y - d.size / 2, d.size, d.size, variant(d.x, d.y));
    }
  }
  for (const f of scene.flora) {
    if (!visible(cam, view, f.x, f.y, 130)) continue;
    drawProp(ctx, f.key, f.x, f.y, clock + f.phase, f.scale, variant(f.x, f.y));
  }

  ctx.imageSmoothingEnabled = true;
  drawFog(ctx, cam, view, drownedAt);
  state.lifting.forEach((w) => drawWave(ctx, w));

  // Warm pools: under the player, and around every waking shrine.
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, '255,208,140', p.x, p.y - 12, 420, 380, 0.17);
  shrines.forEach((s) => {
    if (s.lit) drawGlow(ctx, '255,160,70', s.x, s.y, 460, 380, 0.3 + 0.03 * Math.sin(clock * 9));
  });
  ctx.globalCompositeOperation = 'source-over';

  // Songs rippling across the ground: thin and faint, never mistaken for a blast.
  for (const r of game.ripples) {
    ctx.strokeStyle = r.color;
    ctx.globalAlpha = Math.max(0, 1 - r.r / r.max) * 0.6;
    ctx.lineWidth = 2 * S;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  ctx.imageSmoothingEnabled = false;
  const things = [];
  const put = (y, paint) => things.push({ y, paint });
  portals.forEach((portal) => {
    const build = buildingOver(portal);
    if (!build) drawExit(ctx, portal);
    else put(portal.y + TILE - 8, () => drawBuilding(ctx, portal, build, p, variant(portal.x, portal.y)));
  });
  doors.forEach((door) => put(door.y + HALF, () => drawDoor(ctx, door, game.activeDoor === door)));
  bells.forEach((b) => put(b.y + 20, () => drawBell(ctx, b)));
  shrines.forEach((s) => put(s.y + 14, () => drawShrine(ctx, s)));
  vessels.forEach((v) => { if (!v.taken) put(v.y + 14, () => drawVessel(ctx, v)); });
  stones.forEach((s) => put(s.y + 16, () => drawStone(ctx, s)));
  game.enemies.forEach((e) => put(e.y + e.h / 2, () => drawEnemy(ctx, e, p)));
  if (!p.hidden) put(p.y + p.h / 2, () => drawHero(ctx, p));
  things.sort((a, b) => a.y - b.y);
  things.forEach((t) => {
    if (visible(cam, view, p.x, t.y, 400)) t.paint();
  });

  ctx.imageSmoothingEnabled = true;
  game.enemies.forEach((e) => drawRing(ctx, e));
  (game.bolts ?? []).forEach((b) => drawBolt(ctx, b));
  fx.particles.forEach((q) => drawParticle(ctx, q));
  const inView = { x: cam.x, y: cam.y, w: view.vw, h: view.vh };
  game.enemies.forEach((e) => drawCrown(ctx, e, seeLeap, inView));
  if (seeLeap) {
    doors.forEach((d) => drawLeap(ctx, d.song, d.sungT ?? Infinity, d.x + HALF, d.y - 50, inView));
    bells.forEach((b) => drawLeap(ctx, [b.key], b.sungT ?? Infinity, b.x, b.y - 76, inView));
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const frame = [view.ox, view.oy, view.vw * view.scale, view.vh * view.scale];
  ctx.drawImage(vignette(), ...frame);
  // Pain stays at the edges, and only when flashes are welcome.
  if (flash && game.flash > 0) {
    ctx.globalAlpha = Math.min(0.55, game.flash * 2.2);
    ctx.drawImage(redEdge(), ...frame);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
};
