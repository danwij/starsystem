import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from './run.js';
import { surprise } from '../src/systems.js';

test('surprise systems stay together for 5 minutes', () => {
  const all = { planet: [], moon: [] };
  for (let i = 0; i < 25; i++) run(w => {
    surprise(w);
    for (const b of w.bodies) all[b.group]?.push(b);
  }, 300);
  for (const [group, least] of [['planet', 0.95], ['moon', 0.8]]) { // twin suns still lose one now and then
    const kept = all[group].filter(b => !b.gone).length;
    assert.ok(kept / all[group].length > least, `${kept} of ${all[group].length} ${group}s survived`);
  }
});
