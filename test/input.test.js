import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyCommand, readPad, pressed, createRepeat, glyphsFor } from '../src/input.js';

const pad = (down = [], axes = [0, 0]) => ({
  axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i) })),
});

test('keys map to the controls of the contract', () => {
  assert.equal(keyCommand(' '), 'listen');
  assert.equal(keyCommand('X'), 'strike');
  assert.equal(keyCommand('j'), 'strike');
  assert.equal(keyCommand('Shift'), 'roll');
  assert.equal(keyCommand('k'), 'roll');
  assert.equal(keyCommand('p'), 'pause');
  assert.equal(keyCommand('Escape'), 'pause');
  assert.equal(keyCommand('q'), null);
});

test('in menus keys navigate, confirm and back out', () => {
  assert.equal(keyCommand('ArrowUp', true), 'up');
  assert.equal(keyCommand('s', true), 'down');
  assert.equal(keyCommand('a', true), 'left');
  assert.equal(keyCommand('ArrowRight', true), 'right');
  assert.equal(keyCommand('Enter', true), 'confirm');
  assert.equal(keyCommand(' ', true), 'confirm');
  assert.equal(keyCommand('Escape', true), 'back');
  assert.equal(keyCommand('Backspace', true), 'back');
});

test('a drifting stick inside the deadzone is still', () => {
  assert.deepEqual(readPad(pad([], [0.12, -0.1])).stick, { x: 0, y: 0 });
});

test('a full tilt reads as one, and never more', () => {
  assert.deepEqual(readPad(pad([], [1, 0])).stick, { x: 1, y: 0 });
  const diagonal = readPad(pad([], [1, 1])).stick;
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-9);
});

test('the d-pad walks like the stick', () => {
  assert.deepEqual(readPad(pad([14])).stick, { x: -1, y: 0 });
  assert.deepEqual(readPad(pad([13])).stick, { x: 0, y: 1 });
});

test('buttons fire on the press, not while held', () => {
  const idle = readPad(pad());
  const held = readPad(pad([0, 2]));
  assert.deepEqual(pressed(idle, held).sort(), ['a', 'x']);
  assert.deepEqual(pressed(held, held), []);
});

test('no gamepad reads as nothing held', () => {
  assert.deepEqual(readPad(null), { down: [], stick: { x: 0, y: 0 } });
});

test('a held direction repeats in menus after a delay', () => {
  const repeat = createRepeat(0.4, 0.1);
  assert.equal(repeat('down', 0), true);
  assert.equal(repeat('down', 0.2), false);
  assert.equal(repeat('down', 0.25), true);
  assert.equal(repeat('down', 0.05), false);
  assert.equal(repeat('down', 0.05), true);
  assert.equal(repeat(null, 0.016), false);
  assert.equal(repeat('down', 0.016), true);
});

test('glyphs follow the last device', () => {
  assert.equal(glyphsFor('gamepad').strike, 'X');
  assert.equal(glyphsFor('keyboard').strike, 'J');
});
