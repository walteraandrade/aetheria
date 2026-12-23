import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as audio from '../src/audio.js';
import { VOICES } from '../src/audio-voices.js';

const SFX = ['sword', 'hitEnemy', 'hurt', 'doorOpen', 'victory', 'enemyDie', 'dodge', 'shoot', 'deflect',
  'mend', 'heal', 'shrine', 'vessel', 'wrongBell', 'lift', 'step', 'ui', 'uiBack', 'roar'];

const made = [];
const contexts = [];
const param = () => ({
  value: 0,
  setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {},
});
const node = (kind) => {
  const n = {
    kind,
    connect: (to) => to,
    disconnect() { n.released = true; },
    start() { n.started = true; },
    stop(t) { n.stopAt = t; },
    gain: param(), frequency: param(), detune: param(), Q: param(), pan: param(),
    threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(),
    setPeriodicWave() {},
  };
  made.push(n);
  return n;
};
class FakeContext {
  constructor() { this.currentTime = 0; this.sampleRate = 8000; this.state = 'running'; contexts.push(this); }
  destination = node('destination');
  createGain = () => node('gain');
  createOscillator = () => node('source');
  createBufferSource = () => node('source');
  createStereoPanner = () => node('panner');
  createBiquadFilter = () => node('filter');
  createConvolver = () => node('convolver');
  createDynamicsCompressor = () => node('compressor');
  createWaveShaper = () => node('shaper');
  createPeriodicWave = () => ({});
  createBuffer = (channels, length) => {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { getChannelData: (i) => data[i] };
  };
  resume() { this.state = 'running'; }
  suspend() { this.state = 'suspended'; }
}

const playEverything = () => {
  SFX.forEach((name) => audio.sfx[name](0.5));
  Object.keys(VOICES).forEach((voice) => audio.singInterval(7, 55, voice, 0.2, -0.5, 1));
};

test('before ensureAudio every export is a silent no-op', () => {
  assert.deepEqual(Object.keys(audio.sfx).sort(), [...SFX].sort());
  playEverything();
  audio.setVolumes({ master: 0.5, music: 0.5, sfx: 0.5 });
  audio.setMusic({ zone: 'clearing', mode: 'lydian', layers: 5, danger: true, boss: true });
  audio.setPaused(false);
  audio.ensureAudio(); // no AudioContext in Node: still nothing
  assert.equal(contexts.length, 0);
});

test('pause suspends, ensureAudio does not undo it, and nothing queues up meanwhile', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  globalThis.AudioContext = FakeContext;
  audio.setPaused(true);
  audio.ensureAudio();
  audio.ensureAudio();
  assert.equal(contexts.length, 1);
  assert.equal(contexts[0].state, 'suspended');
  const before = made.length;
  playEverything();
  assert.equal(made.length, before);
  audio.setPaused(false);
  assert.equal(contexts[0].state, 'running');
});

test('every sound source is stopped and releases its nodes when it ends', () => {
  audio.ensureAudio();
  const before = made.length;
  playEverything();
  const fresh = made.slice(before);
  const sources = fresh.filter((n) => n.kind === 'source');
  assert.ok(sources.length > SFX.length);
  sources.forEach((s) => assert.ok(s.started && Number.isFinite(s.stopAt)));
  sources.forEach((s) => s.onended());
  assert.deepEqual(fresh.filter((n) => !n.released).map((n) => n.kind), []);
});
