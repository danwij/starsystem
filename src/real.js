// How the squeezed storybook world compares to the real one: time, speed and the energy of a hit.
// Earth's orbit ties them together: 36 units is its real distance, and one trip around is a real year.
import { SHOTS } from './catalog.js';

/** Game seconds in one real second. */
export const SECOND = 2 * Math.PI * Math.sqrt(36 ** 3 / 1000) / 31557600;
/** One kilometre in game units. */
export const KM = 36 / 149.6e6;
const KMS = KM / SECOND; // 1 km/s in game units per game second
const C_KMS = 299792.458;
export const LIGHT = C_KMS * KMS;

/** Choices for the speed of time: [game seconds per second on the clock, text]. */
export const TIMES = [
  [SECOND, 'Real time'], [SECOND * 60, '1 minute per second'], [SECOND * 3600, '1 hour per second'],
  [SECOND * 86400, '1 day per second'], [1, '8 days per second'], [4, '1 month per second'],
];

// Real mass in kg and radius in km. Black holes and wormholes are missing: nothing can break those.
const REAL = {
  reddwarf: [5e29, 1.8e5], orange: [1.5e30, 5.2e5], yellow: [2e30, 7e5], blue: [4e31, 7e6], redgiant: [1.9e30, 7e7], supergiant: [2.4e31, 5e8],
  heartbeat: [1e31, 3e7], windy: [3e31, 1.4e6], browndwarf: [1e29, 7e4], babystar: [1e30, 1.4e6],
  whitedwarf: [1.2e30, 7e3], neutron: [2.8e30, 12], pulsar: [2.8e30, 12], magnetar: [2.8e30, 12],
  rocky: [3.3e23, 2440], living: [6e24, 6371], desert: [6.4e23, 3390], cloudy: [4.9e24, 6052], lava: [3e24, 5000], ice: [5e22, 1560], eyeball: [7e24, 6600],
  gas: [1.9e27, 7e4], ringed: [5.7e26, 5.8e4], icegiant: [1e26, 2.46e4], dwarf: [1.3e22, 1188], moon: [7.3e22, 1737], rogue: [3e26, 4e4],
  city: [5e12, 16], // O'Neill's biggest design is 32 km long; its mass is a guess
  comet: [2e14, 5.5], asteroid: [1e15, 5], visitor: [4e9, 0.1],
};
export const massOf = b => (SHOTS[b.shot]?.real || REAL[b.kind])?.[0] ?? Infinity;

// The rest of what the realistic scale needs: how many times as bright as the Sun, and black holes (the quasar has the mass of 10 million Suns).
const BRIGHT = { reddwarf: 0.01, orange: 0.3, yellow: 1, blue: 5e4, redgiant: 1400, supergiant: 7e4, heartbeat: 1900, windy: 2.5e5, browndwarf: 1e-4, babystar: 1.1,
  whitedwarf: 0.002, neutron: 0.03, pulsar: 0.03, magnetar: 0.03, quasar: 3e11 };
const HOLES = { blackhole: [1e31, 14.8], quasar: [2e37, 2.95e7] };
/** Real mass, radius and warm distance (see catalog.js) of a kind in game units, or null if it has none. */
export function trueSize(kind) {
  const r = REAL[kind] || HOLES[kind];
  return r ? { m: trueMass(r[0]), r: r[1] * KM, warm: 36 * Math.sqrt(BRIGHT[kind] || 0) } : null;
}
export const trueMass = kg => kg / 2e27; // the Sun has mass 1000

/** Energy in joules needed to blow b apart for good (its gravitational binding energy). */
export const hold = b => { const r = SHOTS[b.shot]?.real || REAL[b.kind]; return r ? 0.6 * 6.674e-11 * r[0] ** 2 / (r[1] * 1000) : Infinity; };

// "Push" is speed as (v/c) / sqrt(1 - (v/c)^2). Unlike speed it keeps growing near the speed of light, and so does the energy.
export const toSpeed = push => LIGHT * push / Math.sqrt(1 + push * push);
/** Energy of motion in joules, with Einstein's correction. */
export const energy = (kg, push) => kg * (C_KMS * 1000) ** 2 * push * push / (1 + Math.sqrt(1 + push * push));

/** Energy set free when a and b meet. The lighter one decides, as it can be seen as doing all the moving. */
export function crashEnergy(a, b) {
  const fast = Math.max(a.shot && a.push || 0, b.shot && b.push || 0);
  // Near the speed of light the launch value counts: a tiny tug of gravity would seem to push it past light speed.
  const push = fast > 0.1 ? fast : Math.hypot(a.vx - b.vx, a.vy - b.vy, a.vz - b.vz) / LIGHT;
  return energy(Math.min(massOf(a), massOf(b)), push);
}

/**
 * Starlight at the matching place in real space, from the light in the game (Earth gets 1 in both).
 * Beyond Earth, real distances are about the squeezed ones squared: that puts Mars to Pluto where they belong.
 * Closer in the two are nearly the same, until right next to the star, where worlds melt in the game: there it shoots up.
 */
export const realLight = s => s < 1 ? s ** 2 : s < 6.3 ? s ** 1.27 : s < 7 ? 10.35 * (s / 6.3) ** 33 : Math.min(46000, 335 * (s / 7) ** 2.8);

export function speedText(push) {
  const part = push / Math.sqrt(1 + push * push);
  if (part < 0.01) return `${Number((part * C_KMS).toPrecision(2)).toLocaleString('en')} km per second`;
  return `${Number((part * 100).toFixed(Math.max(0, Math.ceil(-Math.log10(1 - part)) - 2)))}% of light speed`; // enough nines, never "100%"
}

const LIKE = [ // joules, one, many
  [0, 'falling apple', 'falling apples'], [1e6, 'stick of dynamite', 'sticks of dynamite'], [1e9, 'lightning bolt', 'lightning bolts'],
  [8e17, 'giant volcano eruption', 'giant volcano eruptions'], [3e23, 'dinosaur asteroid', 'dinosaur asteroids'],
  [1.2e34, 'year of sunshine', 'years of all the Sun’s shine'], [1e44, 'supernova', 'supernovas'],
];
const short = new Intl.NumberFormat('en', { notation: 'compact', compactDisplay: 'long', maximumSignificantDigits: 2 });
/** "200 thousand lightning bolts" */
export function like(joules) {
  const [unit, one, many] = LIKE.findLast(([e]) => joules >= e), n = joules / (unit || 1);
  return n < 1.5 ? `one ${one}` : `${short.format(n)} ${many}`;
}
