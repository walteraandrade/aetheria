// The generative music: turns the score into sound, on a lookahead scheduler.
import { createScheduler, stepEvents } from './audio-score.js';

const freqOf = (midi) => 440 * 2 ** ((midi - 69) / 12);

const INSTRUMENTS = {
  drone: (g, f, t, dur) => {
    const env = g.envelope(t, 0.03, 1.8, t + dur, 0);
    g.osc('sine', f, t, t + dur + 1.5, env, -5);
    g.osc('sine', f, t, t + dur + 1.5, env, 5);
    g.osc('triangle', f * 2, t, t + dur + 1.5, g.gain(0.22, env), 3);
    g.noise(t, t + dur + 1.5, g.filter('bandpass', f * 16, 9, g.gain(0.12, env)));
  },
  pad: (g, f, t, dur) => {
    const soft = g.filter('lowpass', f * 4, 0.5, g.envelope(t, 0.02, 1.5, t + dur, 0));
    g.osc('sawtooth', f, t, t + dur + 1.5, soft, -7);
    g.osc('triangle', f, t, t + dur + 1.5, soft, 7);
  },
  arp: (g, f, t, dur, vel) => {
    g.osc('sine', f, t, t + dur + 0.3, g.envelope(t, 0.03 * vel, 0.012, t + dur, 0.22));
  },
  bass: (g, f, t, dur) => {
    g.osc('triangle', f, t, t + dur + 0.2, g.filter('lowpass', 420, 0.7, g.envelope(t, 0.07, 0.03, t + dur, 0.8)));
  },
  counter: (g, f, t, dur) => {
    const env = g.envelope(t, 0.024, 0.4, t + dur, 0);
    g.osc('sine', f, t, t + dur + 0.3, env);
    g.osc('triangle', f, t, t + dur + 0.3, g.gain(0.35, env), 6);
  },
  pulse: (g, f, t, dur, vel) => {
    const env = g.envelope(t, 0.11 * vel, 0.02, t + dur, 0.12);
    g.osc('sine', f, t, t + dur + 0.2, env);
    g.osc('triangle', f * 2, t, t + dur + 0.2, g.gain(0.3, env));
  },
  drive: (g, f, t, dur, vel) => {
    const env = g.envelope(t, 0.06 * vel, 0.008, t + dur, 0.11);
    g.osc('sawtooth', f, t, t + dur + 0.2, g.filter('lowpass', 520, 3, env));
  },
  shaker: (g, f, t) => {
    g.noise(t, t + 0.2, g.filter('highpass', 6500, 0.7, g.envelope(t, 0.014, 0.008, t + 0.06, 0.025)));
  },
  thump: (g, f, t) => {
    const o = g.osc('sine', 95, t, t + 0.4, g.envelope(t, 0.09, 0.006, t + 0.25, 0.09));
    o.frequency.setValueAtTime(95, t);
    o.frequency.setTargetAtTime(45, t, 0.05);
  },
};

export const createMusic = ({ ctx, group, gainNode }, { out, tonic }) => {
  const scheduler = createScheduler();
  let state = null;
  let key = '';
  let section = null;
  let dying = [];

  // Zone and layers crossfade between sections; danger and boss join the current one.
  const set = ({ zone, mode, layers = 0, danger = false, boss = false } = {}) => {
    const next = `${zone?.id ?? zone}|${mode}|${layers}`;
    state = { mode, layers, danger, boss, tonic };
    if (next === key) return;
    key = next;
    const now = ctx.currentTime;
    if (section) {
      section.gain.cancelScheduledValues(now);
      section.gain.setTargetAtTime(0, now, 0.6);
      dying.push({ node: section, at: now + 5 });
    }
    section = gainNode(0, out);
    section.gain.setValueAtTime(0, now);
    section.gain.setTargetAtTime(1, now, 0.5);
    scheduler.restart();
  };

  const tick = () => {
    const now = ctx.currentTime;
    dying = dying.filter(({ node, at }) => {
      if (at > now) return true;
      node.disconnect();
      return false;
    });
    if (!state) return;
    scheduler.advance(now).forEach(({ step, time }) => {
      stepEvents(step, state).forEach((e) => {
        const g = group(section);
        INSTRUMENTS[e.hit ?? e.part](g, e.midi === undefined ? 0 : freqOf(e.midi), time, e.dur, e.vel);
      });
    });
  };

  return { set, tick };
};
