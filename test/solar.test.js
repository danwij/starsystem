import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from './run.js';
import { solar } from '../src/systems.js';
import { dist } from '../src/physics.js';
import { World } from '../src/world.js';

test('worlds have about their real average temperature, and keep it', () => {
  const real = { Mercury: 167, Venus: 464, Earth: 15, Mars: -63, Ceres: -105, Jupiter: -108, Saturn: -139, Uranus: -197, Neptune: -201, Pluto: -229, 'The Moon': -23, Titan: -179, Triton: -235, Io: -163, Europa: -171 };
  const start = new World(); solar(start);
  for (const w of [start, run(solar, 43).w]) for (const [n, c] of Object.entries(real)) {
    const T = w.bodies.find(b => b.name === n).temp - 273.15;
    assert.ok(Math.abs(T - c) < (n === 'Mercury' ? 60 : 16), `${n} is ${T}, not ${c}`); // Mercury's oval path really makes it swing
  }
});

test('our solar system stays together for 10 Earth years', () => {
  const { w } = run(solar, 430);
  const get = n => w.bodies.find(b => b.name === n);
  for (const n of ['Mercury', 'Venus', 'Earth', 'Mars', 'Ceres', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'Halley’s Comet']) assert.ok(get(n), `${n} is gone`);
  const r = dist(get('Earth'), get('The Sun'));
  assert.ok(r > 33 && r < 39, `Earth drifted to ${r}`);
  for (const [m, p, max] of [['The Moon', 'Earth', 5], ['Phobos', 'Mars', 3], ['Deimos', 'Mars', 4.2], ['Io', 'Jupiter', 8], ['Callisto', 'Jupiter', 16], ['Titan', 'Saturn', 14], ['Triton', 'Neptune', 8], ['Charon', 'Pluto', 3]]) {
    assert.ok(get(m), `${m} is gone`);
    assert.ok(dist(get(m), get(p)) < max, `${m} left ${p}`);
  }
  assert.ok(Math.abs(get('Earth').heat) < 0.1);
  assert.ok(dist(get('Halley’s Comet'), get('The Sun')) < 140, 'Halley left its path');
  assert.ok(dist(get('Io'), get('Jupiter')) > get('Jupiter').r * 1.6 + 0.03, 'Io is about to be torn apart');
});
