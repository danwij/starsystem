import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from './run.js';
import { solar } from '../src/systems.js';
import { dist } from '../src/physics.js';

test('our solar system stays together for 10 Earth years', () => {
  const { w } = run(solar, 430);
  const get = n => w.bodies.find(b => b.name === n);
  for (const n of ['Mercury', 'Venus', 'Earth', 'Mars', 'Ceres', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto']) assert.ok(get(n), `${n} is gone`);
  const r = dist(get('Earth'), get('The Sun'));
  assert.ok(r > 33 && r < 39, `Earth drifted to ${r}`);
  for (const [m, p, max] of [['The Moon', 'Earth', 5], ['Io', 'Jupiter', 8], ['Callisto', 'Jupiter', 16], ['Titan', 'Saturn', 14], ['Triton', 'Neptune', 8], ['Charon', 'Pluto', 3]]) {
    assert.ok(get(m), `${m} is gone`);
    assert.ok(dist(get(m), get(p)) < max, `${m} left ${p}`);
  }
  assert.ok(Math.abs(get('Earth').heat) < 0.1);
});
