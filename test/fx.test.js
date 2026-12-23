import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFx, viewFor, cameraFor } from '../src/fx.js';
import { SCALE as S } from '../src/levels.js';

test('the view is 704 units tall and as wide as the window allows', () => {
  const v = viewFor(1920, 1080);
  assert.equal(v.vh, 704);
  assert.equal(Math.round(v.vw), 1252);
  assert.equal(v.ox, 0);
});

test('the view is clamped between square and 21:9, letterboxed outside it', () => {
  const tall = viewFor(600, 1200);
  assert.equal(tall.vw, 704);
  assert.ok(tall.oy > 0);
  const wide = viewFor(4000, 900);
  assert.equal(wide.vw, 704 * 21 / 9);
  assert.ok(wide.ox > 0);
});

test('look-ahead never pushes a threat at 170*S off screen', () => {
  for (const vw of [704, 1252, 1642]) {
    const view = { vw, vh: 704 };
    const player = { x: 3000, y: 3000 };
    for (const [fx, fy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const cam = cameraFor(player, { x: fx * 999, y: fy * 999 }, view, { w: 9000, h: 9000 });
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const sx = player.x + dx * 170 * S - cam.x;
        const sy = player.y + dy * 170 * S - cam.y;
        assert.ok(sx >= 0 && sx <= vw && sy >= 0 && sy <= 704, `${vw} ${fx},${fy} hides ${dx},${dy}`);
      }
    }
  }
});

test('the camera stops at the map edge and centres a map smaller than the view', () => {
  const view = { vw: 1252, vh: 704 };
  assert.deepEqual(cameraFor({ x: 10, y: 10 }, { x: 0, y: 0 }, view, { w: 3840, h: 1792 }), { x: 0, y: 0 });
  assert.deepEqual(cameraFor({ x: 10, y: 10 }, { x: 0, y: 0 }, view, { w: 960, h: 704 }), { x: -146, y: 0 });
});

test('particles live out their life and leave', () => {
  const fx = createFx();
  fx.emit('dodge', { x: 0, y: 0, fx: 1, fy: 0 });
  assert.ok(fx.particles.length > 0);
  for (let i = 0; i < 200; i++) fx.update(1 / 60);
  assert.equal(fx.particles.length, 0);
});

test('every contract event is accepted and the particle count stays bounded', () => {
  const fx = createFx();
  const types = ['hit', 'kill', 'hurt', 'swing', 'dodge', 'deflect', 'shrine', 'vessel', 'door', 'lift', 'phase', 'stone', 'unseal', 'strike'];
  for (let i = 0; i < 100; i++) {
    for (const type of types) fx.emit(type, { x: 0, y: 0, fx: 1, fy: 0, move: 'ring', zone: 'a', id: 'a', kind: 'grunt' });
  }
  assert.ok(fx.particles.length <= 600);
});

test('a hit stops time, and the stop always ends on real dt', () => {
  const fx = createFx();
  assert.equal(fx.timeScale(), 1);
  fx.emit('hit', { x: 0, y: 0 });
  assert.ok(fx.timeScale() < 1);
  for (let i = 0; i < 30; i++) fx.update(1 / 60);
  assert.equal(fx.timeScale(), 1);
});

test('shake follows the setting and dies out; reset clears everything', () => {
  const fx = createFx();
  fx.emit('hurt', { x: 0, y: 0 });
  fx.update(1 / 60);
  assert.deepEqual(fx.shakeOffset(0), { x: 0, y: 0 });
  const { x, y } = fx.shakeOffset(1);
  assert.ok(Math.hypot(x, y) > 0 && Math.hypot(x, y) <= 12 * S);
  fx.reset();
  assert.equal(fx.timeScale(), 1);
  assert.equal(fx.particles.length, 0);
  assert.deepEqual(fx.shakeOffset(1), { x: 0, y: 0 });
});
