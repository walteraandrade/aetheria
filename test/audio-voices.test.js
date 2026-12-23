import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VOICES, voiceSpec, voiceHarmonics, leapNotes, duckWindows } from '../src/audio-voices.js';

const NAMES = ['bell', 'door', 'scout', 'grunt', 'archer', 'monk', 'boss', 'mother'];

test('every contract voice exists and no two share a timbre', () => {
  assert.deepEqual(Object.keys(VOICES).sort(), [...NAMES].sort());
  assert.equal(new Set(NAMES.map((n) => JSON.stringify(VOICES[n]))).size, NAMES.length);
});

test('an unknown voice still sings', () => {
  assert.equal(voiceSpec('nope'), VOICES.bell);
});

test('the fundamental is the strongest partial of every voice, at every root', () => {
  for (const name of NAMES) {
    for (let midi = 48; midi <= 84; midi += 1) {
      const [dc, first, ...rest] = voiceHarmonics(name, 440 * 2 ** ((midi - 69) / 12));
      assert.equal(dc, 0);
      assert.equal(first, 1);
      assert.ok(rest.every((a) => a >= 0 && a <= 0.8), `${name} ${midi}`);
    }
  }
});

test('a leap is two notes, the first out of the way before the second, done within a second', () => {
  const [a, b] = leapNotes(55, 7, 2);
  assert.deepEqual([a.midi, b.midi], [55, 62]);
  assert.ok(a.at >= 2 && a.at < 2.05);
  assert.ok(a.at + a.dur <= b.at + 0.01);
  assert.ok(b.at + b.dur <= 3);
});

test('overlapping leaps duck as one window, and past windows are dropped', () => {
  assert.deepEqual(duckWindows([[0, 1], [5, 6], [2, 3], [2.5, 4]], 1.5), [[2, 4], [5, 6]]);
});

test('leaps a second apart keep the music down in between', () => {
  assert.deepEqual(duckWindows([[0, 1], [1.02, 2.02]], 0), [[0, 2.02]]);
});
