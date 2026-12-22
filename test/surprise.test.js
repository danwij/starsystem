import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from './run.js';
import { surprise } from '../src/systems.js';

test('surprise systems are mostly stable', () => {
  let before = 0, after = 0;
  for (let i = 0; i < 25; i++) {
    let n;
    const { w } = run(x => { surprise(x); n = x.bodies.filter(b => b.group === 'planet').length; }, 60);
    before += n; after += w.bodies.filter(b => b.group === 'planet').length;
  }
  assert.ok(after / before > 0.9, `${after} of ${before} planets survived`);
});
