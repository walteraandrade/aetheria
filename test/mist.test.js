import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLiftTracker, liftRadius, LIFT_TIME } from '../src/mist.js';

test('the wave starts at nothing and covers the farthest point after 2.5 s', () => {
  assert.equal(LIFT_TIME, 2.5);
  assert.equal(liftRadius(0, 1000), 0);
  assert.equal(liftRadius(LIFT_TIME, 1000), 1000);
  assert.equal(liftRadius(9, 1000), 1000);
  assert.ok(liftRadius(1, 1000) > liftRadius(0.5, 1000));
});

test('zones already lifted on arrival do not flood again; new ones do, once', () => {
  const tracker = createLiftTracker(['a', 'b', 'c']);
  let s = tracker.step(new Set(['a']), 0.1, { x: 0, y: 0 });
  assert.deepEqual([s.misted, s.lifting], [['b', 'c'], []]);
  s = tracker.step(new Set(['a', 'b']), 0.1, { x: 5, y: 6 });
  assert.deepEqual(s.misted, ['c']);
  assert.deepEqual(s.lifting.map((l) => [l.id, l.x, l.y]), [['b', 5, 6]]);
  for (let i = 0; i < 40; i++) s = tracker.step(new Set(['a', 'b']), 0.1, { x: 9, y: 9 });
  assert.deepEqual([s.misted, s.lifting], [['c'], []]);
});

test('a world without lifted state is shown in full colour', () => {
  assert.deepEqual(createLiftTracker(['a']).step(undefined, 0.1, { x: 0, y: 0 }).misted, []);
});
