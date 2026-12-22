// The background tune, played by little synthesisers. In C, like the sticker chime, so the two never clash.
// Notes are MIDI numbers: 60 is middle C, 12 more is an octave higher.
export const BAR = 4 * 60 / 76; // seconds: four beats, 76 beats a minute

/** Two themes of eight bars. chords: [bass, ...pad]. tune: per bar, [beats, note] one after the other (note 0 = silence). */
export const THEMES = {
  home: {
    chords: [[36, 52, 55, 59, 62], [33, 52, 55, 60, 64], [41, 52, 55, 57, 60], [43, 53, 57, 60, 62], [36, 52, 55, 59, 62], [40, 50, 55, 59, 64], [41, 52, 57, 60, 64], [43, 53, 57, 60, 62]],
    tune: [[[1, 67], [1, 72], [2, 76]], [[1.5, 74], [0.5, 72], [2, 67]], [[1, 69], [1, 72], [1, 76], [1, 79]], [[4, 74]],
      [[1, 67], [1, 72], [2, 76]], [[1.5, 79], [0.5, 76], [2, 71]], [[1, 72], [1, 69], [1, 72], [1, 76]], [[3, 74], [1, 0]]],
  },
  away: {
    chords: [[33, 52, 55, 60, 64], [41, 52, 55, 57, 60], [40, 55, 60, 62, 64], [43, 50, 55, 59, 62], [33, 52, 55, 60, 64], [41, 52, 57, 60, 64], [38, 53, 57, 60, 64], [43, 53, 57, 60, 62]],
    tune: [[[1.5, 76], [0.5, 74], [2, 72]], [[1, 69], [1, 72], [2, 79]], [[1.5, 76], [0.5, 74], [1, 72], [1, 67]], [[3, 71], [1, 0]],
      [[1, 72], [1, 76], [2, 81]], [[1.5, 79], [0.5, 76], [2, 72]], [[1, 74], [1, 77], [1, 76], [1, 72]], [[3, 74], [1, 0]]],
  },
};
/** The whole piece, about four minutes, then again: [theme, who plays the tune]. Without a tune it is just quiet twinkling. */
export const FORM = [['home'], ['home', 'bell'], ['away', 'bell'], ['home', 'flute'], ['away'], ['home', 'flute'], ['away', 'flute'], ['home', 'bell'], ['away']];
const RIPPLES = [[1, 2, 3, 4, 3, 2, 3, 4], [1, 3, 2, 4, 1, 3, 2, 4], [4, 3, 2, 1, 2, 3, 4, 3]];

/** Sets up the instruments. Returns { play(n, t): plays bar n at time t, stop() }. */
export function band(ctx, out) {
  const all = ctx.createGain(), dry = ctx.createGain(), room = ctx.createConvolver(), warm = ctx.createBiquadFilter();
  const len = ctx.sampleRate * 3.5, echo = ctx.createBuffer(2, len, ctx.sampleRate);
  for (const c of [0, 1]) {
    const d = echo.getChannelData(c);
    for (let i = 0, soft = 0; i < len; i++) d[i] = (soft += 0.35 * (Math.random() * 2 - 1 - soft)) * (1 - i / len) ** 3;
  }
  room.buffer = echo; all.gain.value = 0.6; warm.type = 'lowpass'; warm.frequency.value = 750;
  warm.connect(dry); dry.connect(all); dry.connect(room).connect(all); all.connect(out);

  /** One note: rises for `up` seconds, holds, then fades for `down` seconds. up + hold = len. */
  function note(t, midi, len, vol, { type = 'sine', up = 0.005, down = 0.3, times = 1, cents = 0, pan = 0, to = dry }) {
    const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
    o.type = type; o.frequency.value = 440 * 2 ** ((midi - 69) / 12) * times; o.detune.value = cents; p.pan.value = pan;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + up); g.gain.setTargetAtTime(0, t + Math.max(up, len), down / 4);
    o.connect(g).connect(p).connect(to); o.start(t); o.stop(t + Math.max(up, len) + down * 1.5);
  }
  const bell = (t, midi, vol, pan = 0) => { // a music box: a pure note with a short bright "ting" on top
    note(t, midi, 0, vol, { down: 2.2, pan }); note(t, midi, 0, vol * 0.25, { down: 0.35, times: 4, pan });
  };
  const flute = (t, midi, len, vol) => { // the second, softer one makes it shimmer; equally loud they would cancel out
    note(t, midi, len * 0.9, vol, { type: 'triangle', up: 0.09, down: 0.5 }); note(t, midi, len * 0.9, vol * 0.25, { type: 'triangle', up: 0.09, down: 0.5, cents: 8 });
  };

  return {
    play(n, t) {
      const beat = BAR / 4, [name, who] = FORM[Math.floor(n / 8) % FORM.length], { chords, tune } = THEMES[name], [bass, ...pad] = chords[n % 8];
      for (const m of pad) for (const side of [-1, 1]) note(t, m, BAR * 0.8, 0.028, { type: 'sawtooth', up: 1.1, down: 2.4, cents: side * 7, pan: side * 0.5, to: warm });
      note(t, bass, BAR * 0.7, 0.11, { type: 'triangle', up: 0.05, down: 0.9 });
      const ripple = RIPPLES[Math.floor(Math.random() * RIPPLES.length)];
      ripple.forEach((k, i) => {
        if (Math.random() > (who ? 0.75 : 0.6)) return; // leaves some out, so no two rounds are the same
        const high = !who && Math.random() < 0.4 ? 24 : 12;
        bell(t + (i / 2) * beat + Math.random() * 0.015, pad[k - 1] + high, who ? 0.03 : 0.045, Math.random() * 1.4 - 0.7);
      });
      let at = t;
      if (who) for (const [beats, m] of tune[n % 8]) {
        if (m) who === 'bell' ? bell(at, m, 0.12) : flute(at, m, beats * beat, 0.11);
        at += beats * beat;
      }
    },
    stop() { all.gain.setTargetAtTime(0, ctx.currentTime, 0.15); setTimeout(() => all.disconnect(), 1000); },
  };
}
