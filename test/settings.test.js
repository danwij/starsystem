import test from 'node:test';
import assert from 'node:assert/strict';
import { bestLines, clean, limiter, newer, wheelBoost } from '../src/settings.js';

test('settings: keeps good values, repairs bad ones', () => {
  const start = { scale: 'fun', style: 'cartoon', music: true, full: false, lines: 0, fps: 0 };
  assert.deepEqual(clean(null), start);
  assert.deepEqual(clean({ style: 'oil paint', full: 'yes', lines: -5, fps: '60', extra: 1 }), start);
  const good = { scale: 'real', style: 'real', music: false, full: true, lines: 1080, fps: 30 };
  assert.deepEqual(clean(good), good);
});

test('best resolution: exact when there is one, otherwise the closest', () => {
  for (const [screen, want] of [[1440, 1440], [1080, 1080], [2160, 2160], [768, 768], [1050, 1080], [800, 768], [400, 480], [4320, 2880]]) assert.equal(bestLines(screen), want);
});

test('frame limit: the average is right on slow and fast screens', () => {
  for (const [screen, fps, want] of [[60, 30, 30], [60, 60, 60], [144, 60, 60], [165, 144, 144], [60, 144, 60], [144, 0, 144]]) {
    const due = limiter();
    let n = 0;
    for (let i = 0; i < screen * 10; i++) if (due(5000 + i * 1000 / screen + (i % 3) * 0.3, fps)) n++;
    assert.ok(Math.abs(n / 10 - want) <= want * 0.02, `${screen} Hz screen, limit ${fps}: drew ${n / 10}`);
  }
});

test('frame limit: a long pause is not followed by a rush', () => {
  const due = limiter();
  due(0, 30); assert.ok(due(9000, 30)); due(9007, 30);
  assert.equal(due(9014, 30), false);
});

test('mouse wheel: slow notches stay precise, a fast spin zooms much faster', () => {
  const spin = (boost, from, gap, n, delta = 100) => { let b; for (let i = 0; i < n; i++) b = boost(from + i * gap, delta); return b; };
  assert.equal(spin(wheelBoost(), 5000, 1000, 1), 1);
  assert.ok(spin(wheelBoost(), 5000, 1000, 5) < 1.05);
  const boost = wheelBoost(), fast = spin(boost, 5000, 40, 20);
  assert.ok(fast > 4 && fast <= 6, `fast spin: ${fast}`);
  assert.equal(boost(5800, -100), 1); // the other way
  assert.equal(spin(wheelBoost(), 5000, 16, 20, 4), 1); // a gentle touchpad
});

test('update check: only a higher version number counts as newer', () => {
  assert.ok(newer('v1.0.10', '1.0.9') && newer('v1.1.0', '1.0.30') && newer('v2.0.0', '1.9.9'));
  assert.ok(!newer('v1.0.9', '1.0.9') && !newer('v1.0.9', '1.0.10') && !newer(undefined, '1.0.0')); // no tag: GitHub sent an error
});
