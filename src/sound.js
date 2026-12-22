// Little synthesised sounds, so there are no audio files to ship. (Yes, real space is silent.)
import { BAR, band } from './music.js';

let ctx, out;
export const sound = { on: true, music: true };

function ready() {
  if (!sound.on) return false;
  if (!ctx) { ctx = new AudioContext(); out = ctx.createDynamicsCompressor(); out.connect(ctx.destination); }
  if (ctx.state === 'suspended') ctx.resume();
  return true;
}
function tone(f0, f1, len, type = 'sine', vol = 0.18, wait = 0) {
  const t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(out); o.start(t); o.stop(t + len);
}
function rumble(len, cut, vol) {
  const n = ctx.sampleRate * len, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
  s.buffer = buf; f.type = 'lowpass'; f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(60, t + len); g.gain.value = vol;
  s.connect(f).connect(g).connect(out); s.start();
}
const chime = notes => notes.forEach((f, i) => tone(f, f, 0.5, 'triangle', 0.13, i * 0.09));

const SOUNDS = {
  tap: () => tone(520, 760, 0.09, 'triangle', 0.12),
  drop: () => tone(300, 820, 0.18, 'sine', 0.2),
  sticker: () => chime([523, 659, 784, 1047]),
  big: () => { rumble(2.6, 1400, 0.8); tone(110, 30, 1.6, 'sine', 0.4); },
  mid: () => { rumble(0.9, 1100, 0.45); tone(180, 50, 0.5, 'sine', 0.25); },
  small: () => { rumble(0.25, 1800, 0.25); tone(260, 110, 0.16, 'triangle', 0.18); },
  gulp: () => { tone(420, 120, 0.22, 'sine', 0.28); tone(160, 300, 0.12, 'sine', 0.2, 0.22); },
  slurp: () => tone(700, 70, 1.4, 'sawtooth', 0.06),
  gold: () => chime([784, 988, 1175, 1568, 1976]),
  waves: () => { tone(60, 420, 0.8, 'sine', 0.3); tone(90, 40, 1.6, 'sine', 0.25, 0.8); }, // the real "chirp" of merging black holes
  zap: () => { tone(1500, 200, 0.4, 'square', 0.05); tone(900, 1800, 0.15, 'square', 0.04, 0.1); },
  whoosh: () => rumble(0.7, 3000, 0.3),
};
export function play(name) { if (ready()) SOUNDS[name]?.(); }

let players, timer;
/** Starts or stops the music. Call it after changing `sound`. */
export function tune() {
  const on = sound.on && sound.music;
  if (on === Boolean(players)) return;
  if (!on) { clearInterval(timer); players.stop(); players = null; return; }
  ready(); players = band(ctx, out);
  let n = 0, next = ctx.currentTime + 0.3;
  const ahead = () => { // well ahead, so the music does not stutter while the pictures are being made
    next = Math.max(next, ctx.currentTime);
    while (next < ctx.currentTime + 5) { players.play(n++, next); next += BAR; }
  };
  ahead(); timer = setInterval(ahead, 500);
}
// No music from a window nobody can see.
globalThis.document?.addEventListener('visibilitychange', () => { if (document.hidden) ctx?.suspend(); else ctx?.resume(); });
