// What a leap sounds like: timbres and timing. Pure data and math.

// harmonics: relative amplitudes from the second harmonic up (the fundamental is 1).
// formants: [Hz, width] pairs that shape the upper harmonics into a vowel.
// unison: [cents, amplitude] side voices around the centre one. Their sum stays
// well under 1 so the beating can never cancel the fundamental.
export const VOICES = {
  bell: {
    harmonics: [], inharmonic: [[2.76, 0.32, 0.16], [5.4, 0.14, 0.07], [8.93, 0.05, 0.035]],
    attack: 0.004, decay: 0.17, send: 0.14, level: 1,
  },
  door: {
    harmonics: [0.4, 0.24, 0.12, 0.07], unison: [[-7, 0.28], [7, 0.28]], sub: 0.18, breath: 0.5,
    attack: 0.06, send: 0.22, level: 0.85,
  },
  scout: {
    harmonics: [0.12, 0.7, 0.1, 0.45, 0.08, 0.28, 0.05, 0.18], vibrato: [6, 9],
    attack: 0.025, send: 0.1, level: 0.75,
  },
  grunt: {
    harmonics: [0.6, 0.45, 0.32, 0.22, 0.15, 0.1], growl: [29, 0.35], lowpass: [6, 5],
    attack: 0.02, send: 0.08, level: 0.85,
  },
  archer: {
    harmonics: [0.55, 0.38, 0.28, 0.2, 0.14, 0.1, 0.07], lowpass: [10, 2],
    attack: 0.003, decay: 0.14, send: 0.14, level: 1.1,
  },
  monk: {
    harmonics: [0.5, 0.45, 0.4, 0.35, 0.3, 0.2, 0.15, 0.1], formants: [[620, 160], [1050, 200]],
    vibrato: [5, 12], attack: 0.05, send: 0.18, level: 0.85,
  },
  boss: {
    harmonics: [0.55, 0.45, 0.36, 0.27, 0.19, 0.13, 0.09], unison: [[-5, 0.22], [5, 0.22]], sub: 0.2, lowpass: [2, 9],
    attack: 0.04, send: 0.14, level: 0.9,
  },
  mother: {
    harmonics: [0.55, 0.35, 0.3, 0.2, 0.14, 0.1], formants: [[450, 180], [850, 220]],
    unison: [[-11, 0.14], [-5, 0.17], [5, 0.17], [11, 0.14]], octave: 0.12, vibrato: [4.5, 14],
    attack: 0.07, send: 0.2, level: 0.85,
  },
};

export const voiceSpec = (name) => VOICES[name] ?? VOICES.bell;

// The fundamental is the leap the player acts on, so nothing may rise above it.
export const voiceHarmonics = (name, freq) => {
  const { harmonics, formants } = voiceSpec(name);
  return [0, 1, ...harmonics.map((amp, i) => {
    if (!formants) return amp;
    const f = freq * (i + 2);
    const shape = formants.reduce((sum, [at, width]) => sum + Math.exp(-(((f - at) / width) ** 2)), 0);
    return Math.min(0.8, amp * (0.3 + 1.4 * shape));
  })];
};

const NOTE_DUR = 0.46;
export const leapNotes = (root, semitones, delay = 0) => [
  { midi: root, at: delay + 0.01, dur: NOTE_DUR },
  { midi: root + semitones, at: delay + 0.49, dur: NOTE_DUR },
];

// Merged [from, to] windows that are still ahead of `now`. Gaps too short to
// swell back into are bridged.
export const duckWindows = (windows, now) => {
  const out = [];
  for (const [from, to] of windows.filter(([, to]) => to > now).sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && from <= last[1] + 0.3) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
};
