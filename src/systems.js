// Ready-made star systems: ours, and a random one.
import { KINDS } from './catalog.js';
import { orbit } from './physics.js';

const rand = (a, b) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];

// name, kind, distance, orbit {ecc, tilt}, overrides, moons [name, distance, radius, colours, dir, fact, temps (see catalog.js)]
// Order, relative sizes, tilts, spin directions, moons and oval orbits follow the real ones; scales are squeezed.
// The Sun stretches moon paths (Callisto: 8.0 to 9.0), so moons need room between them or they crash after some years.
// Closer than 1.6 times a planet's radius a moon is torn apart (see meet), so Io cannot be any nearer.
// Earth passes so close to Mars that a longer reach would pull the moons of Mars away.
const GREY = ['#85858f', '#aeb0b8', '#d9dadd'], ICY = ['#8cc7e0', '#c0e6f2', '#f4fcff', '#b56a4a'], LUMPY = ['#5c4b40', '#85705f', '#ad9680'];
const SOLAR = [
  ['Mercury', 'rocky', 17, { ecc: 0.15, tilt: 0.12 }, { r: 0.8, reach: 4, spin: 0.05, fact: 'The smallest planet and the closest to the Sun. A year here is only 88 days!' }, []],
  ['Venus', 'cloudy', 25, { tilt: 0.06 }, { r: 1.3, reach: 5, spin: -0.04, fact: 'The hottest planet of all. It also spins backwards!' }, []],
  ['Earth', 'living', 36, {}, { reach: 5.5, fact: 'Our home! The only place we know of where things live.' }, [['The Moon', 3, 0.4, GREY, 1, 'Our Moon! Twelve astronauts have walked on it.']]],
  ['Mars', 'desert', 46, { ecc: 0.04, tilt: 0.03 }, { reach: 5, fact: 'The red planet. Robots are driving around on it. It has the tallest volcano we know!' }, [['Phobos', 1.95, 0.2, LUMPY, 1, 'A lumpy little moon that comes closer to Mars all the time. One day it will crash, or break up into a ring!'], ['Deimos', 2.6, 0.15, LUMPY, 1, 'So small that you could jump off it and never fall back down!']]],
  ['Ceres', 'dwarf', 57, { ecc: 0.02, tilt: 0.15 }, { r: 0.45, reach: 2, skin: { t: 'rock', c: GREY }, fact: 'The biggest thing in the asteroid belt. It is a dwarf planet.' }, []],
  ['Jupiter', 'gas', 79, { ecc: 0.03 }, { reach: 17.5, spin: 1.6, fact: 'The biggest planet. Its Great Red Spot is a storm wider than Earth!' }, [
    ['Io', 4.8, 0.42, ['#d8b83a', '#f2dc6a', '#fff3b0'], 1, 'A moon with hundreds of volcanoes!'],
    ['Europa', 5.65, 0.36, ICY, 1, 'An icy moon with a hidden ocean. Could something swim in there?'],
    ['Ganymede', 6.8, 0.55, ['#8a7a68', '#b5a48c', '#dccfb8'], 1, 'The biggest moon in the solar system. It is bigger than Mercury!'],
    ['Callisto', 8.5, 0.5, ['#55483f', '#7d6b5c', '#b8a58f'], 1, 'One of the most cratered places we know.']]],
  ['Saturn', 'ringed', 114, { ecc: 0.04, tilt: 0.04 }, { reach: 16, spin: 1.4, fact: 'The planet with the brightest rings. It is so light that it would float in a giant bathtub!' }, [
    ['Titan', 8.8, 0.55, ['#c07f2c', '#dda044', '#f0c47a'], 1, 'A moon with thick orange air and lakes, but not of water!', [94, 298, 25]],
    ['Enceladus', 6.9, 0.3, ICY, 1, 'A tiny icy moon that sprays water into space!']]],
  ['Uranus', 'icegiant', 144, { ecc: 0.03 }, { reach: 9, r: 2.1, spin: -0.8, skin: { t: 'bands', c: ['#7fd6d8', '#9be6e4', '#b6f0ec', '#8cdedd', '#74c8cc'], n: 3, tilt: 1.7, ring: ['#6f8a92', '#93aeb4', '#5b737c'], thin: 1 }, fact: 'This planet rolls around the Sun on its side!' }, [['Titania', 4.7, 0.35, GREY, 1, 'The biggest moon of Uranus.']]],
  ['Neptune', 'icegiant', 168, {}, { reach: 9, spin: 0.9, fact: 'The farthest planet. Its winds are the fastest in the solar system!' }, [['Triton', 4.7, 0.4, ICY, -1, 'This moon goes around the wrong way!', [38, 177, 10]]]],
  ['Pluto', 'dwarf', 212, { ecc: 0.15, tilt: 0.3 }, { fact: 'A dwarf planet with a big icy heart on it. A year here is 248 Earth years!' }, [['Charon', 1.9, 0.33, GREY, 1, 'Half as wide as Pluto! They always show each other the same face.']]],
];

export function solar(w) {
  w.add('yellow', 0, 0, { name: 'The Sun', fact: 'Our own star! More than one million Earths would fit inside it.' });
  for (const [name, kind, d, o, extra, moons] of SOLAR) {
    const a = rand(0, 6.283), far = d * (1 + (o.ecc || 0));
    const p = w.add(kind, Math.cos(a) * far, Math.sin(a) * far, { name, home: true, ...extra, size: extra.r });
    p.size = p.r;
    orbit(p, w.bodies, [], o);
    for (const [mn, md, r, c, dir, fact, temps = KINDS[c === ICY ? 'ice' : 'moon'].temps] of moons) {
      const ma = rand(0, 6.283);
      const m = w.add('moon', p.x + Math.cos(ma) * md, p.z + Math.sin(ma) * md, { name: mn, r, size: r, fact, temps, skin: { t: c === ICY ? 'ice' : c === LUMPY ? 'lump' : 'rock', c } });
      orbit(m, w.bodies, [], { dir });
    }
  }
  const sun = w.bodies[0];
  w.belt(sun, 53, 60, 260);
  w.belt(sun, 188, 222, 260, 1);
  const c = w.add('comet', 106, -64, { y: 45, sunOnly: true, name: 'Halley’s Comet', fact: 'It visits us every 76 years. The next time is in 2061!' });
  // Halley really does go round backwards. This steep path stays clear of every planet.
  orbit(c, w.bodies, [], { ecc: 0.86, tilt: 0.6, dir: -1 });
  w.evenOut();
}

const FRONT = ['Zib', 'Bloop', 'Mira', 'Kra', 'Nova', 'Pim', 'Glo', 'Tuk', 'Wob', 'Sol', 'Fizz', 'Lumi', 'Dor', 'Quo', 'Snor'];
const BACK = ['bly', 'tron', 'dor', 'nia', 'pop', 'zar', 'mo', 'lix', 'berry', 'nut', 'ra', 'gus', 'wiggle', 'too'];
export const sillyName = () => pick(FRONT) + pick(BACK);

/** Picks planets by temperature the way real systems tend to: rock near the star, gas and ice far out. */
function planetFor(heat, starKind) {
  if (heat > 7) return pick(['lava', 'lava', 'rocky', 'gas']); // a gas giant here is a hot Jupiter
  if (heat > 1.6) return pick(['rocky', 'cloudy', 'desert']);
  if (heat > 0.5) return starKind === 'reddwarf' ? pick(['eyeball', 'eyeball', 'desert']) : pick(['living', 'living', 'desert']);
  if (heat > 0.12) return pick(['gas', 'ringed', 'gas', 'ice']);
  return pick(['icegiant', 'ringed', 'ice', 'dwarf', 'icegiant']);
}

export function surprise(w) {
  const kind = pick(['reddwarf', 'orange', 'yellow', 'yellow', 'blue', 'heartbeat', 'pulsar', 'blackhole']);
  const main = w.add(kind, 0, 0, { name: sillyName() });
  let inner = main.r;
  if (main.group === 'star' && Math.random() < 0.35) { // twin suns, like Tatooine
    const other = w.add(pick(['reddwarf', 'orange', 'whitedwarf']), main.r * 2 + 7, 0, { name: sillyName() });
    orbit(other, w.bodies);
    inner = (main.r * 2 + 7) * 1.9; // closer in, the twins' changing pull throws planets out
  }
  const bright = Math.sqrt(w.bodies.reduce((s, b) => s + b.warm ** 2, 0));
  let d = Math.max(inner * 1.7, bright * 0.3, kind === 'blackhole' ? 26 : 9) + rand(0, 4), beltDone = false;
  let last = { d: inner, reach: 0 }; // the star(s) at first, then the planet before
  const count = 4 + Math.floor(Math.random() * 5);
  for (let i = 0; i < count && d < 260; i++) {
    const a = rand(0, 6.283);
    if (!beltDone && i > 1 && Math.random() < 0.3) { w.belt(main, d * 0.94, d * 1.08, 220, d > bright * 1.6 ? 1 : 0); beltDone = true; d = d * 1.25 + 4; continue; }
    const id = planetFor((bright / d) ** 2, kind), { reach } = KINDS[id];
    // Out of each other's reach even where the ovals (ecc below) come closest, planets cannot disturb each other or the star.
    d = Math.max(d, (last.d + Math.max(reach, last.reach)) / 0.88);
    last = { d, reach };
    const p = w.add(id, Math.cos(a) * d, Math.sin(a) * d, { name: sillyName() });
    if (!p) break;
    p.seed = Math.random() * 50;
    orbit(p, w.bodies, [], { ecc: rand(0, 0.06), tilt: rand(-0.05, 0.05) });
    const moons = Math.min(3, Math.floor(rand(0, p.r)));
    const hill = d * Math.cbrt(p.m / (3 * w.bodies.reduce((s, b) => s + (b.reach ? 0 : b.m), 0))); // farther out, the star steals moons
    for (let k = 0; k < moons; k++) {
      const md = p.r * (p.skin.ring ? 2.7 : 2) + 0.4 + k * 1.5, ma = rand(0, 6.283);
      if (md > Math.min(p.reach * 0.55, hill * 0.3)) break;
      const m = w.add('moon', p.x + Math.cos(ma) * md, p.z + Math.sin(ma) * md, { name: sillyName(), r: rand(0.25, 0.5) });
      if (m) orbit(m, w.bodies);
    }
    d = d * rand(1.22, 1.45) + p.reach * 0.55 + 2;
  }
  if (Math.random() < 0.6) { const c = w.add('comet', d * 0.8, -d * 0.4, { name: sillyName() }); if (c) w.settle(c); }
  // No nursery: its baby stars would fall in and throw the planets out.
  if (Math.random() < 0.4) w.add(pick(['darkcloud', 'planetary']), -d * 1.1, -d * 0.7, { y: -20 });
  w.evenOut();
  return main.name;
}
