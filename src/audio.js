// The game's ears. Every export is a silent no-op until ensureAudio() runs, so
// modules that sing stay importable (and testable) headless.
import { createEngine } from './audio-engine.js';

const tonic = Math.floor(Math.random() * 12);
const SFX = ['sword', 'hitEnemy', 'hurt', 'doorOpen', 'victory', 'enemyDie', 'dodge', 'shoot', 'deflect',
  'mend', 'heal', 'shrine', 'vessel', 'wrongBell', 'lift', 'step', 'ui', 'uiBack', 'roar'];

let ctx = null;
let engine = null;
let paused = false;
let volumes = {};
let music = null;

// A suspended context keeps its clock still: anything scheduled would burst on resume.
const live = () => (paused ? null : engine);

export const ensureAudio = () => {
  if (!ctx) {
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Context) return;
    ctx = new Context();
    engine = createEngine(ctx, { tonic, volumes });
    if (music) engine.setMusic(music);
    setInterval(engine.tick, 25);
  }
  if (paused) ctx.suspend();
  else ctx.resume();
};

export const setVolumes = (next) => {
  volumes = { ...volumes, ...next };
  engine?.setVolumes(next);
};

export const setPaused = (value) => {
  paused = value;
  if (paused) ctx?.suspend();
  else ctx?.resume();
};

export const singInterval = (semitones, root, voice, gain, pan = 0, delay = 0) =>
  live()?.singInterval(semitones, root, voice, gain, pan, delay);

// Cuts what is sounding or waiting to sound: one voice's leaps, or every one.
export const hush = (voice) => engine?.hush(voice);

export const setMusic = (next) => {
  music = next;
  engine?.setMusic(next);
};

// Menus must answer while the game's own clock is stopped, so they get a second
// context, built the first time a menu speaks over a paused game.
let uiCtx = null;
let uiEngine = null;
const menuVoice = () => {
  if (!paused || !ctx) return live();
  if (!uiCtx) {
    uiCtx = new ctx.constructor();
    uiEngine = createEngine(uiCtx, { tonic, volumes });
  }
  uiEngine.setVolumes({ master: volumes.master, sfx: volumes.sfx });
  uiCtx.resume();
  return uiEngine;
};

export const sfx = Object.fromEntries(SFX.map((name) => [name, name.startsWith('ui')
  ? () => menuVoice()?.sfx[name]()
  : (pan) => live()?.sfx[name](pan)]));
