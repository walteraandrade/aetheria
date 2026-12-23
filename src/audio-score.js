// The score: what the music plays and when. Pure, so it is testable headless;
// src/music.js turns these events into sound.

export const SCALES = {
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10],
};

export const STEP_DUR = 60 / 72 / 4;
const BAR = 16;
const PHRASE = BAR * 2;
// Chord roots as scale degrees, one per two bars.
const PROGRESSION = [0, 3, 5, 4];
const ARP_ORDER = [0, 1, 2, 3, 2, 1, 2, 1];
// Scale degrees of the counter melody: neighbours only, including around the loop.
const COUNTER = [4, 5, 4, 3, 2, 3, 4, 5, 6, 5, 4, 3];

const degree = (scale, tonic, base, d) => base + tonic + scale[d % 7] + 12 * Math.floor(d / 7);

// tonic is a pitch class 0..11; durations are in seconds.
export const stepEvents = (step, { mode, tonic, layers, danger, boss }) => {
  const scale = SCALES[mode] ?? SCALES.aeolian;
  const chord = PROGRESSION[Math.floor(step / PHRASE) % PROGRESSION.length];
  const out = [];
  const add = (part, d, base, steps, vel = 1) =>
    out.push({ part, midi: degree(scale, tonic, base, d), dur: steps * STEP_DUR, vel });

  if (step % PHRASE === 0) add('drone', 0, 36, PHRASE);
  if (layers >= 1 && step % PHRASE === 0) [0, 2, 4].forEach((n) => add('pad', chord + n, 48, PHRASE));
  if (layers >= 2 && step % 2 === 0) {
    const i = ARP_ORDER[(step / 2) % ARP_ORDER.length];
    add('arp', chord + [0, 2, 4, 7][i], 72, 3, step % 8 === 0 ? 1 : 0.7);
  }
  if (layers >= 3 && (step % BAR === 0 || step % BAR === 10)) add('bass', chord, 36, step % BAR ? 5 : 9);
  if (layers >= 4 && step % (BAR / 2) === 0) add('counter', COUNTER[(step / (BAR / 2)) % COUNTER.length], 60, 8);
  if (layers >= 5 && step % 2 === 0 && step % 4 !== 0) out.push({ part: 'perc', hit: 'shaker', vel: 1 });
  if (layers >= 5 && step % BAR === 0) out.push({ part: 'perc', hit: 'thump', vel: 1 });
  if (danger && (step % 8 === 0 || step % 8 === 3)) add('pulse', 0, 36, 2, step % 8 ? 0.6 : 1);
  if (boss && step % 2 === 0) add('drive', step % BAR === 14 ? 1 : 0, 36, 1.5, step % 4 ? 0.65 : 1);
  return out;
};

export const createScheduler = ({ stepDur = STEP_DUR, lookahead = 0.2 } = {}) => {
  let step = 0;
  let next = null;
  return {
    advance(now) {
      // A throttled tab must not replay everything it missed at once.
      if (next === null || next < now) next = now + 0.05;
      const due = [];
      while (next < now + lookahead) {
        due.push({ step, time: next });
        step += 1;
        next += stepDur;
      }
      return due;
    },
    restart() { step = 0; },
  };
};
