import test from 'node:test';
import assert from 'node:assert/strict';
import { FORM, THEMES } from '../src/music.js';

test('music: every bar is full and in key', () => {
  for (const [name, { chords, tune }] of Object.entries(THEMES)) {
    assert.equal(chords.length, 8); assert.equal(tune.length, 8);
    tune.forEach((bar, i) => {
      assert.equal(bar.reduce((sum, [beats]) => sum + beats, 0), 4, `${name} bar ${i + 1}`);
      assert.equal(chords[i].length, 5);
      for (const m of [...chords[i], ...bar.map(([, m]) => m).filter(Boolean)]) assert.ok([0, 2, 4, 5, 7, 9, 11].includes(m % 12), `${name} bar ${i + 1}: ${m}`);
    });
  }
  for (const [name] of FORM) assert.ok(THEMES[name]);
});
