// Real Newtonian gravity between every pair of bodies, with one storybook change:
// planets are drawn (and pull) far too strongly for their size so moons can orbit them on screen,
// so a planet's pull fades to zero at `reach`. Otherwise neighbours would wreck each other's orbits,
// which real planets, being so light and far apart, do not.

const SOFT = 0.05; // avoids infinite pull at zero distance

/** Acceleration towards body b felt at distance d. */
export function pull(b, d) {
  if (!b.m) return 0;
  const a = b.m / (d * d + (b.soft ?? SOFT)); // soft is 0 in the realistic scale, where moons are closer than that
  if (!b.reach) return a;
  if (d >= b.reach) return 0;
  // The fade must be this sharp: a gentle one makes moon orbits wobble in step with the year and fly apart.
  return a * (1 - (d / b.reach) ** 12);
}

export const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);

/** What can be built around a star: a ring this wide (half of it) and a mirror this big (cosine of the angle to its edge), for a star at distance 1. */
export const WIDE = 0.055, MIRROR = Math.cos(0.7);
/** Is what is built around star s between it and p, or would it be if p were farther out? */
export function covers(s, p) {
  const d = dist(s, p);
  return s.built === 'dyson' || (s.built === 'ringworld' && Math.abs(p.y - s.y) < WIDE * d) || (s.built === 'engine' && p.x - s.x > MIRROR * d);
}
/** Does it keep the light of s away from p? */
export const shaded = (s, p) => Boolean(s.built) && dist(s, p) > s.shell && covers(s, p);

export const isCompact = b => b.group === 'dead' || b.group === 'hole';

/** Advance bodies (fully interacting) and rocks (massless, only pulled) by dt. Calls land(rock, body) when a rock hits something. */
export function step(bodies, rocks, dt, land = () => {}) {
  const n = bodies.length;
  for (const b of bodies) b.ax = b.ay = b.az = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = bodies[i], b = bodies[j];
    if (!a.m && !b.m) continue;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6; // Math.hypot is ~10x slower
    // sunOnly: planets here pull so hard that they would soon throw a comet out of its path.
    const pa = a.sunOnly && b.reach ? 0 : pull(b, d) / d, pb = b.sunOnly && a.reach ? 0 : pull(a, d) / d;
    a.ax += dx * pa; a.ay += dy * pa; a.az += dz * pa;
    b.ax -= dx * pb; b.ay -= dy * pb; b.az -= dz * pb;
    // Close, heavy, dead stars lose energy to gravitational waves and spiral together (sped up a lot).
    if (d < 22 && isCompact(a) && isCompact(b)) {
      const k = 90 / (d * d * d + 40), M = a.m + b.m;
      const vx = b.vx - a.vx, vy = b.vy - a.vy, vz = b.vz - a.vz;
      const fa = k * b.m / M, fb = k * a.m / M;
      a.ax += vx * fa; a.ay += vy * fa; a.az += vz * fa;
      b.ax -= vx * fb; b.ay -= vy * fb; b.az -= vz * fb;
    }
  }
  for (const b of bodies) {
    if (b.fixed || b.held) continue;
    b.vx += b.ax * dt; b.vy += b.ay * dt; b.vz += b.az * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  }
  stepRocks(bodies, rocks, dt, land);
}

/** The part of step() for rocks. */
export function stepRocks(bodies, rocks, dt, land) {
  if (!rocks.length) return;
  // Same formula as pull(), on flat numbers: hundreds of rocks times dozens of bodies has to be quick.
  const solid = bodies.filter(b => b.m || b.group === 'moon' || b.group === 'rock'), h = new Float64Array(solid.length * 6);
  solid.forEach((b, i) => h.set([b.x, b.y, b.z, b.m, b.reach * b.reach, b.r * b.r], i * 6));
  for (const p of rocks) {
    if (p.dead) continue;
    const { x, y, z } = p;
    let ax = 0, ay = 0, az = 0;
    for (let i = 0; i < h.length; i += 6) {
      const dx = h[i] - x, dy = h[i + 1] - y, dz = h[i + 2] - z, reach2 = h[i + 4];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (reach2 && d2 > reach2) continue;
      if (d2 < h[i + 5]) { p.dead = true; land(p, solid[i / 6]); break; }
      const w = reach2 ? 1 - (d2 / reach2) ** 6 : 1, k = h[i + 3] / (d2 + SOFT) * w / Math.sqrt(d2);
      ax += dx * k; ay += dy * k; az += dz * k;
    }
    p.vx += ax * dt; p.vy += ay * dt; p.vz += az * dt;
    p.x = x + p.vx * dt; p.y = y + p.vy * dt; p.z = z + p.vz * dt;
  }
}

/**
 * How long a step may be (at most `left`) in the realistic scale, where worlds are tiny and pull hard close by:
 * a small part of an orbit, and never past something without noticing.
 */
export function safeStep(bodies, left, least) {
  const list = bodies.filter(b => !b.held && b.group !== 'cloud' && b.group !== 'sky');
  let t = left;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (!a.m && !b.m && !a.shot && !b.shot) continue;
    const d = dist(a, b), v = Math.sqrt((a.vx - b.vx) ** 2 + (a.vy - b.vy) ** 2 + (a.vz - b.vz) ** 2);
    const M = (a.reach && d > a.reach ? 0 : a.m) + (b.reach && d > b.reach ? 0 : b.m);
    const fine = a.shot || b.shot ? 0.1 : 0.3; // an aimed shot has to end up exactly where it did when aiming
    if (M) t = Math.min(t, Math.max(least, fine * Math.sqrt(d * d * d / M)));
    if (v) t = Math.min(t, Math.max(1e-12, fine * Math.max(d, (a.r + b.r) * 0.8) / v));
  }
  return t;
}

/** The thing b would orbit: a planet whose neighbourhood it is in, otherwise the strongest-pulling heavier star. */
export function parentOf(b, bodies) {
  let best = null, bestPull = 0;
  for (const o of bodies) {
    if (o === b || !o.reach || o.group !== 'planet' || o.r <= b.r * 1.3) continue;
    const d = dist(o, b);
    if (d < o.reach * 0.7 && pull(o, d) > bestPull) { best = o; bestPull = pull(o, d); }
  }
  if (best) return best;
  for (const o of bodies) {
    if (o === b || !o.m || o.reach) continue;
    const p = pull(o, dist(o, b));
    if (p > bestPull) { best = o; bestPull = p; }
  }
  return best;
}

/** Parent plus any stars circling close to it: seen from far away they pull as one. */
export function hostOf(b, parent, bodies) {
  const d = dist(b, parent);
  const members = parent.reach ? [parent]
    : bodies.filter(o => o === parent || (o !== b && o.m && !o.reach && dist(o, parent) < d * 0.55));
  const h = { m: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, members };
  for (const o of members) {
    h.m += o.m;
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) h[k] += o[k] * o.m;
  }
  for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) h[k] /= h.m;
  return h;
}

/**
 * Give b the sideways speed for an orbit. ecc > 0 starts it at the far end of an oval;
 * tilt leans the orbit; dir -1 goes backwards. Returns the parent, or null in empty space.
 */
export function orbit(b, bodies, rocks = [], { ecc = 0, tilt = 0, dir = 1 } = {}) {
  b.vx = b.vy = b.vz = 0;
  const parent = parentOf(b, bodies);
  if (!parent) return null;
  const h = hostOf(b, parent, bodies);
  const dx = b.x - h.x, dz = b.z - h.z, d = Math.hypot(dx, b.y - h.y, dz) || 1e-6;
  const a = parent.reach ? pull(parent, d) : (h.m + (b.reach ? 0 : b.m)) / (d * d + (parent.soft ?? SOFT));
  const v = Math.sqrt(a * d * (1 - ecc)) * dir, flat = Math.hypot(dx, dz) || 1e-6;
  const ux = dz / flat * v * Math.cos(tilt), uy = v * Math.sin(tilt), uz = -dx / flat * v * Math.cos(tilt);
  // Two stars circle their shared balance point, so the partner has to swing the other way.
  const share = b.reach || parent.reach ? 0 : b.m / (h.m + b.m);
  b.vx = h.vx + ux * (1 - share); b.vy = h.vy + uy * (1 - share); b.vz = h.vz + uz * (1 - share);
  if (share > 0.02) for (const o of [...bodies, ...rocks]) {
    if (o === b || o.fixed || !(h.members.includes(o) || dist(o, h) < d * 0.6)) continue;
    o.vx -= ux * share; o.vy -= uy * share; o.vz -= uz * share;
  }
  return parent;
}
