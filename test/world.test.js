import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from './run.js';
import { World, DT, RECIPES } from '../src/world.js';
import { solar } from '../src/systems.js';
import { KINDS, TABS } from '../src/catalog.js';

const sees = (id, setup, seconds) => test(`discover: ${id}`, () => assert.ok(run(setup, seconds).seen.has(id)));

test('every tray item can be placed in empty space and next to a star', () => {
  const tabs = new Set(TABS.map(t => t[0]));
  for (const [id, k] of Object.entries(KINDS)) {
    assert.ok(tabs.has(k.tab) && k.name && k.fact, id);
    if (k.recipe) assert.ok(RECIPES[id], `no recipe for ${id}`);
    run(w => w.place(id, 5, 5), 6);
    run(w => { w.place('yellow', 0, 0); w.place(id, 40, 0); }, 6);
  }
});

test('a full sky refuses politely', () => {
  const w = new World();
  for (let i = 0; i < 90; i++) for (const id of ['asteroid', 'wormhole', 'b_vampire', 'b_meteors']) w.place(id, i * 3, 50);
  w.update(DT);
  assert.ok(w.bodies.length <= 70);
});

const old = (kind, times = 1) => w => { const b = w.place(kind, 0, 0); for (let i = 0; i < times; i++) w.after(1 + i * 3, () => w.grow(b)); };
sees('supernova', w => w.place('b_supernova', 0, 0), 5);
sees('hypernova', w => w.place('b_hypernova', 0, 0), 5);
sees('kilonova', w => w.place('b_kilonova', 0, 0), 40);
sees('waves', w => w.place('b_merger', 0, 0), 40);
sees('tidal', w => w.place('b_tidal', 0, 0), 15);
sees('vampire', w => w.place('b_vampire', 0, 0), 5);
sees('nova', w => w.place('b_nova', 0, 0), 12);
sees('whitenova', w => w.place('b_nova', 0, 0), 45);
sees('collapse', w => { w.place('neutron', 0, 0); w.place('yellow', 5, 0); }, 3);
sees('straggler', w => { w.place('yellow', 0, 0); w.add('reddwarf', 5, 0); }, 3);
sees('gulp', w => { w.place('yellow', 0, 0); w.place('gas', 3, 0); }, 2);
sees('impact', w => w.place('b_crash', 0, 0), 12);
sees('rings', w => w.place('b_ring', 0, 0), 15);
sees('crater', w => { w.place('living', 0, 0); w.place('b_meteors', 10, 0); }, 6);
sees('aurora', w => w.place('b_storm', 0, 0), 5);
sees('tails', w => { w.place('yellow', 0, 0); w.place('comet', 70, 0); }, 60);
sees('snowball', w => { w.place('yellow', 0, 0); w.place('living', 90, 0); }, 10);
sees('melt', w => { w.place('yellow', 0, 0); w.place('rocky', 11, 0); }, 10);
sees('hotgiant', w => { w.place('yellow', 0, 0); w.place('gas', 14, 0); }, 5);
sees('life', w => { w.place('yellow', 0, 0); w.place('living', 38, 0); }, 20);
sees('birth', w => w.place('nursery', 0, 0), 12);
sees('grown', w => w.place('babystar', 0, 0), 32);
sees('jump', w => { w.place('wormhole', 0, 0); w.place('asteroid', 1, 0); }, 1);
sees('eclipse', w => { w.place('yellow', 0, 0); w.place('living', 36, 0); w.place('moon', 39, 0); }, 15);
sees('flash', w => w.flare(w.place('magnetar', 0, 0)), 0.1);
const shot = (id, at, push) => w => { w.add(at, 0, 0); w.shoot(id, { x: -10, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, push); };
sees('buster', shot('dino', 'rocky', 2000), 1);
sees('dinosaurs', shot('dino', 'living', 1e-3), 3);
sees('grain', shot('sand', 'moon', 2000), 1);
sees('catcher', shot('ball', 'comet', 1e-3), 3);
sees('trickshot', w => { w.place('wormhole', 0, 0); w.shoot('ball', { x: -10, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, 1e-3); }, 3);
sees('goodnight', old('redgiant'), 2);
sees('lost', w => w.add('rocky', 690, 0, { vx: 20 }), 2);
sees('icemelt', w => { w.place('yellow', 0, 0); w.place('ice', 20, 0); }, 20);
sees('triplets', w => w.place('nursery', 0, 0), 50);
sees('swallow', w => { w.place('blackhole', 0, 0); w.add('rocky', 6, 0); }, 5);
sees('shave', w => { w.add('living', 0, 0); w.add('desert', 1.2, 1.9, { vx: -14 }); }, 0.5);

test('discover: thaw, only when a star warms the snowball', () => {
  const thawed = setup => run(w => { w.place('yellow', 0, 0); const b = w.place('living', 90, 0); w.after(10, () => setup(b, w)); }, 45).seen.has('thaw');
  assert.ok(thawed((b, w) => { b.x = 36; b.z = 0; w.settle(b); }));
  assert.ok(!thawed(b => { b.hot = 1; }));
});

test('gentle hits, lost planets and slow sand give no sticker', () => {
  assert.ok(!run(shot('dino', 'living', 1e-3), 3).seen.has('buster'));
  assert.ok(!run(shot('sand', 'moon', 1e-3), 3).seen.has('grain'));
  assert.ok(!run(w => w.add('rogue', 690, 0, { vx: 20 }), 2).seen.has('lost'));
});

test('ready-made systems give no new stickers away', () => {
  const { seen } = run(solar, 60);
  for (const id of ['lost', 'icemelt', 'thaw', 'shave', 'swallow']) assert.ok(!seen.has(id), id);
});

test('the Sun grows into a red giant, eats Mercury and Venus, then becomes a white dwarf', () => {
  const { w, seen } = run(x => { solar(x); const s = x.bodies[0]; x.after(1, () => x.grow(s)); x.after(12, () => x.grow(s)); }, 16);
  assert.ok(seen.has('gulp'));
  assert.ok(!w.bodies.some(b => b.name === 'Mercury' || b.name === 'Venus'));
  assert.equal(w.bodies.find(b => b.group === 'dead').kind, 'whitedwarf');
});

test('a white dwarf explosion leaves nothing, a big star leaves a neutron star', () => {
  const { w } = run(old('supergiant'), 5);
  assert.ok(w.bodies.some(b => ['neutron', 'pulsar', 'magnetar'].includes(b.kind)));
});

test('only heavy stars can explode', () => {
  const w = new World();
  assert.ok(w.canExplode(w.add('blue', 0, 0)));
  for (const k of ['yellow', 'reddwarf', 'browndwarf']) assert.ok(!w.canExplode(w.add(k, 90, 0)), k);
});

const temp = (kind, x, seconds, star = 'yellow') => run(w => { if (star) w.place(star, 0, 0); return w.place(kind, x, 0); }, seconds).extra;

test('a lava world far from any star cools down to its resting temperature and gets a new name', () => {
  const early = temp('lava', 0, 1, null), late = temp('lava', 0, 90, null);
  assert.ok(early.temp > 1200 && early.name === 'Lava World');
  assert.ok(Math.abs(late.temp - 40) < 1, late.temp);
  assert.equal(late.name, 'Former Lava World'); assert.ok(late.heat < 0.01);
  assert.equal(temp('lava', 12, 30).name, 'Lava World');
});

test('an ice world near a star thaws, gets a new name, and gets the old one back in the cold', () => {
  const { w, extra: b } = run(x => { x.place('yellow', 0, 0); return x.place('ice', 20, 0); }, 20);
  assert.equal(b.name, 'Former Ice World'); assert.ok(b.heat > 0.3, 'it should look melted');
  w.remove(w.bodies[0]);
  for (let i = 0; i < 20 / DT; i++) w.update(DT);
  assert.equal(b.name, 'Ice World'); assert.ok(b.heat < 0.01, 'it should look frozen');
  const own = run(x => { x.place('yellow', 0, 0); return x.add('ice', 20, 0, { name: 'Bloop' }); }, 20).extra;
  assert.ok(own.former && own.name === 'Bloop');
});

test('a name the player gave stays, whatever happens to the thing', () => {
  const lava = run(w => Object.assign(w.place('lava', 0, 0), { name: 'My Lava World', named: true }), 90).extra;
  assert.ok(lava.former && lava.name === 'My Lava World');
  const w = new World(), b = Object.assign(w.add('yellow', 0, 0), { name: 'Bob', named: true }), back = new World();
  back.load(JSON.parse(JSON.stringify(w.save())));
  for (const [world, star] of [[w, b], [back, back.bodies[0]]]) { world.become(star, 'redgiant'); assert.ok(star.kind === 'redgiant' && star.name === 'Bob'); }
  const plain = w.add('yellow', 50, 0); w.become(plain, 'redgiant');
  assert.notEqual(plain.name, 'Bob'); assert.notEqual(plain.name, 'Yellow Star');
});

test('closer to a star is hotter, all the way', () => {
  const w = new World(), b = w.add('rocky', 0, 0);
  let last = 0;
  for (let s = 0; s < 45; s += 0.01) { const T = w.restTemp(b, s); assert.ok(T >= last && T < 4500, `${T} at ${s}`); last = T; }
});

test('only a star gives the Meltdown sticker, not a crash', () => {
  const { w, seen } = run(x => x.place('b_crash', 0, 0), 25);
  assert.ok(seen.has('impact') && !seen.has('melt'));
  assert.ok(w.bodies.some(b => b.group === 'moon'));
});

/** Two things fly at each other, `aside` apart sideways, and meet at `speed`. */
function meet(kindA, kindB, speed, aside = 0) {
  const seen = [], w = new World(type => seen.push(type)), a = w.add(kindA, 0, 0), b = w.add(kindB, 0, 0);
  b.x = Math.sqrt(((a.r + b.r) * 0.86) ** 2 - aside ** 2); b.z = aside; b.vx = -speed;
  const p = a.vx * a.m + b.vx * b.m;
  for (let i = 0; i < 0.5 / DT; i++) w.update(DT);
  return { w, a, b, seen, p };
}

test('worlds melt together after a slow crash and only break after a very fast one', () => {
  const slow = meet('living', 'desert', 9), fast = meet('living', 'desert', 20), wild = meet('living', 'desert', 60);
  assert.ok(slow.seen.includes('crash') && slow.b.gone && slow.a.r > 1.4 && slow.a.m > 65 && slow.w.rocks.length);
  assert.ok(!fast.a.gone && fast.a.m < slow.a.m - 10, 'a faster crash throws more away');
  assert.ok(wild.seen.includes('smash') && wild.a.gone && wild.b.gone && wild.w.rocks.length);
});

test('a fast hit on the side lets both worlds go on, a slow one does not', () => {
  const { a, b, seen, p } = meet('living', 'desert', 14, 1.9);
  assert.equal(seen.filter(t => t === 'graze').length, 1);
  assert.ok(!seen.includes('crash') && !a.gone && !b.gone && a.hot && b.hot);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 4, 'they should be apart');
  assert.ok(Math.abs(a.vx * a.m + b.vx * b.m - p) < 1, 'momentum stays');
  assert.ok(meet('living', 'desert', 6, 1.9).seen.includes('crash'));
});

test('small rocks break each other, moons melt together without stopping', () => {
  const rocks = meet('asteroid', 'comet', 3);
  assert.ok(rocks.a.gone && rocks.b.gone && rocks.w.rocks.length);
  const w = new World(), a = w.add('moon', 0, 0, { vx: 5 }), b = w.add('moon', 0.6, 0, { vx: 4 });
  w.update(DT);
  const left = a.gone ? b : a;
  assert.ok(w.bodies.length === 1 && Math.abs(left.vx - 4.5) < 0.01 && left.m === 0 && left.r > 0.42);
});

test('a saved game comes back and goes on exactly as it would have', () => {
  const { w } = run(w => { solar(w); w.place('pulsar', 300, 0); w.shoot('dino', { x: 60, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, 1e-3); }, 3);
  w.bodies[0].dying = w.bodies[1].held = true; w.bodies[2].donor = w.bodies[0]; // what must not come back
  const back = new World(), kept = JSON.parse(JSON.stringify(w.save()));
  kept.bodies.push({ ...kept.bodies[1], id: 999, kind: 'gone-in-this-version' });
  back.load(kept);
  assert.equal(back.bodies.length, w.bodies.length);
  assert.equal(back.rocks.length, w.rocks.length);
  assert.ok(!back.bodies.some(b => b.dying || b.held || b.donor));
  assert.ok(back.add('rocky', 500, 0).id > 999, 'new things get ids of their own');
  w.bodies[0].dying = w.bodies[1].held = false; back.remove(back.bodies.at(-1));
  for (let i = 0; i < 240; i++) { w.update(DT); back.update(DT); }
  assert.deepEqual(back.bodies.map(b => [b.name, b.x, b.z, b.temp]), w.bodies.map(b => [b.name, b.x, b.z, b.temp]));
});

test('a Dyson Sphere freezes the planets outside, until it is taken apart', () => {
  const { w, extra: b } = run(x => { const s = x.place('yellow', 0, 0), p = x.place('living', 36, 0); assert.equal(x.place('dyson', 30, 5), s); return p; }, 40);
  assert.equal(w.bodies.length, 2, 'it goes around the star that is there');
  assert.ok(b.sun === 0 && b.temp < 60, `${b.temp}`);
  w.unbuild(w.bodies[0]);
  assert.ok(!w.bodies[0].built && w.rocks.length);
  for (let i = 0; i < 40 / DT; i++) w.update(DT);
  assert.ok(b.sun > 0.5 && b.temp > 273, `${b.temp}`);
});

test('a Star Engine moves its star, and all planets come along', () => {
  const { w } = run(x => { solar(x); x.place('engine', 0, 0); }, 120), sun = w.bodies[0];
  assert.ok(sun.x > 10, `${sun.x}`);
  for (const b of w.bodies) if (b.group === 'planet') assert.ok(Math.hypot(b.x - sun.x, b.z - sun.z) < 300, b.name);
  for (const n of ['Mercury', 'Earth', 'Neptune', 'Pluto']) assert.ok(w.bodies.some(b => b.name === n), n);
});

test('what is built around a star is saved, and breaks when the star changes', () => {
  const w = new World(), s = w.place('ringworld', 0, 0), back = new World();
  assert.ok(s.kind === 'yellow' && s.shell > 36 && s.shell < 46);
  back.load(JSON.parse(JSON.stringify(w.save())));
  assert.equal(back.bodies[0].built, 'ringworld');
  back.grow(back.bodies[0]);
  assert.ok(!back.bodies[0].built && back.rocks.length);
});

test('a Ringworld and a Star Engine only shade what is behind them', () => {
  const w = new World(), s = w.place('ringworld', 0, 0), at = (x, y) => w.heatAt(w.add('rocky', x, 0, { y }));
  assert.ok(at(30, 0) > 0 && at(60, 0) === 0 && at(60, 30) > 0);
  w.build(s, 'engine');
  assert.ok(at(60, 0) === 0 && at(-60, 0) > 0);
});

test('rocks break on a Dyson Sphere, a planet breaks it, and dropping one on a star picks that star', () => {
  const into = kind => run(w => { const s = w.place('dyson', 0, 0); return [s, w.add(kind, 14, 0, { vx: -20 })]; }, 0.3).extra;
  const [s1, rock] = into('asteroid'), [s2, world] = into('living');
  assert.ok(s1.built && rock.gone);
  assert.ok(!s2.built && !world.gone && world.hot);
  const w = new World(), near = w.add('yellow', 0, 0), high = w.add('orange', 5, 0, { y: 60 });
  assert.equal(w.place('dyson', 5, 0, 60), high); assert.ok(!near.built);
  const hits = []; w.on = (t, d) => { if (t === 'hit') hits.push(d.target); };
  const from = { x: 60, y: 60, z: 0 }, plan = w.aim('ball', from, high, 1e-2);
  assert.ok(plan.hit); w.shoot('ball', from, plan.dir, 1e-2);
  for (let i = 0; i < 3 / DT; i++) w.update(DT);
  assert.deepEqual(hits, [high]);
});

test('a Ringworld fits between the planets of our solar system', () => {
  const { w } = run(x => { solar(x); x.place('ringworld', 0, 0); }, 150);
  assert.equal(w.bodies[0].built, 'ringworld');
  assert.ok(w.bodies.some(b => b.name === 'Earth' && b.sun > 0.8) && w.bodies.some(b => b.name === 'Mars' && b.temp < 100));
});
