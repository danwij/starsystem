import assert from 'node:assert/strict';
import { World, DT } from '../src/world.js';
import { SECRETS } from '../src/catalog.js';

export function run(setup, seconds) {
  const seen = new Set();
  const w = new World((type, d) => { if (type === 'found') { assert.ok(SECRETS[d.id], `unknown secret ${d.id}`); seen.add(d.id); } });
  const extra = setup(w);
  for (let i = 0; i < seconds / DT; i++) w.update(DT);
  for (const b of w.bodies) assert.ok(Number.isFinite(b.x + b.y + b.z + b.vx + b.size), `${b.kind} became NaN`);
  return { w, seen, extra };
}
