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
  setTargetAtTime(v) { this.target = v; },
  setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {},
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
  SFX.filter((name) => !name.startsWith('ui')).forEach((name) => audio.sfx[name](0.5));
  audio.singInterval(7, 55, 'bell', 0.2);
  assert.equal(made.length, before);
  audio.sfx.ui();
  audio.sfx.uiBack();
  assert.equal(contexts.length, 2, 'menus speak through their own context');
  assert.equal(contexts[0].state, 'suspended');
  assert.equal(contexts[1].state, 'running');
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

test('hush cuts both notes of a leap that is still being sung, and only those', () => {
  audio.hush();
  audio.sfx.sword(0);
  const before = made.length;
  audio.singInterval(7, 55, 'mother', 0.2, 0, 0);
  const sungGains = made.slice(before).filter((n) => n.kind === 'gain');
  const silenced = () => made.filter((n) => n.kind === 'gain' && n.gain.target === 0);
  const already = silenced().length;
  audio.hush();
  const cut = silenced();
  assert.equal(cut.length - already, 2);
  assert.ok(cut.slice(-2).every((n) => sungGains.includes(n)));
  audio.hush();
  assert.equal(silenced().length, cut.length);
});

test('hushing one voice leaves the others ringing', () => {
  audio.hush();
  const start = made.length;
  audio.singInterval(7, 55, 'bell', 0.2);
  const bell = made.slice(start);
  audio.singInterval(12, 55, 'monk', 0.2);
  const monk = made.slice(start + bell.length);
  // Envelopes also fall to zero, so count what the hush itself changed.
  const cut = (nodes) => nodes.filter((n) => n.kind === 'gain' && n.gain.target === 0).length;
  const before = [cut(bell), cut(monk)];
  audio.hush('monk');
  assert.equal(cut(bell), before[0]);
  assert.equal(cut(monk), before[1] + 2);
});

test('a muted game has muted menus from their very first sound', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const fresh = await import('../src/audio.js?muted');
  fresh.setVolumes({ master: 0, music: 0, sfx: 0 });
  fresh.setPaused(true);
  fresh.ensureAudio();
  const before = made.length;
  fresh.sfx.ui();
  // The engine builds its output trim first, then the master bus.
  const [, master] = made.slice(before).filter((n) => n.kind === 'gain');
  assert.equal(master.gain.value, 0);
});
