// The whole synth on any BaseAudioContext, so it can be rendered offline and measured.
import { voiceSpec, voiceHarmonics, leapNotes, duckWindows } from './audio-voices.js';
import { createMusic } from './music.js';

const RAMP = 0.03;
const DUCK = 0.2;
const BUS_LEVEL = { master: 1, music: 0.75, sfx: 1 };

export const midiToFreq = (m) => 440 * 2 ** ((m - 69) / 12);

const seeded = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed / 2147483647) * 2 - 1;
};

const impulse = (ctx, seconds) => {
  const length = Math.floor(seconds * ctx.sampleRate);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  [0, 1].forEach((channel) => {
    const data = buffer.getChannelData(channel);
    const random = seeded(7 + channel);
    let low = 0;
    for (let i = 0; i < length; i += 1) {
      low += 0.35 * (random() - low);
      data[i] = low * Math.exp(-i / (ctx.sampleRate * 0.22));
    }
  });
  return buffer;
};

const softClip = () => Float32Array.from({ length: 2049 }, (_, i) => {
  const x = i / 1024 - 1;
  const over = Math.abs(x) - 0.7;
  return over <= 0 ? x : Math.sign(x) * (0.7 + 0.25 * Math.tanh(over / 0.25));
});

export const createSynth = (ctx) => {
  const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const random = seeded(1);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = random();

  const gainNode = (value, to) => {
    const g = ctx.createGain();
    g.gain.value = value;
    if (to) g.connect(to);
    return g;
  };

  // A group is one sound: its nodes are released together once every source has ended.
  const group = (out, { pan = 0, send, sendAmount = 0 } = {}) => {
    const nodes = [];
    let playing = 0;
    const keep = (n) => { nodes.push(n); return n; };
    const bus = keep(gainNode(1));
    let tail = bus;
    if (pan && ctx.createStereoPanner) {
      const p = keep(ctx.createStereoPanner());
      p.pan.value = Math.max(-1, Math.min(1, pan));
      bus.connect(p);
      tail = p;
    }
    tail.connect(out);
    if (send && sendAmount) tail.connect(keep(gainNode(sendAmount, send)));

    const source = (node, when, stop) => {
      keep(node);
      playing += 1;
      node.onended = () => {
        playing -= 1;
        if (!playing) nodes.forEach((n) => n.disconnect());
      };
      node.start(when);
      node.stop(stop);
      return node;
    };
    const gain = (value, to = bus) => keep(gainNode(value, to));
    const filter = (type, freq, q = 0.7, to = bus) => {
      const f = keep(ctx.createBiquadFilter());
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      f.connect(to);
      return f;
    };
    const osc = (type, freq, when, stop, to = bus, detune = 0) => {
      const o = ctx.createOscillator();
      if (typeof type === 'string') o.type = type;
      else o.setPeriodicWave(type);
      o.frequency.value = freq;
      o.detune.value = detune;
      o.connect(to);
      return source(o, when, stop);
    };
    const noise = (when, stop, to = bus) => {
      const n = ctx.createBufferSource();
      n.buffer = noiseBuffer;
      n.loop = true;
      n.connect(to);
      return source(n, when, stop);
    };
    // Attack to `peak`, then either decay or hold; silent about 0.1 s after `end`.
    const envelope = (when, peak, attack, end, decay, to = bus) => {
      const g = gain(0, to);
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(peak, when + attack);
      g.gain.setTargetAtTime(decay ? 0 : peak * 0.8, when + attack, decay || 0.2);
      if (end !== undefined) g.gain.setTargetAtTime(0, end, 0.03);
      return g;
    };
    return { bus, gain, filter, osc, noise, envelope };
  };

  return { ctx, group, gainNode };
};

export const createEngine = (ctx, { tonic = 0, volumes: initial = {} } = {}) => {
  const synth = createSynth(ctx);
  const { group, gainNode } = synth;

  const shaper = ctx.createWaveShaper();
  shaper.curve = softClip();
  shaper.connect(ctx.destination);
  const trim = gainNode(0.8, shaper);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.2;
  limiter.connect(trim);

  // Volumes are set at birth, not ramped to: the first sound may already be muted.
  const levelOf = (name, value = 1) => BUS_LEVEL[name] * Math.max(0, Math.min(1, value));
  const master = gainNode(levelOf('master', initial.master), limiter);
  const buses = { master };
  const reverb = (to) => {
    const c = ctx.createConvolver();
    c.buffer = impulse(ctx, 1.4);
    c.connect(to);
    return c;
  };

  buses.sfx = gainNode(levelOf('sfx', initial.sfx), master);
  const sfxIn = gainNode(1, buses.sfx);
  const sfxVerb = reverb(buses.sfx);

  buses.music = gainNode(levelOf('music', initial.music), master);
  const duck = gainNode(1, buses.music);
  const musicIn = gainNode(1, duck);
  musicIn.connect(gainNode(0.35, reverb(duck)));

  const music = createMusic(synth, { out: musicIn, tonic });

  let ducks = [];
  const duckMusic = (windows) => {
    const now = ctx.currentTime;
    const level = duck.gain;
    ducks = duckWindows(windows, now);
    level.cancelScheduledValues(now);
    level.setValueAtTime(level.value, now);
    if (!ducks.length) level.setTargetAtTime(1, now, 0.2);
    ducks.forEach(([a, b]) => {
      level.setTargetAtTime(DUCK, Math.max(a - 0.04, now), 0.025);
      level.setTargetAtTime(1, b, 0.2);
    });
  };

  const waves = new Map();
  const wave = (voice, midi) => {
    const key = `${voice}:${midi}`;
    if (!waves.has(key)) {
      const amps = Float32Array.from(voiceHarmonics(voice, midiToFreq(midi)));
      waves.set(key, ctx.createPeriodicWave(new Float32Array(amps.length), amps));
    }
    return waves.get(key);
  };

  // Leaps are scheduled ahead, so a singer that dies must be cut by hand:
  // `hush(voice)` cuts one voice, `hush()` all of them.
  let sung = [];
  const hush = (voice) => {
    const gone = (leap) => voice === undefined || leap.voice === voice;
    sung.filter(gone).forEach(({ notes }) => notes.forEach((bus) => bus.gain.setTargetAtTime(0, ctx.currentTime, 0.04)));
    sung = sung.filter((leap) => !gone(leap));
    duckMusic(sung.map((leap) => leap.window));
  };

  const singNote = (voice, { midi, at, dur }, gain, pan, rings) => {
    const spec = voiceSpec(voice);
    const freq = midiToFreq(midi);
    const g = group(sfxIn, { pan, send: sfxVerb, sendAmount: spec.send });
    // Low notes are quieter to the ear than high ones at the same amplitude.
    const peak = gain * spec.level * Math.min(1.3, Math.max(0.75, (220 / freq) ** 0.25));
    // Only a struck voice may ring past its note, and only on the second one.
    const ringing = rings && spec.decay;
    const stop = at + (ringing ? 1.2 : dur + 0.2);
    const end = ringing ? undefined : at + dur - 0.1;
    const env = g.envelope(at, peak, spec.attack, end, spec.decay);

    let into = env;
    if (spec.lowpass) {
      const [open, rest] = spec.lowpass;
      into = g.filter('lowpass', freq * open, 0.7, env);
      into.frequency.setValueAtTime(freq * open, at);
      into.frequency.setTargetAtTime(freq * rest, at, 0.07);
    }
    if (spec.growl) {
      const [rate, depth] = spec.growl;
      const am = g.gain(1 - depth, into);
      g.osc('sine', rate, at, stop, g.gain(depth, am.gain));
      into = am;
    }

    const tones = [];
    const unison = [[0, 1], ...(spec.unison ?? [])];
    const mix = g.gain(1 / Math.sqrt(unison.reduce((sum, [, amp]) => sum + amp * amp, 0)), into);
    unison.forEach(([cents, amp]) => tones.push(g.osc(wave(voice, midi), freq, at, stop, g.gain(amp, mix), cents)));
    if (spec.sub) g.osc('sine', freq / 2, at, stop, g.gain(spec.sub, env));
    if (spec.octave) tones.push(g.osc('sine', freq * 2, at, stop, g.gain(spec.octave, env), 7));
    if (spec.vibrato) {
      const [rate, cents] = spec.vibrato;
      const depth = g.gain(0, null);
      depth.gain.setValueAtTime(0, at);
      depth.gain.linearRampToValueAtTime(cents, at + 0.25);
      tones.forEach((o) => depth.connect(o.detune));
      g.osc('sine', rate, at, stop, depth);
    }
    (spec.inharmonic ?? []).forEach(([ratio, amp, decay]) => {
      g.osc('sine', freq * ratio, at, stop, g.envelope(at, peak * amp, spec.attack, end, decay));
    });
    if (spec.breath) {
      const air = g.envelope(at, peak * spec.breath, 0.12, end);
      g.noise(at, stop, g.filter('bandpass', freq * 2, 6, air));
    }
    return g.bus;
  };

  const singInterval = (semitones, root, voice, gain, pan = 0, delay = 0) => {
    const [first, second] = leapNotes(root, semitones, ctx.currentTime + delay);
    const notes = [singNote(voice, first, gain, pan, false), singNote(voice, second, gain, pan, true)];
    const window = [first.at, second.at + second.dur + 0.05];
    // A struck voice rings on for a moment past its window.
    sung = [...sung.filter((leap) => leap.window[1] + 1.2 > ctx.currentTime), { voice, notes, window }];
    duckMusic([...ducks, window]);
  };

  const shot = (pan = 0, sendAmount = 0.12) => group(sfxIn, { pan, send: sfxVerb, sendAmount });

  // One enveloped tone, optionally gliding from `freq` to `to`.
  const tone = (g, { type = 'sine', freq, to, at = 0, dur, gain, attack = 0.005, decay = dur / 3 }) => {
    const when = ctx.currentTime + at;
    const o = g.osc(type, freq, when, when + dur + 0.2, g.envelope(when, gain, attack, when + dur, decay));
    if (to) {
      o.frequency.setValueAtTime(freq, when);
      o.frequency.setTargetAtTime(to, when, dur / 3);
    }
  };

  // Filtered noise, optionally sweeping the filter from `freq` to `to`.
  const hiss = (g, { type = 'bandpass', freq, to, q = 1, at = 0, dur, gain, attack = 0.005, decay = dur / 3 }) => {
    const when = ctx.currentTime + at;
    const f = g.filter(type, freq, q, g.envelope(when, gain, attack, when + dur, decay));
    if (to) {
      f.frequency.setValueAtTime(freq, when);
      f.frequency.setTargetAtTime(to, when, dur / 3);
    }
    g.noise(when, when + dur + 0.2, f);
  };

  // Rewards are sung in the music's key; `d` counts degrees of a bright pentatonic.
  const key = (d, octave = 0) => midiToFreq(60 + tonic + 12 * (octave + Math.floor(d / 5)) + [0, 2, 4, 7, 9][d % 5]);
  const run = (g, degrees, gap, opts) => degrees.forEach((d, i) => tone(g, { freq: key(d, 1), at: i * gap, ...opts }));

  const sfx = {
    sword: () => hiss(shot(), { freq: 900, to: 4200, q: 1.6, dur: 0.11, gain: 0.45, attack: 0.02 }),
    hitEnemy: (pan) => {
      const g = shot(pan);
      hiss(g, { type: 'lowpass', freq: 2600, to: 300, dur: 0.09, gain: 0.3 });
      tone(g, { type: 'triangle', freq: 210, to: 70, dur: 0.12, gain: 0.22 });
    },
    hurt: () => {
      const g = shot();
      tone(g, { type: 'sawtooth', freq: 130, to: 45, dur: 0.3, gain: 0.2 });
      hiss(g, { type: 'lowpass', freq: 900, to: 150, dur: 0.25, gain: 0.3 });
    },
    doorOpen: (pan) => {
      const g = shot(pan, 0.4);
      hiss(g, { type: 'lowpass', freq: 180, to: 420, dur: 1.1, gain: 0.35, attack: 0.2, decay: 0.8 });
      run(g, [0, 2, 3, 5], 0.11, { type: 'triangle', dur: 0.5, gain: 0.08 });
    },
    victory: () => {
      const g = shot(0, 0.5);
      run(g, [0, 2, 3, 5, 7, 8, 10], 0.13, { type: 'triangle', dur: 0.7, gain: 0.08 });
      [0, 2, 3].forEach((d) => tone(g, { freq: key(d), at: 0.9, dur: 2.2, gain: 0.07, attack: 0.3, decay: 1.2 }));
    },
    enemyDie: (pan) => {
      const g = shot(pan, 0.4);
      hiss(g, { freq: 3200, to: 200, q: 2, dur: 0.6, gain: 0.2 });
      tone(g, { freq: 480, to: 60, dur: 0.5, gain: 0.12 });
    },
    dodge: () => hiss(shot(), { freq: 350, to: 1500, q: 1, dur: 0.17, gain: 0.4, attack: 0.04 }),
    shoot: (pan) => {
      const g = shot(pan);
      tone(g, { type: 'triangle', freq: 950, to: 260, dur: 0.1, gain: 0.25 });
      hiss(g, { type: 'highpass', freq: 3000, dur: 0.05, gain: 0.2 });
    },
    deflect: (pan) => {
      const g = shot(pan, 0.3);
      [1870, 2710, 4230].forEach((freq) => tone(g, { freq, dur: 0.28, gain: 0.07, decay: 0.07 }));
      hiss(g, { type: 'highpass', freq: 4000, dur: 0.04, gain: 0.2 });
    },
    mend: (pan) => {
      const g = shot(pan, 0.5);
      tone(g, { freq: 420, to: 840, dur: 0.6, gain: 0.07, attack: 0.25, decay: 0.5 });
      hiss(g, { freq: 2000, to: 6000, q: 4, dur: 0.6, gain: 0.08, attack: 0.3, decay: 0.3 });
    },
    heal: () => run(shot(0, 0.4), [0, 1, 2, 3, 5], 0.05, { dur: 0.3, gain: 0.07 }),
    shrine: () => {
      const g = shot(0, 0.6);
      [0, 2, 3, 5].forEach((d) => tone(g, { freq: key(d), dur: 1.6, gain: 0.06, attack: 0.35, decay: 0.9 }));
    },
    vessel: () => run(shot(0, 0.5), [0, 3, 5, 8, 10], 0.07, { type: 'triangle', dur: 0.4, gain: 0.09 }),
    wrongBell: () => {
      const g = shot(0, 0.2);
      [147, 209, 383].forEach((freq) => tone(g, { type: 'square', freq, dur: 0.22, gain: 0.05, decay: 0.08 }));
      hiss(g, { freq: 1100, q: 3, dur: 0.1, gain: 0.2 });
    },
    lift: () => {
      const g = shot(0, 0.7);
      hiss(g, { freq: 250, to: 5000, q: 0.8, dur: 2.4, gain: 0.12, attack: 1.4, decay: 0.6 });
      [0, 2, 3, 5, 7].forEach((d, i) => tone(g, { freq: key(d), at: i * 0.2, dur: 2, gain: 0.05, attack: 0.5, decay: 1.2 }));
    },
    step: () => hiss(shot(0, 0), { type: 'lowpass', freq: 900, dur: 0.07, gain: 0.18 }),
    ui: () => tone(shot(0, 0), { type: 'triangle', freq: key(0, 1), dur: 0.09, gain: 0.2 }),
    uiBack: () => tone(shot(0, 0), { type: 'triangle', freq: key(0), dur: 0.11, gain: 0.2 }),
    roar: (pan) => {
      const g = shot(pan, 0.5);
      const growl = g.gain(0.7);
      g.osc('sine', 23, ctx.currentTime, ctx.currentTime + 1.4, g.gain(0.3, growl.gain));
      const env = g.envelope(ctx.currentTime, 0.3, 0.12, ctx.currentTime + 1, 0.6, growl);
      g.osc('sawtooth', 68, ctx.currentTime, ctx.currentTime + 1.3, g.filter('lowpass', 500, 1, env));
      g.noise(ctx.currentTime, ctx.currentTime + 1.3, g.filter('bandpass', 420, 1.5, env));
    },
  };

  const setVolumes = (volumes = {}) => {
    Object.entries(volumes).forEach(([name, value]) => {
      if (!buses[name] || !Number.isFinite(value)) return;
      const level = buses[name].gain;
      level.cancelScheduledValues(ctx.currentTime);
      level.setTargetAtTime(levelOf(name, value), ctx.currentTime, RAMP);
    });
  };

  return { singInterval, hush, sfx, setVolumes, setMusic: music.set, tick: music.tick };
};

