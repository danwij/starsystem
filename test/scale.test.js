import test from 'node:test';
import assert from 'node:assert/strict';
import { World, DT, RECIPES } from '../src/world.js';
import { KINDS } from '../src/catalog.js';
import { solar, surprise } from '../src/systems.js';
import { dist, parentOf } from '../src/physics.js';

const PLANETS = ['Mercury', 'Venus', 'Earth', 'Mars', 'Ceres', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];
const real = fill => { const w = new World(() => {}, true); fill(w); return w; };
const get = (w, n) => w.bodies.find(b => b.name === n);
const run = (w, seconds) => { for (let i = 0; i < seconds / DT; i++) w.update(DT); return w; };
const sane = w => { for (const b of w.bodies) assert.ok(Number.isFinite(b.x + b.y + b.z + b.vx + b.size + b.r), `${b.kind} became NaN`); };

test('realistic scale: sizes and distances are the real ones', () => {
  const w = real(solar), sun = get(w, 'The Sun'), earth = get(w, 'Earth');
  assert.ok(Math.abs(sun.r / earth.r - 109) < 2);
  assert.ok(Math.abs(get(w, 'Jupiter').r / earth.r - 11) < 0.1);
  assert.ok(Math.abs(dist(sun, get(w, 'Neptune')) / dist(sun, earth) - 30) < 0.5);
  assert.ok(Math.abs(dist(earth, get(w, 'The Moon')) / earth.r - 60) < 1);
});

test('realistic scale: planets and moons stay where they belong, at their real temperatures', () => {
  const w = real(solar), before = w.bodies.map(b => [b.name, b.group === 'moon' && parentOf(b, w.bodies).name, b.group === 'moon' && dist(b, parentOf(b, w.bodies))]);
  run(w, 43); // a year: 1100 trips around Mars for Phobos
  for (const [n, p, d] of before) {
    assert.ok(get(w, n), `${n} is gone`);
    if (p) assert.ok(Math.abs(dist(get(w, n), get(w, p)) / d - 1) < 0.15, `${n} left its path around ${p}`);
  }
  const r = dist(get(w, 'Earth'), get(w, 'The Sun'));
  assert.ok(r > 35 && r < 37, `Earth drifted to ${r}`);
  for (const [n, c] of Object.entries({ Earth: 15, Mars: -63, Jupiter: -108, Neptune: -201, Titan: -179 })) assert.ok(Math.abs(get(w, n).temp - 273.15 - c) < 20, `${n} is ${get(w, n).temp - 273.15}`);
  for (const n of PLANETS) assert.equal(parentOf(get(w, n), w.bodies).name, 'The Sun');
});

test('realistic scale: an aimed shot hits a tiny moving world, also when time is slowed down on the way', () => {
  for (const [id, to, push] of [['sand', 'Neptune', 1000], ['ball', 'The Moon', 1e-2], ['dino', 'Mars', 1e-3]]) for (const pace of [1, 0.12]) {
    let w, goal, from, plan;
    for (let i = 0; i < 6 && !plan?.hit; i++) { // now and then the Sun is in the way, and then the game says so
      w = real(solar); goal = get(w, to); from = get(w, 'Earth');
      if (to === 'The Moon') from = { x: from.x, y: 1, z: from.z };
      plan = w.aim(id, from, goal, push);
    }
    const met = [];
    assert.ok(plan.hit, `no way found from Earth to ${to}`);
    w.on = (t, d) => { if (t === 'hit') met.push(d.target); };
    const s = w.shoot(id, from, plan.dir, push);
    for (let i = 0; i < 8 / DT / pace && !met.length && !s.gone; i++) w.update(DT * pace, DT);
    assert.equal(met[0], goal, `${id} missed ${to} at pace ${pace}`);
  }
});

test('realistic scale: everything can be put down and every show works', () => {
  const want = { b_supernova: 'supernova', b_hypernova: 'hypernova', b_kilonova: 'kilonova', b_merger: 'waves', b_tidal: 'tidal', b_vampire: 'vampire', b_nova: 'nova', b_crash: 'impact', b_ring: 'rings', b_storm: 'aurora' };
  for (const id of Object.keys(KINDS)) {
    const seen = new Set(), w = new World((t, d) => { if (t === 'found') seen.add(d.id); }, true);
    w.place(id, 0, 0); run(w, RECIPES[id] ? 25 : 2); sane(w);
    if (want[id]) assert.ok(seen.has(want[id]), `${id} gave ${[...seen]}`);
  }
  const seen = new Set(), w = new World((t, d) => { if (t === 'found') seen.add(d.id); }, true);
  solar(w); const e = get(w, 'Earth'); w.place('b_meteors', e.x, e.z, e.y); run(w, 0.5);
  assert.ok(seen.has('crater'), 'the meteors missed Earth');
});

test('realistic scale: random systems keep their planets', () => {
  for (let i = 0; i < 12; i++) {
    const w = real(surprise), n = w.bodies.filter(b => b.group === 'planet').length;
    assert.ok(n, 'no planets');
    run(w, 15); sane(w);
    assert.ok(w.bodies.filter(b => b.group === 'planet').length >= n - 1, `only ${w.bodies.filter(b => b.group === 'planet').length} of ${n} left around a ${w.bodies[0].kind}`);
  }
});

test('a saved game keeps its scale, and one from before there was a choice is a fun one', () => {
  const w = real(solar), again = new World(); again.load(JSON.parse(JSON.stringify(w.save())));
  assert.ok(again.trueScale);
  run(w, 1); run(again, 1);
  assert.deepEqual(again.bodies.map(b => [b.x, b.y]), w.bodies.map(b => [b.x, b.y]));
  const { trueScale, ...old } = new World().save(); again.load(old);
  assert.equal(again.trueScale, false);
});

test('realistic scale: a Dyson Sphere keeps Earth warm inside and leaves Mars in the dark, and a Star Engine loses no planet', () => {
  const w = real(solar); w.place('dyson', 0, 0); run(w, 2);
  assert.ok(get(w, 'Earth').sun > 0.9 && get(w, 'Mars').sun === 0);
  const e = real(solar); e.place('engine', 0, 0); run(e, 60); sane(e);
  const sun = get(e, 'The Sun');
  assert.ok(sun.x > 0.1);
  for (const n of PLANETS) assert.ok(get(e, n) && parentOf(get(e, n), e.bodies) === sun, n);
});
