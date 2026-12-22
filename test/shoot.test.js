import test from 'node:test';
import assert from 'node:assert/strict';
import { World, DT } from '../src/world.js';
import { KINDS, SHOTS } from '../src/catalog.js';
import { solar } from '../src/systems.js';
import { LIGHT, SECOND, energy, hold, like, speedText, toSpeed } from '../src/real.js';

const NEAR_LIGHT = 10 ** 3.35, KM300 = 1e-3; // pushes: 99.99999% of light speed, and 300 km per second

/** Shoots at a planet (or star) of kind `at` from 60 away and says what happened. */
function shoot(id, at, push, pace = 1) {
  const seen = [], w = new World((type, d) => seen.push([type, d]));
  const goal = w.add(at, 0, 0), shot = w.shoot(id, { x: -60, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, push);
  const need = 70 / (toSpeed(push) * pace * DT);
  for (let i = 0; i < need + 12; i++) w.update(DT * pace, DT);
  return { w, goal, shot, seen, hit: seen.find(([t]) => t === 'hit')?.[1] };
}

test('light takes 8 minutes and 19 seconds from the Sun to Earth, Earth moves at 30 km per second', () => {
  assert.ok(Math.abs(36 / LIGHT / SECOND - 499) < 1);
  assert.equal(speedText(Math.sqrt(1000 / 36) / LIGHT), '30 km per second');
});

test('texts for speed and energy', () => {
  assert.equal(speedText(NEAR_LIGHT), '99.99999% of light speed');
  assert.equal(speedText(1 / Math.sqrt(3)), '50% of light speed');
  assert.ok(Math.abs(energy(7, 1e-4) / (0.5 * 7 * 29979.2458 ** 2) - 1) < 1e-6);
  assert.equal(like(50), '50 falling apples'); assert.equal(like(1.1e9), 'one lightning bolt'); assert.equal(like(2e14), '200 thousand lightning bolts');
});

test('every shot can hit every kind of thing, at any speed', () => {
  for (const id of Object.keys(SHOTS)) for (const [kind, k] of Object.entries(KINDS)) {
    if (k.recipe || ['cloud', 'sky', 'worm'].includes(k.group)) continue;
    for (const push of [KM300, NEAR_LIGHT]) {
      const { w, hit, goal, shot } = shoot(id, kind, push);
      assert.ok(hit || goal.gone || shot.gone, `${id} missed ${kind} at ${push}`);
      for (const b of w.bodies) assert.ok(Number.isFinite(b.x + b.vx + b.size + b.hot), `${id} on ${kind}: ${b.kind} became NaN`);
    }
  }
});

test('sand near light speed stings, the dinosaur asteroid near light speed breaks Earth', () => {
  const sand = shoot('sand', 'living', NEAR_LIGHT);
  assert.ok(sand.hit.e > 1e14 && !sand.goal.gone && sand.shot.gone);
  const slow = shoot('dino', 'living', KM300);
  assert.ok(!slow.goal.gone && slow.goal.hot > 0.2);
  const fast = shoot('dino', 'living', NEAR_LIGHT);
  assert.ok(fast.goal.gone && fast.w.rocks.length && fast.hit.e > hold(fast.goal));
});

test('the Sun Twin swallows planets on its way, and only breaks a star when it is fast enough', () => {
  const planet = shoot('sunshot', 'living', KM300);
  assert.ok(planet.goal.gone && !planet.shot.gone);
  assert.equal(shoot('sunshot', 'yellow', KM300).w.bodies.length, 1);
  assert.ok(shoot('sunshot', 'yellow', 1).seen.some(([t]) => t === 'smash'));
});

test('slowed down time: same flight, but shows keep their pace', () => {
  assert.ok(shoot('sand', 'living', NEAR_LIGHT, SECOND * 60).hit);
  const w = new World(); let done = false;
  w.after(1, () => { done = true; });
  for (let i = 0; i < 130; i++) w.update(DT * SECOND, DT);
  assert.ok(done && w.t < 1e-5);
});

test('a shot from a planet starts outside it, and what leaves space is taken away', () => {
  const w = new World(); solar(w);
  const earth = w.bodies.find(b => b.name === 'Earth'), s = w.shoot('ball', earth, { x: 0, y: 1, z: 0 }, 1);
  for (let i = 0; i < 60; i++) w.update(DT);
  assert.ok(s.gone && !earth.gone && !w.bodies.some(b => b.shot));
});

test('aimed shots hit moving things, though gravity bends the way, and say so when they cannot', () => {
  const w = new World(); w.add('yellow', 0, 0);
  const goal = w.place('living', 0, 40), from = { x: -50, y: 0, z: 10 };
  for (const [id, push] of [['ball', 10 ** -3.5], ['ball', KM300], ['earthshot', KM300], ['sunshot', KM300], ['sand', NEAR_LIGHT]]) {
    const met = [], c = w.copy(), g = c.bodies.find(b => b.id === goal.id), plan = w.aim(id, from, goal, push);
    c.on = (t, d) => { if (t === 'hit') met.push(d.target); };
    const s = c.shoot(id, from, plan.dir, push);
    for (let i = 0; i < 15 / DT && !met.length && !s.gone; i++) c.update(DT);
    assert.ok(plan.hit && met[0] === g, `${id} at ${push} missed`);
  }
  assert.ok(w.bodies.length === 2 && w.t === 0, 'aiming changed the real world');
  Object.assign(goal, { x: 40, z: 0, vx: 0, vz: 0 });
  assert.equal(w.aim('sand', { x: -40, y: 0, z: 0 }, goal, NEAR_LIGHT).hit, false); // the star is in the way
});

test('loose rocks land on planets and moons, once, and warm them', () => {
  for (const kind of ['living', 'moon', 'asteroid']) {
    const hits = [], w = new World((t, d) => { if (t === 'pelt') hits.push(d.a); }), b = w.add(kind, 0, 0);
    w.rocks.push({ x: -2, y: 0, z: 0, vx: 4, vy: 0, vz: 0, r: 0, m: 0, size: 0.2, icy: 0, spin: 0 });
    for (let i = 0; i < 1 / DT; i++) w.update(DT);
    assert.deepEqual(hits, [b]); assert.equal(w.rocks.length, 0);
    assert.equal(b.hot > 0, kind !== 'asteroid');
  }
});
