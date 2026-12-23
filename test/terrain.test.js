import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellShape } from '../src/terrain.js';

const shape = (rows, c, r) => cellShape(rows, c, r);

test('floor cells are floor', () => {
  assert.deepEqual(shape(['...', '...', '...'], 1, 1), { type: 'floor' });
});

test('a lone wall on open ground is a thin cliff with a single-width cap', () => {
  assert.deepEqual(shape(['...', '.#.', '...'], 1, 1), { type: 'face', col: 8, thin: true });
});

test('a one-tile-thick horizontal wall keeps a grass cap and connects its ends', () => {
  const map = ['.....', '.###.', '.....'];
  assert.deepEqual([1, 2, 3].map((c) => shape(map, c, 1)), [
    { type: 'face', col: 5, thin: true },
    { type: 'face', col: 6, thin: true },
    { type: 'face', col: 7, thin: true },
  ]);
});

test('a thick plateau has a grass top over a full stone face', () => {
  const map = ['.....', '.###.', '.###.', '.....'];
  assert.deepEqual(shape(map, 1, 1), { type: 'top', col: 5, row: 3 });
  assert.deepEqual(shape(map, 2, 2), { type: 'face', col: 6, thin: false });
});

test('a one-tile-wide vertical wall uses the narrow strip', () => {
  const map = ['...', '.#.', '.#.', '.#.', '.#.', '...'];
  assert.deepEqual(shape(map, 1, 1), { type: 'top', col: 8, row: 0 });
  assert.deepEqual(shape(map, 1, 2), { type: 'top', col: 8, row: 1 });
  assert.deepEqual(shape(map, 1, 3), { type: 'top', col: 8, row: 2 });
  assert.deepEqual(shape(map, 1, 4), { type: 'face', col: 8, thin: false });
});

test('a top does not merge sideways into a lower full face', () => {
  // Left column is one cell shorter: its face sits beside a grass top.
  const map = ['.....', '.##..', '.##..', '..#..', '.....'];
  assert.deepEqual(shape(map, 2, 2), { type: 'top', col: 8, row: 2 });
});

test('off the map is solid ground, so borders never show a false edge', () => {
  assert.deepEqual(shape(['##', '##'], 0, 0), { type: 'top', col: 6, row: 1 });
  assert.deepEqual(shape(['##', '##'], -3, -3), { type: 'top', col: 6, row: 1 });
});
