import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCALES, createScheduler, stepEvents } from '../src/audio-score.js';
import { ZONES } from '../src/zones.js';

const state = (over = {}) => ({ mode: 'dorian', tonic: 2, layers: 0, danger: false, boss: false, ...over });
const run = (s, steps = 256) => Array.from({ length: steps }, (_, i) => stepEvents(i, s)).flat();
const parts = (s) => [...new Set(run(s).map((e) => e.part))].sort();

test('every zone mode has a scale', () => {
  const modes = Object.values(ZONES).flat().map((z) => z.mode);
  modes.forEach((m) => assert.equal(SCALES[m]?.length, 7, m));
});

test('each layer adds one part and keeps the earlier ones', () => {
  const added = ['drone', 'pad', 'arp', 'bass', 'counter', 'perc'];
  added.forEach((_, layers) => assert.deepEqual(parts(state({ layers })), added.slice(0, layers + 1).sort()));
});

test('danger adds a pulse and boss adds a driving pattern', () => {
  assert.deepEqual(parts(state({ danger: true })), ['drone', 'pulse']);
  assert.deepEqual(parts(state({ boss: true })), ['drive', 'drone']);
});

test('pitched parts stay inside the zone scale', () => {
  for (const mode of Object.keys(SCALES)) {
    const s = state({ mode, layers: 5, danger: true, boss: true });
    run(s).filter((e) => e.midi !== undefined).forEach((e) =>
      assert.ok(SCALES[mode].includes((((e.midi - s.tonic) % 12) + 12) % 12), `${mode} ${e.part} ${e.midi}`));
  }
});

test('the counter melody moves by step, never leaping like a telegraph', () => {
  for (const mode of Object.keys(SCALES)) {
    const line = run(state({ mode, layers: 4 }), 2048).filter((e) => e.part === 'counter');
    line.slice(1).forEach((e, i) => assert.ok(Math.abs(e.midi - line[i].midi) <= 2, `${mode} ${line[i].midi}->${e.midi}`));
  }
});

test('the scheduler emits each step once, a lookahead ahead of the clock', () => {
  const s = createScheduler({ stepDur: 0.25, lookahead: 0.5 });
  assert.deepEqual(s.advance(10).map((e) => [e.step, e.time]), [[0, 10.05], [1, 10.3]]);
  assert.deepEqual(s.advance(10), []);
  assert.deepEqual(s.advance(10.25).map((e) => e.step), [2]);
});

test('after a stall the scheduler drops the backlog instead of bursting', () => {
  const s = createScheduler({ stepDur: 0.25, lookahead: 0.5 });
  s.advance(0);
  const late = s.advance(60);
  assert.ok(late.length <= 2);
  assert.ok(late.every((e) => e.time >= 60));
});

test('restart begins the pattern again from the downbeat', () => {
  const s = createScheduler({ stepDur: 0.25, lookahead: 0.5 });
  s.advance(0);
  s.restart();
  assert.equal(s.advance(1)[0].step, 0);
});
