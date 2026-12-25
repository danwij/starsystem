// The rules of the universe: what exists, what happens when things meet, grow old or get hot.
// Knows nothing about graphics; it reports what happened through `on(type, data)`.
import { KINDS, SHOTS } from './catalog.js';
import { step, stepRocks, safeStep, orbit, dist, pull, parentOf, isCompact, covers, shaded } from './physics.js';
import { KM, crashEnergy, hold, realLight, toSpeed, trueSize } from './real.js';

export const DT = 1 / 120;
export const MAX_BODIES = 70;
const MAX_ROCKS = 900;
export const EDGE = 700; // things that drift farther than this are gone
export const TRUE_EDGE = 6000; // the same in the realistic scale: Pluto goes out to 1800
const STRIDE = 0.35; // shots move at most this far at a time, so they cannot skip through even the smallest thing

const rand = (a, b) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];
const isStar = b => b.group === 'star';
const sq = x => x * x;
const AXES = ['x', 'y', 'z'], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], toXYZ = ([x, y, z]) => ({ x, y, z });
const ENGINE = 0.003, TRUE_ENGINE = 1e-4; // how fast a Star Engine speeds up its star: weak enough to keep even Pluto. A real one would need millions of years
const AIM_STEPS = 8000; // shortcut: aiming gives up after this much trying, so the picture never freezes for long. Aim in a worker if slow shots need more

export class World {
  /** trueScale: real sizes, distances and masses instead of storybook ones. Choose before putting anything in. */
  constructor(on = () => {}, trueScale = false) { this.on = on; this.trueScale = trueScale; this.clear(); }

  /** Moons and rocks do not pull on anything, but in a crash their weight counts. */
  heft(b) { return b.m || b.r ** 3 * (this.trueScale ? 5e5 : 10); } // both make our Moon about right

  /** Loose rocks, and things that still have to grow, are this much smaller in the realistic scale. */
  get grain() { return this.trueScale ? 1e-4 : 1; }

  clear() { this.bodies = []; this.rocks = []; this.t = this.show = 0; this.tick = 0; this.later = []; this.seq = 0; }

  found(id, b) { this.on('found', { id, b }); }

  /** Run fn after some show time (see update), so pausing also pauses the show. */
  after(sec, fn) { this.later.push({ t: this.show + sec, fn }); }

  add(kind, x, z, extra = {}) {
    if (this.bodies.length >= MAX_BODIES) { this.on('full'); return null; }
    const k = KINDS[kind];
    const b = {
      id: ++this.seq, kind, x, y: this.level || 0, z, vx: 0, vy: 0, vz: 0, ax: 0, ay: 0, az: 0,
      seed: Math.random() * 50, age: 0, heat: k.skin.heat || 0, fed: 0, novas: 0, ring: 0, aurora: 0, hot: 0, temp: k.temps?.[0],
      ...this.traits(kind), ...extra,
    };
    this.bodies.push(b);
    return b;
  }

  traits(kind) {
    const k = KINDS[kind];
    return { kind, name: k.name, group: k.group, m: k.m, r: k.r, size: k.r, warm: k.warm || 0, reach: k.reach || 0, temps: k.temps,
      fixed: k.group === 'cloud' || k.group === 'sky' || k.group === 'worm', skin: k.skin, ...(this.trueScale && this.trueTraits(k, kind)) };
  }

  /** Clouds and wormholes keep their storybook size: real clouds are light years wide. */
  trueTraits(k, kind) {
    const real = trueSize(kind);
    if (!real) return { soft: 0 };
    const m = k.m && real.m;
    return { m, r: real.r, size: real.r, warm: real.warm, reach: k.reach ? Math.cbrt(m) : 0, soft: 0 }; // well inside where the Sun would steal a moon
  }

  /** Turn b into another kind, keeping place, speed and the name the player gave it (`named`). `size` eases towards the new radius. */
  become(b, kind, extra = {}) {
    const size = b.size;
    if (b.built) this.unbuild(b); // nothing people make survives that
    Object.assign(b, this.traits(kind), { age: 0, fed: 0, novas: 0, shot: null }, b.named && { name: b.name }, extra);
    b.size = size;
    this.on('changed', b);
  }

  /**
   * Builds a dyson, ringworld or engine around a star. It is a part of the star, so it goes wherever that goes.
   * shell: its distance from the middle of the star. In the fun scale it sits close to the star, clear of all planets. The ring,
   * and everything in the realistic scale, belongs in the comfy zone, where no planet passes if there is such a place (around the Sun: between Earth and Mars).
   */
  build(b, id) {
    const planets = this.bodies.filter(p => p.group === 'planet').map(p => dist(p, b)), spots = [1.13, 1.25, 1, 1.38, 0.9].map(k => k * b.warm);
    const free = spots.find(r => planets.every(d => Math.abs(d - r) > r * 0.08)) || spots[0];
    Object.assign(b, { built: id, shell: id === 'ringworld' || this.trueScale ? free : b.r * 2, sides: {} });
    this.on('changed', b);
  }

  /** Only loose pieces are left of what was built around b. */
  unbuild(b) {
    this.debris(b, 60, b.shell / b.r, 5);
    delete b.built; delete b.shell; delete b.sides;
    this.on('changed', b);
  }

  /** Whatever flies into something built around a star breaks: small rocks themselves, but worlds and stars tear it to pieces. */
  breach() {
    for (const s of [...this.bodies]) {
      if (!s.built || s.gone) continue;
      const sides = {}; // which things are inside. A new object every time: copy() shares the old one
      for (const o of s.held ? [] : [...this.bodies]) {
        if (o === s || o.gone || o.held || o.fixed || o.jumped > this.t) continue;
        const inside = sides[o.id] = dist(o, s) < s.shell;
        if (inside === (s.sides[o.id] ?? inside) || !covers(s, o)) continue;
        if (o.shot) this.on('hit', { shot: o, target: s, e: crashEnergy(o, s) });
        if (o.group === 'rock') { this.shatter(o); continue; }
        this.on('crash', { a: s, b: o });
        if (o.temps) o.hot = Math.max(o.hot, 0.5);
        this.unbuild(s);
        break;
      }
      if (s.built) s.sides = sides;
    }
  }

  /** The same for loose rocks, which moved for dt. */
  breachRocks(dt) {
    for (const s of this.bodies) if (s.built && !s.held) for (const p of this.rocks) {
      if (p.dead) continue;
      const was = AXES.map(k => p[k] - s[k] - (p['v' + k] - s['v' + k]) * dt);
      if (Math.hypot(...was) < s.shell !== dist(p, s) < s.shell && covers(s, p)) { p.dead = true; this.on('pelt', { a: s, b: p }); }
    }
  }

  remove(b) {
    b.gone = true;
    const i = this.bodies.indexOf(b);
    if (i >= 0) this.bodies.splice(i, 1);
  }

  /** Put something down and give it a sensible orbit. This is what the tray does. */
  place(kind, x, z, y = 0) {
    this.level = y; // everything it is made of starts at this height
    try { return this.put(kind, x, z); } finally { this.level = 0; }
  }

  put(kind, x, z) {
    const k = KINDS[kind];
    if (k.recipe) return RECIPES[kind](this, x, z);
    const b = this.add(kind, x, z);
    if (!b) return null;
    if (kind === 'wormhole') { // a tunnel needs two ends
      const other = this.add(kind, -x * 0.8 + 30, -z * 0.8 - 30);
      if (!other) { this.remove(b); return null; }
      b.pair = other.id; other.pair = b.id;
    } else this.settle(b);
    return b;
  }

  /** Shoot something from a point, or from the surface of a body, in direction `dir` (length 1). `push`: see real.js. */
  shoot(id, from, dir, push) {
    const { kind, name, skin = KINDS[kind].skin } = SHOTS[id], r = this.shotSize(id);
    const out = from.r ? (from.r + r) * 1.1 : 0, v = toSpeed(push);
    const x = from.x + dir.x * out, y = from.y + dir.y * out, z = from.z + dir.z * out;
    return this.add(kind, x, z, { y, name, r, size: r, skin, shot: id, push, tail: { x, y, z },
      vx: (from.vx || 0) + dir.x * v, vy: (from.vy || 0) + dir.y * v, vz: (from.vz || 0) + dir.z * v });
  }

  shotSize(id) {
    const { kind, r, real } = SHOTS[id];
    return this.trueScale && real ? real[1] * KM : r ?? this.traits(kind).r;
  }

  /** Everything as it is now, to try things out in without anyone noticing. */
  copy() { return Object.assign(new World(undefined, this.trueScale), { bodies: this.bodies.map(b => ({ ...b })), t: this.t, show: this.show, tick: this.tick, seq: this.seq }); }

  /** Everything as plain data, to come back to later. Shows under way (see after) are not kept, so a star about to explode waits to be asked again. */
  save() {
    const { bodies, rocks, t, show, tick, trueScale } = this;
    return structuredClone({ bodies: bodies.map(b => ({ ...b, donor: null, held: false, dying: false })), rocks: rocks.filter(p => !p.dead), t, show, tick, trueScale });
  }

  /** Back to what save() gave. Things an older or newer game knew, but this one does not, are left out. */
  load(data) {
    const { bodies, rocks = [], t = 0, show = 0, tick = 0, trueScale = false } = structuredClone(data), known = bodies.filter(b => KINDS[b.kind] && (!b.shot || SHOTS[b.shot]));
    this.clear();
    Object.assign(this, { bodies: known, rocks, t, show, tick, trueScale, seq: Math.max(0, ...bodies.map(b => b.id)) });
  }

  /**
   * Which way to shoot (see shoot) to hit `goal`, which moves, while gravity bends the path.
   * Tries shots in a copy of the world and corrects by how far they miss. hit: false if no way was found; then dir is only a good guess.
   */
  aim(id, from, goal, push) {
    const v = toSpeed(push), rel = (p, t = 0) => AXES.map(k => p[k] - from[k] - (from['v' + k] || 0) * t);
    const most = this.trueScale ? AIM_STEPS * 3 : AIM_STEPS; // needs more steps, but they are quicker without the moons
    let quick = this.trueScale;
    const trial = () => { const w = this.copy(); if (quick) w.bodies = w.bodies.filter(b => b.m || b.id === goal.id || b.id === from.id); return w; };
    let left = most;
    // Where will the goal be by the time a straight shot gets there?
    const w = trial(), g = w.bodies.find(b => b.id === goal.id);
    let t = 0, A = rel(g);
    while (Math.hypot(...A) > v * t && !g.gone && left-- > most / 2) { w.update(DT); t += DT; A = rel(g, t); }
    const far = Math.hypot(...A), first = A.map(x => x / far), fine = this.shotSize(id) + goal.r;

    const attempt = dir => {
      const w = trial(), g = w.bodies.find(b => b.id === goal.id), s = w.shoot(id, from, toXYZ(dir), push);
      if (!s) return null;
      let near = Infinity, miss, hit = false;
      w.on = (_, d) => { const met = [d?.shot || d?.a, d?.target || d?.b]; hit ||= met.includes(s) && met.includes(g); };
      w.collide = () => {
        left--;
        const d = dist(s, g);
        if (!s.gone && !g.gone && d < near) {
          near = d;
          const r = AXES.map(k => s[k] - g[k]), u = AXES.map(k => s['v' + k] - g['v' + k]), k = dot(r, u) / (dot(u, u) || 1);
          miss = r.map((x, i) => x - u[i] * k); // how far off it would pass, flying straight on
        }
        World.prototype.collide.call(w);
        hit ||= g.group === 'worm' && d < g.r * 0.8; // see meet: flying in is reported without saying who did
      };
      for (let T = t * 1.5 + 1; T > 0 && !hit && !s.gone && !g.gone && left > 0; T -= DT) w.update(DT);
      return { dir, hit, miss, off: Math.hypot(...miss) };
    };

    let best = null;
    // The second and later tries start off to one side, to get around something in the way.
    for (const [side, up] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) {
      A = [first[0] - first[2] * side, first[1] + up, first[2] + first[0] * side].map(x => x * far);
      let J = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], last = null, dA; // J: how to move the aim for a given miss, learned on the way (Broyden's method)
      for (let i = 0; i < 12 && left > 0; i++) {
        const size = Math.hypot(...A), now = attempt(A.map(x => x / size));
        if (!now) return { dir: toXYZ(first), hit: false };
        if (now.hit && !(best?.off < now.off)) best = now;
        if (now.hit && now.off < fine * 0.2) break; // well inside, so small differences do not matter
        if (last) {
          const y = now.miss.map((x, k) => x - last.miss[k]), Jy = J.map(r => dot(r, y)), sJ = AXES.map((_, c) => dot(dA, J.map(r => r[c]))), q = dot(dA, Jy);
          if (Math.abs(q) > 1e-9) J = J.map((r, a) => r.map((x, c) => x + (dA[a] - Jy[a]) * sJ[c] / q));
        }
        dA = J.map(r => -dot(r, now.miss));
        const k = Math.min(1, size * 0.4 / Math.hypot(...dA));
        dA = dA.map(x => x * k); A = A.map((x, i) => x + dA[i]); last = now;
      }
      if (best && quick) { // once more with the moons, as one may be in the way
        quick = false; left = Math.max(left, most / 4);
        if (!attempt(best.dir)?.hit) best = null;
        quick = true;
      }
      if (best) break;
    }
    return { dir: toXYZ(best?.dir || first), hit: Boolean(best) };
  }

  settle(b) {
    b.shot = null; b.sunOnly = false; // from now on it is just a thing in space
    if (b.fixed) return;
    const k = KINDS[b.kind];
    if (b.kind === 'comet') orbit(b, this.bodies, this.rocks, { ecc: 0.72, tilt: rand(-0.3, 0.3) });
    else if (b.kind === 'visitor') {
      const p = parentOf(b, this.bodies);
      const d = p ? dist(b, p) : 40, v = p ? Math.sqrt(2 * p.m / d + 90) : 9;
      const a = Math.atan2(p ? p.z - b.z : -b.z, p ? p.x - b.x : -b.x) + 0.55;
      b.vx = Math.cos(a) * v; b.vz = Math.sin(a) * v; b.vy = 1;
    } else if (k.drift) { const a = rand(0, 6.28); b.vx = Math.cos(a) * 3; b.vz = Math.sin(a) * 3; }
    else orbit(b, this.bodies, this.rocks);
  }

  /** Rocks are light: pulled by everything, pulling on nothing. */
  belt(center, r0, r1, n, icy = 0) {
    n = Math.min(n, MAX_ROCKS - this.rocks.length);
    const from = this.rocks.length;
    for (let i = 0; i < n; i++) {
      const a = rand(0, 6.283), d = rand(r0, r1);
      const p = { x: center.x + Math.cos(a) * d, y: center.y + rand(-1, 1) * d * 0.02, z: center.z + Math.sin(a) * d, r: 0, m: 0,
        size: rand(0.12, 0.42) * this.grain, icy, spin: rand(0, 6) };
      orbit(p, this.bodies);
      this.rocks.push(p);
    }
    return this.rocks.slice(from);
  }

  /** dt is game time. `show` is the time for effects: it stays the same when time is slowed down, or an explosion would take days. */
  update(dt, show = dt) {
    this.t += dt; this.show += show; this.tick++;
    if (this.trueScale) this.fineSteps(dt);
    else for (let left = dt; left > 0;) {
      const shots = this.bodies.filter(b => b.shot), fastest = Math.max(0, ...shots.map(b => Math.hypot(b.vx, b.vy, b.vz)));
      const part = Math.min(left, STRIDE / fastest);
      step(this.bodies, this.rocks, part, (p, b) => this.pelt(p, b));
      this.collide();
      for (const b of shots) if (!b.gone) this.edge(b);
      left -= part;
    }
    this.breachRocks(dt);
    if (this.tick % 12 === 0) this.live(dt * 12, show * 12);
    if (this.later.length) {
      const due = this.later.filter(l => l.t <= this.show);
      if (due.length) { this.later = this.later.filter(l => l.t > this.show); due.forEach(l => l.fn()); }
    }
  }

  /** Realistic scale: as many small steps as the closest pair needs. Half the movement comes before the pull and half after, so an aimed shot flies the same at every speed of time. */
  fineSteps(dt) {
    const drift = t => { for (const b of this.bodies) if (!b.held && !b.fixed) { b.x += b.vx * t; b.y += b.vy * t; b.z += b.vz * t; } };
    for (let left = dt; left > 0;) {
      const part = safeStep(this.bodies, left, DT / 64), shots = this.bodies.filter(b => b.shot);
      drift(part / 2); step(this.bodies, [], part); drift(-part / 2); // step() moves by a whole part
      this.collide();
      for (const b of shots) if (!b.gone) this.edge(b);
      left -= part;
    }
    // shortcut: loose rocks take one big step, so they rarely land on a world; give them small steps if that must show
    stepRocks(this.bodies, this.rocks, dt, (p, b) => this.pelt(p, b));
  }

  // ---------------------------------------------------------------- slow changes
  get edgeAt() { return this.trueScale ? TRUE_EDGE : EDGE; }

  /** Takes b away if it left space. */
  edge(b) {
    if (Math.hypot(b.x, b.y, b.z) <= this.edgeAt || b.group === 'sky') return false;
    this.remove(b); this.on('lost', b);
    if (b.group === 'planet' && b.kind !== 'rogue' && !b.shot) this.found('lost', b); // lost planets drift off by themselves
    return true;
  }

  live(dt, show) {
    const stars = this.bodies.filter(b => b.warm);
    for (const b of [...this.bodies]) {
      if (b.gone) continue;
      b.age += b.fades && b.group === 'cloud' ? show : dt;
      b.size += (b.r - b.size) * Math.min(1, show * 1.6);
      if (b.aurora > 0) b.aurora -= show;
      if (b.hot > 0) b.hot = Math.max(0, b.hot - show * 0.12);
      if (this.edge(b)) continue;

      if (b.group === 'planet' || b.group === 'moon') this.weather(b, stars, dt, show);
      if (b.kind === 'comet') {
        b.sun = this.heatAt(b, stars);
        if (b.sun > 0.9 && !b.held) this.found('tails', b);
      }
      if (b.kind === 'nursery' && b.age > 9 && (b.kids || 0) < 3) {
        const a = rand(0, 6.28), s = this.add('babystar', b.x + Math.cos(a) * 7, b.z + Math.sin(a) * 7, { size: 0.3 });
        b.kids = (b.kids || 0) + 1; b.age = -8;
        if (s) { orbit(s, this.bodies, this.rocks); this.on('birth', s); this.found('birth', s); if (b.kids === 3) this.found('triplets', s); }
      }
      if (b.kind === 'babystar' && b.age > 28 && !b.held) this.grow(b);
      if (b.built === 'engine' && !b.held) b.vx += (this.trueScale ? TRUE_ENGINE : ENGINE) * dt; // towards its mirror, see view.js
      if (b.group === 'moon') this.shadow(b, stars);
      if (b.fades && b.age > b.fades) this.remove(b);
      if (isCompact(b)) this.feed(b, dt);
    }
    if (this.rocks.some(p => p.dead || Math.abs(p.x) + Math.abs(p.z) > this.edgeAt)) {
      this.rocks = this.rocks.filter(p => !p.dead && Math.abs(p.x) + Math.abs(p.z) <= this.edgeAt);
    }
  }

  /** Is this moon's shadow falling on its planet? */
  shadow(m, stars) {
    const p = parentOf(m, this.bodies), s = stars[0];
    if (!s || !p?.sun || p.group !== 'planet' || p.held || m.held) return;
    const lx = p.x - s.x, ly = p.y - s.y, lz = p.z - s.z, L = Math.hypot(lx, ly, lz);
    const along = ((m.x - s.x) * lx + (m.y - s.y) * ly + (m.z - s.z) * lz) / L;
    const miss = Math.sqrt(Math.max(0, dist(m, s) ** 2 - along * along));
    if (along < L && along > L - p.reach && miss < p.r) this.found('eclipse', p);
  }

  /** How much starlight lands here. Earth's amount is 1. Falls with distance squared, as in real life. */
  heatAt(b, stars = this.bodies.filter(s => s.warm)) {
    let s = 0;
    for (const o of stars) if (o !== b && !shaded(o, b)) s += sq(o.warm / Math.max(dist(o, b), o.r));
    return s;
  }

  /** The temperature (kelvin) a world ends up with if it stays where it gets s starlight. */
  restTemp(b, s = this.heatAt(b)) {
    const [, lit, dark] = b.temps;
    if (b.kind === 'living' && s > 0.4 && s < 2) return lit * s ** 0.05; // oceans and air work like a thermostat
    return (lit ** 4 * (this.trueScale ? s : realLight(s)) + dark ** 4) ** 0.25; // what comes in has to go out, and that grows with the 4th power
  }

  /** For ready-made systems: every world has been there for ages. A moon has been all around its planet, so it gets what the planet gets. */
  evenOut() {
    for (const b of this.bodies) if (b.temps) {
      const p = b.group === 'moon' && parentOf(b, this.bodies);
      b.temp = this.restTemp(b, this.heatAt(p && p.group === 'planet' ? p : b));
    }
  }

  weather(b, stars, dt, show) {
    const s = b.sun = this.heatAt(b, stars), k = KINDS[b.kind], rest = this.restTemp(b, s);
    b.temp += (rest - b.temp) * (1 - Math.exp(-show / 8));
    if (b.hot) b.temp = Math.max(b.temp, 2000 * b.hot ** 20); // only the very biggest hits heat a whole world
    const T = b.temp, former = b.kind === 'lava' ? T < 900 : b.kind === 'ice' && T > 273;
    if (former !== Boolean(b.former)) {
      b.former = former;
      if (!b.named && b.name.endsWith(k.name)) b.name = former ? `Former ${k.name}` : k.name; // a name of its own stays
      this.on('changed', b);
    }
    // heat: -1 frozen, 0 normal, 1 dried out, 2 melted
    let goal = 0;
    if (!k.gas && T > 900) goal = Math.min(2, 1 + (T - 900) / 250);
    else if (b.kind === 'living') goal = T < 273 ? Math.max(-1, (T - 273) / 50) : Math.min(1, Math.max(0, (T - 310) / 40));
    else if (b.skin.t === 'ice') goal = Math.min(1, Math.max(0, (T - 273) / 30)); // here 1 is all water
    if (b.hot) goal = Math.max(goal, b.hot * 2);
    b.heat += Math.max(-show * 0.5, Math.min(show * 0.5, goal - b.heat));
    if (b.held) return;
    if (b.kind === 'living') {
      if (b.heat < -0.9) { b.frozen = true; this.found('snowball', b); }
      if (b.frozen && b.heat > -0.1 && rest > 273 && !b.hot) this.found('thaw', b); // warmed by a star, not by a crash
      b.comfy = s > 0.5 && s < 1.25 ? (b.comfy || 0) + dt : 0;
      if (b.comfy > 12) this.found('life', b);
    }
    if (b.kind === 'ice' && former && rest > 273) this.found('icemelt', b);
    if (b.heat > 1.9 && rest > 900 && !k.skin.heat && !b.hot) this.found('melt', b);
    b.boil = k.gas && s > (this.trueScale ? 100 : 4.5);
    if (b.boil) this.found('hotgiant', b);
  }

  /** Dead stars and black holes steal gas from a star that is close enough. */
  feed(b, dt) {
    const donor = b.held ? null : this.bodies.find(s => isStar(s) && !s.held && dist(s, b) < s.r * 1.9 + 4 && dist(s, b) > s.r);
    b.donor = donor || null;
    if (!donor) return;
    b.fed += dt;
    if (b.fed > 2) this.found('vampire', b);
    if (b.kind === 'whitedwarf' && b.fed > 7) {
      b.fed = 2; b.novas++;
      if (b.novas > 4) return this.explode(b, 'whitenova');
      this.on('nova', b); this.found('nova', b);
    }
    if (b.group === 'dead' && b.kind !== 'whitedwarf' && b.fed > 30) this.collapse(b);
  }

  collapse(b) { this.become(b, 'blackhole'); this.on('flash', b); this.found('collapse', b); }

  // ---------------------------------------------------------------- meetings
  collide() {
    this.breach();
    const list = this.bodies;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (a.held || b.held || a.group === 'cloud' || b.group === 'cloud' || a.group === 'sky' || b.group === 'sky') continue;
      const d = dist(a, b);
      if (d > a.r * 2 + b.r * 2 + (this.trueScale ? 0 : 4) && !(this.trueScale && (isCompact(a) || isCompact(b)))) continue;
      if (this.meet(a, b, d)) return; // the list changed; the next step (1/120 s later) picks up the rest
    }
  }

  meet(a, b, d) {
    const rank = o => ({ worm: 6, hole: 5, dead: 4, star: 3, planet: 2, moon: 1, rock: 0 })[o.group];
    if (rank(b) > rank(a) || (rank(a) === rank(b) && this.heft(b) > this.heft(a))) [a, b] = [b, a];
    // Realistic scale: dead stars and black holes are tiny, but pull things apart from far away. Two of them end their spiral too fast to see, so they meet early.
    const torn = !this.trueScale || !isCompact(a) ? b.r * 1.15 + a.r : isCompact(b) ? 0.3 : b.r * Math.cbrt(a.m / this.heft(b)) + a.r;
    const touch = d < (this.trueScale && isCompact(a) ? torn : isStar(a) && !isStar(b) ? Math.min(a.r, a.size) : (a.r + b.r) * 0.85);

    if (a.group === 'worm') {
      if (b.group === 'worm') return false;
      if (d < a.r * 0.8 && b.r < 4 && !(b.jumped > this.t)) {
        const exit = this.bodies.find(o => o.id === a.pair);
        if (!exit) return false;
        this.on('jump', a); this.on('jump', exit);
        Object.assign(b, { x: exit.x, y: exit.y, z: exit.z, tail: { x: exit.x, y: exit.y, z: exit.z }, jumped: this.t + 2 });
        this.found('jump', b);
        if (b.shot) this.found('trickshot', b);
      }
      return false;
    }

    // A star that comes too close to something small and heavy is torn apart before it can touch.
    if (isStar(b) && isCompact(a) && a.kind !== 'whitedwarf' && d < torn) {
      this.on('shred', { a, b }); this.absorb(a, b); this.found('tidal', a);
      if (a.group === 'dead') this.collapse(a);
      return true;
    }
    // Roche limit: a moon this close is pulled apart into rings.
    if (a.group === 'planet' && !b.shot && (b.group === 'moon' || b.kind === 'dwarf') && a.r > b.r * 1.8 && d < a.r * 1.6) {
      a.ring = this.show || 1e-3; this.on('ring', { a, b }); this.remove(b); this.on('changed', a); this.found('rings', a);
      return true;
    }
    if (!touch) return false;
    if ((a.shot || b.shot) && a.group !== 'hole' && this.smash(a, b)) return true;

    if (isCompact(a) && isCompact(b)) {
      const quiet = a.group === 'hole' && b.group === 'hole';
      this.on('waves', a); this.found('waves', a);
      if (a.kind === 'whitedwarf') { this.absorb(a, b); this.explode(a, 'whitenova'); return true; }
      this.absorb(a, b);
      if (a.group === 'dead') { this.on('kilonova', { ...a }); this.become(a, 'blackhole'); this.found('kilonova', a); }
      else if (!quiet) this.on('flash', a);
      return true;
    }
    if (isCompact(a)) { // eats a planet or rock (or, for a white dwarf, meets a star)
      if (isStar(b)) { this.on('shred', { a, b }); this.absorb(a, b); this.explode(a, 'whitenova'); return true; }
      this.on('shred', { a, b }); this.absorb(a, b);
      if (a.group === 'hole' && b.group === 'planet') this.found('swallow', a);
      return true;
    }
    if (isStar(a) && isStar(b)) {
      this.on('hug', { a, b }); this.absorb(a, b);
      this.become(a, a.m > 2500 ? 'blue' : a.m > 900 ? (KINDS[a.kind].next === 'whitedwarf' ? a.kind : 'heartbeat') : a.m > 600 ? 'orange' : a.m > 200 ? 'reddwarf' : 'browndwarf', { m: a.m });
      this.found('straggler', a);
      return true;
    }
    if (isStar(a)) {
      this.on('gulp', { a, b }); this.remove(b);
      if (b.group === 'planet') this.found('gulp', a);
      return true;
    }
    if (a.group === 'rock' && b.r > a.r * 0.5) { // too light to hold themselves together, so both break
      if (a.fades && b.fades) return false; // a meteor shower arrives together
      this.shatter(a, b);
      return true;
    }
    if (b.group === 'rock') {
      this.on('bonk', { a, b }); this.remove(b);
      if (a.group === 'planet') { if (!b.shot) a.hot = Math.max(a.hot, 0.25); this.found('crater', a); }
      return true;
    }
    return this.crash(a, b);
  }

  /**
   * Two worlds meet, a is the heavier one. As in real life they mostly melt together, because their own gravity holds them:
   * only a fast hit throws much away or breaks everything, and a fast hit on the side lets both go on.
   */
  crash(a, b) {
    const ma = this.heft(a), mb = this.heft(b), M = ma + mb, d = dist(a, b) || 1e-6, shot = a.shot || b.shot;
    const n = AXES.map(k => (b[k] - a[k]) / d), v = AXES.map(k => b['v' + k] - a['v' + k]);
    const fast = Math.hypot(...v), out = dot(n, v), side = Math.sqrt(Math.max(0, fast ** 2 - out ** 2)); // out: speed away from each other
    const free = fast / Math.sqrt(2 * M / (a.r + b.r)); // above 1 their gravity cannot keep them together
    const r = Math.cbrt(a.r ** 3 + b.r ** 3);
    // The part that is thrown away. Half is gone at about 1.9 times the energy that holds it together (Leinhardt & Stewart, 2012).
    // Shots have real speeds, so they need real energy; the rest moves in the game's much stronger gravity.
    const lost = shot ? crashEnergy(a, b) / hold(a) : 0.5 * (ma * mb / M * fast ** 2 / 2) / (1.9 * 0.6 * M ** 2 / r);

    if (!shot && free > 1 && out > 0) return false; // already scraped past each other
    if (!shot && free > 1.15 && side / fast > a.r / (a.r + b.r)) { // b's middle misses a
      this.on('graze', { a, b });
      if (b.group === 'planet') this.found('shave', a);
      AXES.forEach((k, i) => {
        const turn = (v[i] - n[i] * out) * 0.9 * fast / side - v[i]; // on along the surface, a bit slower
        a['v' + k] -= turn * mb / M; b['v' + k] += turn * ma / M;
      });
      for (const o of [a, b]) { o.hot = Math.max(o.hot, 0.5); this.debris(o, 5, 1.15, Math.sqrt(2 * this.heft(o) / o.r)); }
      return true;
    }
    if (!shot && lost > 0.9) { this.shatter(a, b); return true; }

    const gas = KINDS[a.kind].gas, alike = !gas && a.group === 'planet' && b.r > a.r * 0.45, m = (a.m + b.m) * (1 - Math.min(lost, 0.9));
    this.on('crash', { a, b });
    this.absorb(a, b);
    a.m = m;
    if (!gas) { a.r = Math.min(2.4, r * Math.cbrt(1 - Math.min(lost, 0.9))); a.hot = Math.max(a.hot, alike ? 1 : 0.5); }
    this.debris(a, Math.min(40, Math.ceil(lost * 120)), 1.15, Math.sqrt(2 * this.heft(a) / a.r));
    if (alike) {
      a.reach = Math.max(a.reach, this.trueScale ? Math.cbrt(a.m) : a.r * 6);
      this.after(3, () => {
        if (a.gone) return;
        const m = this.add('moon', a.x + a.r * 2.6, a.z, { y: a.y, size: 0.05 * this.grain, r: a.r * 0.3, temp: a.temp });
        if (m) { orbit(m, this.bodies); this.found('impact', a); }
      });
    }
    return true;
  }

  /** A loose rock lands on b. */
  pelt(p, b) {
    this.on('pelt', { a: b, b: p });
    if (b.group === 'planet' || b.group === 'moon') b.hot = Math.max(b.hot, 0.12);
  }

  /** A shot hits something. Returns false if the bigger one, a, survives: then the usual rules apply. */
  smash(a, b) {
    const [shot, target] = b.shot ? [b, a] : [a, b], e = crashEnergy(a, b);
    this.on('hit', { shot, target, e });
    if (shot.shot === 'dino' && target.kind === 'living') this.found('dinosaurs', target);
    if (shot.shot === 'sand' && shot.push > 7 && (target.group === 'planet' || target.group === 'moon')) this.found('grain', target); // 99% of light speed
    if (target.kind === 'comet') this.found('catcher', target);
    if (e < hold(a)) {
      if (a.group === 'planet' || a.group === 'moon') a.hot = Math.max(a.hot, Math.min(1, 1 + Math.log10(e / hold(a)) / 12));
      return false;
    }
    if (target.group === 'planet') this.found('buster', target);
    Object.assign(shot, { vx: target.vx, vy: target.vy, vz: target.vz }); // the pieces stay where they can be seen
    this.shatter(a, b);
    return true;
  }

  /** Nothing but pieces is left of these. */
  shatter(...list) {
    for (const o of list) {
      this.on(o.group === 'rock' ? 'bonk' : 'smash', { a: o, b: o });
      this.remove(o);
      if (o.group === 'star' || o.group === 'dead') this.cloud('remnant', o);
      this.debris(o, o.group === 'rock' ? 8 : 40, 0.1, 5);
    }
  }

  /** Throws n loose rocks away from o, starting `out` times its radius from its middle, at about speed v. */
  debris(o, n, out, v) {
    for (let i = Math.min(n, MAX_ROCKS - this.rocks.length); i > 0; i--) {
      const dir = AXES.map(() => rand(-1, 1)), size = Math.hypot(...dir) || 1, far = o.r * (out + rand(0, 0.5)), fast = v * rand(0.4, 1.2);
      const p = { r: 0, m: 0, size: rand(0.12, 0.42) * this.grain, icy: 0, spin: rand(0, 6) };
      AXES.forEach((k, i) => { p[k] = o[k] + dir[i] / size * far; p['v' + k] = o['v' + k] + dir[i] / size * fast; });
      this.rocks.push(p);
    }
  }

  /** a swallows b, keeping the total momentum. */
  absorb(a, b) {
    const M = a.m + b.m || 1;
    if (a.group !== 'planet' || b.group === 'planet') for (const k of ['vx', 'vy', 'vz']) a[k] = (a[k] * this.heft(a) + b[k] * this.heft(b)) / (this.heft(a) + this.heft(b));
    a.m = M; a.shot = null;
    if (a.group === 'hole') a.r = this.trueScale ? a.r * M / (M - b.m) : Math.min(9, a.r * Math.cbrt(M / (M - b.m)));
    this.remove(b);
  }

  // ---------------------------------------------------------------- buttons on the card
  canGrow(b) { return Boolean(KINDS[b.kind].next) && !b.dying; }

  grow(b) {
    const next = KINDS[b.kind].next;
    if (!next || b.dying) return;
    if (next === 'supernova' || next === 'hypernova') {
      b.dying = true; this.on('wobble', b);
      return this.after(1.6, () => { if (!b.gone) this.explode(b, next); });
    }
    if (next === 'whitedwarf') {
      this.cloud('planetary', b);
      this.on('puff', b);
      this.become(b, 'whitedwarf', { size: 1.3 });
      return this.found('goodnight', b);
    }
    if (next === 'grownup') {
      this.become(b, pick(['reddwarf', 'orange', 'yellow', 'yellow', 'blue']));
      const d0 = b.r * 2.2 + 5;
      let d = d0;
      for (let i = 0; i < 3; i++, d *= rand(1.4, 1.6)) {
        const a = rand(0, 6.28), s = sq(b.warm / d);
        const p = this.add(s > 7 ? 'lava' : s > 1.8 ? 'rocky' : s > 0.5 ? 'living' : pick(['gas', 'icegiant', 'ice']), b.x + Math.cos(a) * d, b.z + Math.sin(a) * d, { y: b.y, size: 0.1 * this.grain });
        if (p) orbit(p, this.bodies);
      }
      return this.found('grown', b);
    }
    this.become(b, next);
    this.on('puff', b);
  }

  cloud(kind, b) { return this.add(kind, b.x, b.z, { y: b.y, size: 2, fades: 70 }); }

  explode(b, type) {
    this.on(type, { ...b });
    this.found(type, b);
    this.cloud('remnant', b);
    // Everything near by is blown away. Farther planets fly off because their star's pull is suddenly gone.
    for (const o of [...this.bodies]) {
      if (o === b || o.fixed || o.held) continue;
      const d = dist(o, b) || 1;
      if (o.built && d < 200) this.unbuild(o);
      if (d < 24 && (o.group === 'planet' || o.group === 'moon' || o.group === 'rock')) { this.on('bonk', { a: o, b: o }); this.remove(o); continue; }
      if (d < 200 && o.m < 500) {
        const k = 90 / d;
        o.vx += (o.x - b.x) / d * k; o.vy += (o.y - b.y) / d * k; o.vz += (o.z - b.z) / d * k;
        if (d < 70 && o.group === 'planet') o.hot = 1;
      }
    }
    for (const p of this.rocks) {
      const d = dist(p, b) || 1, k = 260 / (d + 10);
      p.vx += (p.x - b.x) / d * k; p.vz += (p.z - b.z) / d * k; p.vy += rand(-1, 1) * k * 0.3;
    }
    if (type === 'whitenova') return this.remove(b); // nothing is left of it, really
    b.dying = false;
    this.become(b, type === 'hypernova' ? 'blackhole' : pick(['neutron', 'pulsar', 'magnetar']));
    b.size = b.r;
  }

  /** A burp of hot gas. Planets with air in the way light up once it reaches them. */
  flare(b) {
    if (b.kind === 'magnetar') { this.on('radio', b); return this.found('flash', b); }
    const near = this.bodies.filter(p => KINDS[p.kind].air && p.group === 'planet' && dist(p, b) < 160 && !shaded(b, p)).sort((p, q) => dist(p, b) - dist(q, b));
    const target = near[0];
    const speed = 45;
    this.on('flare', { b, target, speed });
    for (const p of near.slice(0, 4)) this.after(dist(p, b) / speed, () => {
      if (!p.gone) { p.aurora = 14; this.found('aurora', p); }
    });
  }

  /** Only really heavy stars go supernova. */
  canExplode(b) { return b.group === 'star' && b.m >= 2000 && !b.dying; }

  boom(b) {
    if (this.canExplode(b)) {
      b.dying = true; this.on('wobble', b);
      return this.after(1.2, () => { if (!b.gone) this.explode(b, b.kind === 'windy' ? 'hypernova' : 'supernova'); });
    }
    this.on('burst', b); this.remove(b);
  }
}

// ---------------------------------------------------------------- the "Boom!" tab and friends
const at = (w, kind, x, z, extra) => w.add(kind, x, z, extra);
/** Two bodies circling each other at distance d, together orbiting whatever is near by. */
function pair(w, x, z, k1, k2, d) {
  const m1 = w.traits(k1).m, m2 = w.traits(k2).m, M = m1 + m2;
  const a = at(w, k1, x - d * m2 / M, z);
  const b = a && at(w, k2, x + d * m1 / M, z);
  if (b) orbit(b, [a, b]);
  return a;
}

/** Builds around the nearest star, dead or alive, or makes one. */
const around = id => (w, x, z) => {
  const here = { x, y: w.level || 0, z }, far = b => dist(b, here);
  const s = w.bodies.filter(b => isStar(b) || b.group === 'dead').sort((a, b) => far(a) - far(b))[0] || at(w, KINDS[id].around, x, z);
  if (s) w.build(s, id);
  return s;
};

export const RECIPES = {
  dyson: around('dyson'), ringworld: around('ringworld'), engine: around('engine'),
  twins: (w, x, z) => pair(w, x, z, 'yellow', pick(['reddwarf', 'orange']), 16),
  belt: (w, x, z) => beltAt(w, x, z, 0),
  icebelt: (w, x, z) => beltAt(w, x, z, 1),
  b_supernova: (w, x, z) => { const b = at(w, 'supergiant', x, z, { size: 8 }); if (b) w.after(1, () => !b.gone && w.grow(b)); return b; },
  b_hypernova: (w, x, z) => { const b = at(w, 'windy', x, z); if (b) w.after(1, () => !b.gone && w.grow(b)); return b; },
  b_kilonova: (w, x, z) => pair(w, x, z, 'neutron', 'neutron', 11),
  b_merger: (w, x, z) => pair(w, x, z, 'blackhole', 'blackhole', 17),
  b_tidal: (w, x, z) => {
    const h = at(w, 'blackhole', x, z), s = h && at(w, 'yellow', x + 42, w.trueScale ? z : z + 10); // a real star is so small that it has to fall straight in
    if (s) { s.vx = -14; s.vz = w.trueScale ? 0 : 1; }
    return h;
  },
  b_vampire: (w, x, z) => pair(w, x, z, 'blackhole', 'blue', w.trueScale ? 6 : 21),
  b_nova: (w, x, z) => pair(w, x, z, 'whitedwarf', 'orange', w.trueScale ? 3.5 : 11.5),
  b_crash: (w, x, z) => {
    const far = w.trueScale ? 0.2 : 9, slow = w.trueScale ? 0.25 : 1; // real worlds have to start close together to hit at all
    const a = at(w, 'living', x - far, z), b = a && at(w, 'desert', x + far, z + (w.trueScale ? 0 : 0.4));
    if (b) { a.vx = 2.5 * slow; b.vx = -4 * slow; }
    return a;
  },
  b_ring: (w, x, z) => {
    const p = at(w, 'icegiant', x, z);
    if (!p) return null;
    w.settle(p);
    const m = w.trueScale ? at(w, 'moon', x + p.r * 3, z) : at(w, 'moon', x + 7, z, { r: 0.6, size: 0.6 });
    if (m) { orbit(m, w.bodies, [], { ecc: 0.75 }); }
    return p;
  },
  b_meteors: (w, x, z) => {
    const goal = w.bodies.filter(b => b.group === 'planet').sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))[0];
    const near = goal && Math.hypot(goal.x - x, goal.z - z) < 60, tiny = w.trueScale && near; // a real planet is so small that they have to start right above it
    const T = tiny ? 0.02 : 2.2; // seconds until they arrive
    let first = null;
    for (let i = 0; i < 9; i++) {
      const b = tiny ? at(w, 'asteroid', goal.x + rand(-5, 5) * goal.r, goal.z + rand(-5, 5) * goal.r, { y: goal.y + rand(10, 18) * goal.r, fades: 20 })
        : at(w, 'asteroid', x + rand(-7, 7), z + rand(-7, 7), { y: rand(14, 26), size: 0.4 * w.grain, fades: 20 });
      if (!b) break;
      first ||= b;
      const g = near ? { x: goal.x + goal.vx * T, y: goal.y + goal.vy * T, z: goal.z + goal.vz * T } : { x, y: -20, z };
      b.vx = (g.x - b.x) / T; b.vy = (g.y - b.y) / T; b.vz = (g.z - b.z) / T;
    }
    return first;
  },
  b_storm: (w, x, z) => {
    let stars = w.bodies.filter(b => b.group === 'star');
    if (!stars.length) {
      const s = at(w, 'yellow', x, z), p = s && at(w, 'living', x + 34, z);
      if (p) orbit(p, w.bodies);
      stars = s ? [s] : [];
    }
    stars.forEach(s => w.flare(s));
    return stars[0] || null;
  },
};

function beltAt(w, x, z, icy) {
  const probe = { x, y: 0, z, r: 0.1, m: 0 };
  let p = parentOf(probe, w.bodies);
  if (!p) { p = at(w, icy ? 'yellow' : 'orange', x, z); if (!p) return null; }
  const d = Math.max(Math.hypot(x - p.x, z - p.z), p.r * 2.5);
  w.belt(p, d * 0.93, d * 1.09, icy ? 260 : 220, icy);
  return p;
}
