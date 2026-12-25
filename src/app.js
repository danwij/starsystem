// Glue: buttons and fingers on one side, the world and its picture on the other.
import { KINDS, SECRETS, SHOTS, TABS, info } from './catalog.js';
import { World, DT } from './world.js';
import { solar, surprise, sillyName } from './systems.js';
import { orbit, parentOf } from './physics.js';
import { View } from './view.js';
import { TIMES, energy, like, massOf, speedText, toSpeed } from './real.js';
import { play, sound, tune } from './sound.js';
import { OPTIONS, bestLines, clean, limiter, newer } from './settings.js';

const $ = id => document.getElementById(id);
const canvas = $('space');
const web = !navigator.userAgent.includes('Electron');
if (web) { // making the shaders freezes the page for a while, so first let it show "Getting space ready..."
  await document.fonts.load('24px Grandstander').catch(() => {});
  await new Promise(r => setTimeout(r, 50));
}
const view = new View(canvas);
const world = new World(onEvent);
let speed = 1, armed = null, aim = null, card = null, follow = null, names = true, started = false;
let slot = null; // the saved game that the save button writes this one to

// ---------------------------------------------------------------- pictures for buttons and stickers
const pics = {}, picSets = {};
/** Shows picture `id` in a <canvas>, and keeps showing the right one when the style changes. Not in an <img>: browsers with strict privacy scramble what is read from a canvas. */
const setPic = (cv, id) => { cv.dataset.pic = id; cv.width = cv.height = 176; cv.getContext('2d').drawImage(pics[id], 0, 0); };
/** Comic burst (or a soft glow, in the realistic style) with the things involved drawn on top. */
function burstPic({ c, icon }) {
  const cv = document.createElement('canvas'), n = cv.width = cv.height = 176, g = cv.getContext('2d');
  g.translate(n / 2, n / 2);
  if (view.real) {
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, 84); glow.addColorStop(0, '#fff'); glow.addColorStop(0.25, c); glow.addColorStop(1, c + '00');
    g.fillStyle = glow; g.fillRect(-n / 2, -n / 2, n, n);
  } else {
    g.beginPath();
    for (let i = 0; i < 24; i++) { const r = i % 2 ? 56 : 80 + 5 * Math.sin(i * 7), a = i / 24 * 6.283; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.fillStyle = c; g.strokeStyle = '#0a1722'; g.lineWidth = 7; g.lineJoin = 'round'; g.fill(); g.stroke();
  }
  const s = icon.length > 1 ? 88 : 116;
  icon.forEach((id, i) => { const k = i - (icon.length - 1) / 2; g.drawImage(view.thumbs[id], k * 52 - s / 2, k * 18 - s / 2, s, s); });
  return cv;
}
function groupPic(icon) {
  const cv = document.createElement('canvas'), g = cv.getContext('2d'), s = icon.length > 2 ? 92 : 112; cv.width = cv.height = 176;
  icon.forEach((id, i) => { const k = i - (icon.length - 1) / 2; g.drawImage(view.thumbs[id], 88 + k * 54 - s / 2, 88 + (i % 2 ? 22 : -12) - s / 2, s, s); });
  return cv;
}
function starsPic() {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 176; g.fillStyle = '#fbf1d9';
  for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 12 + i * 2.6; g.beginPath(); g.arc(88 + Math.cos(a) * r, 88 + Math.sin(a) * r, (1.5 + (i * 7 % 4)) * (view.real ? 0.45 : 1), 0, 7); g.fill(); }
  return c;
}
/** Makes all pictures in the style the view has now. */
function drawPics() {
  Object.assign(pics, picSets[view.real] ||= {
    ...Object.fromEntries(Object.entries({ ...KINDS, ...SECRETS, ...SHOTS }).map(([id, k]) => [id, view.thumbs[id] ?? (k.c ? burstPic(k) : groupPic(k.icon))])),
    '#random': groupPic(['blue', 'eyeball', 'nursery']), '#empty': starsPic(),
  });
  for (const c of document.querySelectorAll('canvas[data-pic]')) setPic(c, c.dataset.pic);
}
drawPics();

// ---------------------------------------------------------------- sticker book
const album = new Set((() => { try { return JSON.parse(localStorage.getItem('stickers')) || []; } catch { return []; } })().filter(id => info(id)));
const KIND_STICKERS = Object.keys(KINDS).filter(id => KINDS[id].tab !== 'boom');
const showCount = () => { $('count').textContent = album.size; };
showCount();

function sticker(id) {
  if (album.has(id) || (KINDS[id] && !KIND_STICKERS.includes(id))) return false;
  album.add(id); showCount();
  try { localStorage.setItem('stickers', JSON.stringify([...album])); } catch { /* the book just will not be remembered */ }
  return true;
}
function openAlbum() {
  const fill = (el, ids) => el.replaceChildren(...ids.map(id => {
    const f = document.createElement('figure'), i = document.createElement('canvas'), c = document.createElement('figcaption'), got = album.has(id);
    setPic(i, id); f.className = got ? '' : 'todo';
    c.textContent = got || KINDS[id] ? info(id).name : info(id).hint;
    f.append(i, c); return f;
  }));
  fill($('album-secrets'), Object.keys(SECRETS)); fill($('album-kinds'), KIND_STICKERS);
  $('album').showModal(); $('album').scrollTop = 0;
}
const toasts = [];
let toasting = false;
function toast(id) { toasts.push(id); if (!toasting) nextToast(); }
function nextToast() {
  const id = toasts.shift(), t = $('toast');
  toasting = Boolean(id); t.hidden = true;
  if (!id) return;
  const [b, span] = [t.querySelector('b'), t.querySelector('span')];
  setPic(t.querySelector('canvas'), id); b.textContent = info(id).name; span.textContent = info(id).fact;
  $('live').textContent = `New sticker: ${info(id).name} ${info(id).fact}`;
  t.hidden = false; play('sticker');
  setTimeout(nextToast, 7000);
}

// ---------------------------------------------------------------- what the world tells us
const WORDS = {
  supernova: ['KABOOM!', '#ff8a3d', 'big'], hypernova: ['ZZZAP!', '#c9a8ff', 'big'], whitenova: ['KA-BLAM!', '#c4ecff', 'big'], kilonova: ['BLING!', '#ffd23f', 'gold'],
  nova: ['POP!', '#8fe0ff', 'mid'], waves: ['WOBBLE!', '#6fd3ff', 'waves'], shred: ['SLURP!', '#ff9a7a', 'slurp'], gulp: ['GULP!', '#ffb03a', 'gulp'], hug: ['SMOOSH!', '#ffe27a', 'mid'],
  bonk: ['BONK!', '#ffb35c', 'small'], crash: ['CRASH!', '#ff9d5c', 'big'], graze: ['SCRAPE!', '#ffb35c', 'mid'], ring: ['CRUMBLE!', '#d9e07a', 'mid'], jump: ['ZOOP!', '#48d6b4', 'whoosh'], flare: ['FWOOSH!', '#ffd84d', 'whoosh'],
  radio: ['BZZZT!', '#ff8fc4', 'zap'], burst: ['POOF!', '#fbf1d9', 'small'], smash: ['SMASH!', '#ff9d5c', 'big'], pelt: ['', '', 'small'], birth: ['TA-DA!', '#ff9fb0', 'gold'], puff: ['PUFF!', '#ffb08a', 'whoosh'],
};
let lastWord = 0;
function onEvent(type, d) {
  if (type === 'found') { if (!document.body.classList.contains('in-menu') && sticker(d.id)) toast(d.id); return; }
  if (type === 'full') return tip('Space is full! Take something away first.', 3500);
  if (type === 'changed') { if (card?.b === d) showCard(d.kind, d, Boolean(follow)); return; }
  view.event(type, d);
  if (type === 'hit') return tip(`${d.shot.name} hit ${d.target.name} like ${like(d.e)}!`, 7000);
  const w = WORDS[type]; if (!w || document.body.classList.contains('in-menu')) return;
  const now = performance.now(), b = d.b || d, big = ['big', 'gold', 'waves'].includes(w[2]);
  if (!big && now - lastWord < 450) return;
  lastWord = now; play(w[2]);
  if (!w[0]) return; // so many little rocks: a sound will do
  const s = view.screen(b); if (!s.on) return;
  const el = document.createElement('span');
  el.textContent = w[0]; el.style.cssText = `--c:${w[1]};left:${Math.max(160, Math.min(innerWidth - 160, s.x))}px;top:${Math.max(90, s.y - 60)}px;${big ? '' : 'font-size:44px;'}`;
  el.onanimationend = () => el.remove(); $('words').replaceChildren(el);
}

// ---------------------------------------------------------------- the card about one thing
const voices = () => window.speechSynthesis?.getVoices().filter(v => v.lang.startsWith('en')) || [];
const showSpeak = () => { $('speak').hidden = !voices().length; };
window.speechSynthesis?.addEventListener('voiceschanged', showSpeak); showSpeak();

function showCard(id, b, go) {
  const k = info(id);
  card = { id, b }; follow = go && b && b.group !== 'sky' ? b : null;
  setPic($('card-pic'), b?.built || id);
  const el = $('card-name'), name = b?.name || k.name;
  el.readOnly = !b; if (el.value.trim() !== name) el.value = name; // not under the fingers of someone typing
  showKind();
  $('card-fact').textContent = KINDS[b?.built]?.fact || (b?.kind === id && b.fact) || (b?.former ? k.former : k.fact);
  showTemp();
  $('grow').hidden = !b || !world.canGrow(b);
  $('flare').hidden = !(b?.group === 'star' || b?.kind === 'magnetar'); $('flare').textContent = b?.kind === 'magnetar' ? 'Tickle it!' : 'Burp fire!';
  $('explode').hidden = !b || !world.canExplode(b); $('remove').hidden = !b; $('remove').textContent = b?.built ? 'Take it apart' : 'Take away';
  $('card').hidden = false; $('card').scrollTop = 0;
}
const kindName = () => { const { name } = info(card.id); return card.b?.former ? `Former ${name}` : name; };
function showKind() { const { b } = card, el = $('card-kind'); el.textContent = KINDS[b?.built]?.name || (b && b.name !== kindName() ? kindName() : ''); el.hidden = !el.textContent; }
const degrees = new Intl.NumberFormat('en', { style: 'unit', unit: 'celsius', maximumFractionDigits: 0, signDisplay: 'negative' });
/** Called for every picture, as worlds warm up and cool down while you watch. */
function showTemp() {
  const el = $('card-temp'), T = card?.b?.temp, text = T ? `Temperature: ${degrees.format(T - 273.15)}` : '';
  el.hidden = !text;
  if (el.textContent !== text) el.textContent = text;
}
function closeCard() { card = follow = null; $('card').hidden = true; window.speechSynthesis?.cancel(); }

function visit(b) {
  play('tap'); if (!b.shot) sticker(b.kind); showCard(b.shot || b.kind, b, true);
  if (follow) view.zoomTo = view.closeUp(b);
}
$('card-close').onclick = () => { play('tap'); closeCard(); };
$('card-name').oninput = () => { // no name: back to what it is
  const { b } = card, name = $('card-name').value.trim();
  b.named = Boolean(name); b.name = name || kindName(); showKind();
};
$('card-name').onchange = () => { if (card?.b) $('card-name').value = card.b.name; };
$('card-name').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
$('grow').onclick = () => { const { b } = card; play('tap'); world.grow(b); $('grow').hidden = !world.canGrow(b); $('explode').hidden = !world.canExplode(b); };
$('flare').onclick = () => world.flare(card.b);
$('explode').onclick = () => { world.boom(card.b); $('grow').hidden = $('explode').hidden = true; };
$('remove').onclick = () => { const { b } = card; if (b.built) { play('small'); return world.unbuild(b); } closeCard(); onEvent('burst', b); world.remove(b); if (b.pair) { const o = world.bodies.find(x => x.id === b.pair); if (o) world.remove(o); } };
$('speak').onclick = () => {
  speechSynthesis.cancel();
  const s = new SpeechSynthesisUtterance(`${$('card-name').value}. ${$('card-fact').textContent} ${$('card-temp').textContent}`);
  s.voice = voices()[0]; s.lang = s.voice.lang; s.rate = 0.9; s.pitch = 1.1; speechSynthesis.speak(s);
};

// ---------------------------------------------------------------- shooting things
const push = () => 10 ** $('push').value;
function showPush() {
  $('push').ariaValueText = $('push-text').textContent = speedText(push());
  $('push-like').textContent = SHOTS[armed] ? `Hits like ${like(energy(massOf({ shot: armed, kind: SHOTS[armed].kind }), push()))}` : 'Pick something to shoot!';
}
$('push').oninput = showPush;
/** The thing under the pointer, or else the place in space at that height. */
const spot = (x, y, height) => view.pick(x, y, world.bodies.filter(b => b.group !== 'cloud' && b.group !== 'sky')) || view.floor(x, y, height);
function drawAim(x, y) {
  const s = view.screen(aim), el = $('aim'), dx = x - s.x, dy = y - s.y, to = spot(x, y, aim.y);
  el.hidden = Math.hypot(dx, dy) < 9; el.classList.toggle('on-target', Boolean(to.id) && to !== aim);
  el.style.cssText = `left:${s.x}px;top:${s.y}px;width:${Math.hypot(dx, dy)}px;transform:rotate(${Math.atan2(dy, dx)}rad)`;
}
function fire(id, from, to) {
  const x = to.x - from.x, y = to.y - from.y, z = to.z - from.z, d = Math.hypot(x, y, z);
  if (d < 1e-6) return tip('Drag farther to aim!', 3000);
  const plan = to.id && world.aim(id, from, to, push()); // let go on a thing: make sure to hit it
  const b = world.shoot(id, from, plan?.dir || { x: x / d, y: y / d, z: z / d }, push());
  if (!b) return;
  play('whoosh'); showCard(id, b, false);
  if (plan && !plan.hit) return tip(`${to.name} is too hard to hit from here! Try another speed or another place.`, 5000);
  const wait = 100 / (toSpeed(push()) * speed); // seconds to cross a good part of the screen
  if (speed) tip(wait < 0.5 ? 'Whoosh! Too fast to see? Slow down time!' : wait > 60 ? 'It is on its way! Speed up time to see it move.' : '', 5000);
}

// ---------------------------------------------------------------- tray
let tipTimer;
function tip(text, ms) { clearTimeout(tipTimer); $('tip').textContent = text || ''; $('tip').hidden = !text; if (ms) tipTimer = setTimeout(() => tip(), ms); }
function arm(id) {
  armed = id; aim = null; $('aim').hidden = true; showPush(); document.body.classList.toggle('armed', !!id);
  for (const b of $('items').children) b.setAttribute('aria-pressed', b.dataset.id === id);
  tip(id && (SHOTS[id] ? 'Press where it starts, then drag to aim!' : KINDS[id].around ? 'Now tap a star!' : 'Now tap in space!'));
}
function showTab(tab) {
  arm(null);
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.tab === tab);
  $('launch').hidden = tab !== 'shoot';
  $('items').replaceChildren(...Object.entries(tab === 'shoot' ? SHOTS : KINDS).filter(([, k]) => tab === 'shoot' || k.tab === tab).map(([id, k]) => {
    const b = document.createElement('button'), i = document.createElement('canvas');
    setPic(i, id); b.dataset.id = id; b.setAttribute('aria-pressed', false); b.append(i, k.name);
    return b;
  }));
  $('items').scrollLeft = 0;
}
$('tabs').append(...TABS.map(([id, name]) => { const b = document.createElement('button'); b.dataset.tab = id; b.textContent = name; b.onclick = () => { play('tap'); showTab(id); }; return b; }));
showTab('stars');

/** The star under the pointer, if `id` is something to build around one. */
const starAt = (id, x, y) => (KINDS[id]?.around ? view.pick(x, y, world.bodies.filter(b => b.group === 'star' || b.group === 'dead')) : null);
function placeAt(id, x, y) {
  if (SHOTS[id]) return fire(id, spot(x, y), view.ctl.target); // no aim: off to the middle of the view
  let b;
  if (KINDS[id].group === 'sky') { const p = view.far(x, y), r = KINDS[id].r * view.skyScale; b = world.add(id, p.x, p.z, { y: p.y, r, size: r }); }
  else { const p = starAt(id, x, y) || view.floor(x, y); b = world.place(id, p.x, p.z, p.y); }
  if (!b) return;
  if (!armed) tip();
  play('drop'); sticker(id); showCard(b.built ? b.kind : id, KINDS[id].recipe && !b.built ? null : b, false);
}

let carry = null; // something on its way from the tray
$('items').addEventListener('pointerdown', e => {
  const el = e.target.closest('button'); if (!el || e.button) return;
  carry = { id: el.dataset.id, x: e.clientX, y: e.clientY, moved: false };
});
$('items').addEventListener('click', e => { // keyboard: Enter puts it somewhere sensible
  const el = e.target.closest('button'); if (!el || e.detail) return;
  placeAt(el.dataset.id, innerWidth * (0.3 + Math.random() * 0.4), innerHeight * (0.25 + Math.random() * 0.3));
});
addEventListener('pointermove', e => {
  if (!carry) return;
  if (Math.hypot(e.clientX - carry.x, e.clientY - carry.y) > 10) carry.moved = true;
  if (!carry.moved) return;
  const g = $('ghost'); g.hidden = false; setPic(g, carry.id); g.style.left = e.clientX + 'px'; g.style.top = e.clientY + 'px';
  if (KINDS[carry.id]?.around) { const s = starAt(carry.id, e.clientX, e.clientY); tip(s ? `Let go to build it around ${s.name}!` : 'Drag it onto a star!'); }
});
addEventListener('pointerup', e => {
  if (!carry) return;
  const { id, moved } = carry; carry = null; $('ghost').hidden = true;
  if (moved) { arm(null); if (document.elementFromPoint(e.clientX, e.clientY) === canvas) placeAt(id, e.clientX, e.clientY); }
  else { play('tap'); arm(armed === id ? null : id); }
});
addEventListener('pointercancel', e => { liftFinger(e); carry = null; $('ghost').hidden = true; if (press?.b.held) letGo(); press = aim = null; $('aim').hidden = true; view.ctl.enabled = true; });

// ---------------------------------------------------------------- space: tap to visit, drag things to move them, drag nothing to look around, right button or two fingers to move around
let press = null, down = null, pinch = null; // pinch: where two fingers began
const fingers = new Map(); // the last event of each finger on the canvas
function grip() { const [a, b] = fingers.values(); return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) }; }
function liftFinger(e) { fingers.delete(e.pointerId); if (!fingers.size) pinch = null; }
/** Everything that circles b, or circles something that circles b. */
function familyOf(b) {
  const top = o => { for (let i = 0; o && i < 4; i++) { if (o === b) return true; o = parentOf(o, world.bodies); } return false; };
  return [...world.bodies, ...world.rocks].filter(o => o !== b && !o.fixed && (b.m ? top(o) : false));
}
canvas.addEventListener('pointerdown', e => {
  if (pinch) return;
  if (e.pointerType === 'touch') fingers.set(e.pointerId, e);
  if (fingers.size === 2) { // whatever the first finger was doing, now both move the view
    const [first] = fingers.values(), missed = !view.ctl.enabled;
    if (press?.b.held) letGo();
    press = down = aim = null; $('aim').hidden = true;
    pinch = grip(); view.zoomTo = 0; view.ctl.zoomSpeed = 0.9; view.ctl.enabled = true;
    if (missed) canvas.dispatchEvent(new PointerEvent('pointerdown', first)); // the controls were off when it landed
    return;
  }
  down = { x: e.clientX, y: e.clientY };
  if (SHOTS[armed] && !e.button && e.isPrimary) { aim = spot(e.clientX, e.clientY); view.ctl.enabled = false; canvas.setPointerCapture(e.pointerId); return; }
  if (e.button || armed || !e.isPrimary) return;
  const b = view.pick(e.clientX, e.clientY, world.bodies);
  if (b) { press = { b, family: [] }; view.ctl.enabled = false; }
}, { capture: true });
canvas.addEventListener('pointermove', e => {
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, e);
  if (pinch) {
    if (follow && fingers.size === 2) { const g = grip(), far = Math.hypot(g.x - pinch.x, g.y - pinch.y); if (far > 20 && far > Math.abs(g.d - pinch.d)) follow = null; } // moving away, not just zooming
    return;
  }
  if (aim) return drawAim(e.clientX, e.clientY);
  if (e.buttons & 2 && down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 9) follow = null; // moving away: let go of what we were visiting
  if (!press) { canvas.style.cursor = !e.buttons && !armed && view.pick(e.clientX, e.clientY, world.bodies) ? 'pointer' : ''; return; }
  const { b } = press;
  if (!b.held) {
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < 9) return;
    b.held = true; follow = null; press.family = familyOf(b); canvas.setPointerCapture(e.pointerId);
    for (const o of press.family) { o.vx -= b.vx; o.vy -= b.vy; o.vz -= b.vz; }
    b.vx = b.vy = b.vz = 0;
  }
  const p = b.group === 'sky' ? view.far(e.clientX, e.clientY) : view.floor(e.clientX, e.clientY, b.y);
  const dx = p.x - b.x, dy = p.y - b.y, dz = p.z - b.z;
  for (const o of [b, ...press.family]) { o.x += dx; o.y += dy; o.z += dz; }
});
function letGo() {
  const { b, family } = press;
  b.held = false;
  if (b.gone) return;
  world.settle(b);
  for (const o of family) { o.vx += b.vx; o.vy += b.vy; o.vz += b.vz; }
  play('drop'); if (card?.b === b) follow = b.group === 'sky' ? null : b;
}
canvas.addEventListener('pointerup', e => {
  if (pinch) return liftFinger(e);
  liftFinger(e);
  const tapped = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 9;
  if (aim && !tapped) fire(armed, aim, spot(e.clientX, e.clientY, aim.y));
  else if (armed && tapped) placeAt(armed, e.clientX, e.clientY);
  else if (press?.b.held) letGo();
  else if (press && tapped && !press.b.gone) visit(press.b);
  press = down = aim = null; $('aim').hidden = true; view.ctl.enabled = true;
});
canvas.addEventListener('wheel', () => { view.zoomTo = 0; }, { passive: true });

// ---------------------------------------------------------------- buttons around the edge
const toggle = (id, fn) => { $(id).onclick = () => { const on = $(id).getAttribute('aria-pressed') !== 'true'; $(id).setAttribute('aria-pressed', on); fn(on); play('tap'); }; };
toggle('t-names', on => { names = on; });
toggle('t-orbits', on => { view.showOrbits = on; });
toggle('t-zone', on => { view.showZone = on; if (on) tip('Green is the comfy zone: just right for life!', 4000); });
toggle('t-sound', on => { sound.on = on; tune(); if (!on) window.speechSynthesis?.cancel(); $('t-sound').querySelector('use').setAttribute('href', on ? '#i-sound' : '#i-mute'); });
$('zin').onclick = () => { play('tap'); view.zoom(0.65); };
$('zout').onclick = () => { play('tap'); view.zoom(1.5); };
$('all').onclick = () => { play('tap'); closeCard(); view.lookAtAll(world); };
$('book').onclick = () => { play('tap'); openAlbum(); };
$('album-close').onclick = () => $('album').close();
function setTime(stop) {
  const [v, text] = TIMES[$('pace').value];
  speed = stop ? 0 : v; $('pause').setAttribute('aria-pressed', stop);
  $('pace').ariaValueText = text; $('pace-text').textContent = stop ? 'Time is stopped' : text;
}
$('pause').onclick = () => { play('tap'); setTime(speed > 0); };
$('pace').oninput = () => setTime(false);
setTime(false);
addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (armed) arm(null); else if (card) closeCard(); }
  if (e.key === ' ' && e.target === document.body && !document.body.classList.contains('in-menu')) $('pause').click();
});

// ---------------------------------------------------------------- saved games: only the save button saves, so you can try something silly and go back to how it was
const saves = new Map(); // id -> { id, name, when, world }
try {
  for (const key of Object.keys(localStorage)) if (key.startsWith('save:')) {
    try { const s = JSON.parse(localStorage.getItem(key)); if (Array.isArray(s.world.bodies)) saves.set(s.id, s); } catch { /* a broken one is skipped */ }
  }
} catch { /* nothing can be kept here */ }
const put = s => localStorage.setItem(`save:${s.id}`, JSON.stringify(s));
$('save').onclick = () => {
  Object.assign(slot, { when: Date.now(), world: world.save() });
  try { put(slot); saves.set(slot.id, slot); play('drop'); tip(`Saved ${slot.name}! Go to the start screen to get it back.`, 5000); }
  catch { tip('No room to save! Take away an old one on the start screen.', 7000); }
};

const many = (n, word) => (n ? `${n} ${word}${n > 1 ? 's' : ''}` : '');
const tally = bodies => ['star', 'planet', 'moon'].map(g => many(bodies.filter(b => b.group === g).length, g)).filter(Boolean).join(', ') || many(bodies.length, 'thing') || 'Empty space';
const day = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
/** The saved games on the start screen, the last one played first: a picture of its heaviest things, its name, what is in it and when it was played. */
function showSaves() {
  $('saves').hidden = !saves.size;
  $('saves-list').replaceChildren(...[...saves.values()].sort((a, b) => b.when - a.when).map(s => {
    const el = document.createElement('div'), { bodies } = s.world;
    el.className = 'save panel';
    el.innerHTML = '<button class="open"><canvas width="176" height="176"></canvas></button><input maxlength="24" aria-label="Name" title="Change the name" enterkeyhint="done"><small></small><button class="round small del"><svg><use href="#i-close"/></svg><span>Sure?</span></button>';
    const [open, name, about, del] = el.children;
    const icon = [...new Set([...bodies].sort((a, b) => b.m - a.m).map(b => b.kind))].filter(k => view.thumbs[k]).slice(0, 3);
    open.firstChild.getContext('2d').drawImage(icon.length ? groupPic(icon) : pics['#empty'], 0, 0);
    about.textContent = `${tally(bodies)}\n${day.format(s.when)}`;
    const label = () => { name.value = s.name; open.ariaLabel = `Play ${s.name}`; del.ariaLabel = `Take away ${s.name}`; del.classList.remove('sure'); };
    label();
    el.onclick = e => { if (!e.target.closest('input, .del')) { begin(w => w.load(s.world), s); tip(`Welcome back to ${s.name}!`, 4000); } }; // the whole card, not only the picture
    name.onchange = () => { s.name = name.value.trim() || s.name; label(); try { put(s); } catch { /* the old name stays */ } };
    name.onkeydown = e => { if (e.key === 'Enter') name.blur(); };
    del.onclick = () => { // twice: once to ask, once to do it
      if (!del.classList.contains('sure')) { del.classList.add('sure'); del.ariaLabel = `Really take away ${s.name}?`; return; }
      saves.delete(s.id); try { localStorage.removeItem(`save:${s.id}`); } catch { /* it is off the list anyway */ }
      play('small'); showSaves(); ($('saves-list').querySelector('.open') || $('go-solar')).focus();
    };
    del.onblur = label;
    return el;
  }));
}

// ---------------------------------------------------------------- settings
const stored = (() => { try { return JSON.parse(localStorage.getItem('settings')); } catch { return null; } })();
const bestHere = () => bestLines(Math.round(screen.height * devicePixelRatio)); // asked every time: the window may move to another screen
const settings = clean(stored ?? { full: true }); // a first start is Auto, in full screen
const hint = (text = 'Game too slow? Pick a smaller resolution.') => { $('hint').textContent = text; };
const apply = {
  style: async v => {
    hint('Mixing the realistic paint...');
    await view.setReal(v === 'real');
    hint(); drawPics(); showSaves(); document.body.classList.toggle('real', view.real);
  },
  music: v => { sound.music = v; tune(); },
  full: v => { if (document.fullscreenEnabled && v !== Boolean(document.fullscreenElement)) (v ? document.documentElement.requestFullscreen() : document.exitFullscreen()).catch(() => change('full', Boolean(document.fullscreenElement))); },
  lines: v => { view.setLines(v); if (!v) apply.full(true); }, // Auto means the best this screen can do
  fps: () => {}, // the loop reads it
  scale: v => hint(v === 'real' ? 'Real sizes and distances: worlds are tiny dots until you visit them. For new games; saved ones stay as they are.' : 'Big worlds, close together. For new games; saved ones stay as they are.'),
};
function showSettings() {
  const best = bestHere();
  for (const b of $('options').querySelectorAll('button')) {
    const { id, n } = b.dataset, [v, text] = OPTIONS[id][n], star = id === 'lines' && v === best;
    b.setAttribute('aria-pressed', settings[id] === v);
    b.classList.toggle('best', star); b.title = star ? `${text}: best for your screen` : '';
  }
}
function change(id, v) {
  settings[id] = v; showSettings();
  try { localStorage.setItem('settings', JSON.stringify(settings)); } catch { /* the choice just will not be remembered */ }
}
$('options').append(...Object.entries(OPTIONS).map(([id, [title, ...choices]]) => {
  const g = document.createElement('div'), h = document.createElement('h3');
  g.setAttribute('role', 'group'); g.setAttribute('aria-labelledby', h.id = `o-${id}`); h.textContent = title;
  if (id === 'lines') h.append(Object.assign(document.createElement('small'), { textContent: '\u2605 best for your screen' }));
  g.append(h, ...choices.map(([v, text], i) => {
    const b = document.createElement('button'); b.textContent = text; b.dataset.id = id; b.dataset.n = i + 1;
    b.onclick = () => { play('tap'); change(id, v); apply[id](v); };
    return b;
  }));
  g.hidden = id === 'full' && !document.fullscreenEnabled; // iPhones cannot
  return g;
}));
// Esc leaves full screen without asking us, so follow what really happened.
document.addEventListener('fullscreenchange', () => change('full', Boolean(document.fullscreenElement)));
$('gear').onclick = $('go-settings').onclick = () => { play('tap'); showSettings(); $('settings').showModal(); };
$('quit').onclick = () => window.close();
if (web) { $('quit').hidden = true; settings.full = false; } // web version: a page cannot close its tab, or go full screen before a click

// Desktop version only: main.js passes the version number. The web version is always the newest; web.yml writes its date in the page.
const version = new URLSearchParams(location.search).get('version');
const showVersion = (more = '') => { $('version').textContent = `Version ${version}${more}`; };
async function checkUpdate() {
  try {
    const { tag_name } = await (await fetch('https://api.github.com/repos/danwij/starsystem/releases/latest', { cache: 'no-store', signal: AbortSignal.timeout(10000) })).json();
    if (!tag_name) return 'error'; // GitHub sent an error
    $('update').hidden = !newer(tag_name, version);
    return $('update').hidden ? 'newest' : 'old';
  } catch { return 'error'; } // no internet: play on
}
const showUpdate = text => { $('update').textContent = text; $('update').hidden = false; };
if (!web) { showVersion(); $('check').hidden = false; }
/** quiet: at every start of the game, where no internet is nothing to talk about. */
async function check(quiet) {
  showVersion(': checking...');
  showVersion({ newest: ' is the newest!', old: ' is not the newest', error: quiet ? '' : ': could not check. Is the internet on?' }[await checkUpdate()]);
}
$('check').onclick = () => { play('tap'); check(); };
$('settings-close').onclick = () => $('settings').close();
hint(); view.setLines(settings.lines); apply.music(settings.music);
if (settings.style === 'real') { // takes a few seconds: wait on the start screen instead of showing cartoons first
  document.body.classList.add('real');
  apply.style('real').finally(() => document.body.classList.remove('loading'));
} else document.body.classList.remove('loading');

// ---------------------------------------------------------------- start screen
/** kept: the saved game that `fill` brings back. */
function begin(fill, kept) {
  closeCard(); arm(null); tip(); toasts.length = 0; $('toast').hidden = true;
  view.clear(); world.clear(); // looks first, so nothing old flashes by
  world.trueScale = settings.scale === 'real'; // a saved game brings its own
  document.body.classList.remove('in-menu'); started = true; view.ctl.autoRotate = false;
  const name = fill?.(world);
  slot = kept || { id: Date.now(), name: fill === solar ? 'Our Solar System' : name || sillyName() };
  view.lookAtAll(world); play('drop');
  const how = matchMedia('(pointer: coarse)').matches ? 'Slide two fingers to move around!' : '';
  if (fill === solar) tip(how, 6000);
  if (fill === surprise) tip(`Welcome to ${name}! ${how}`, how ? 6000 : 4000);
  if (!fill) tip('Drag a star up into space!', 6000);
  else if (world.trueScale && !kept) tip('Real sizes and distances! Every dot is a world. Tap one to fly there.', 9000);
}
$('go-solar').onclick = () => begin(solar);
$('go-random').onclick = () => begin(surprise);
$('go-empty').onclick = () => begin(null);
$('home').onclick = () => { play('tap'); closeCard(); arm(null); showSaves(); document.body.classList.add('in-menu'); $('go-back').hidden = !started; };
showSaves();
$('go-back').onclick = () => { play('tap'); document.body.classList.remove('in-menu'); };
for (const [id, pic] of [['go-solar', 'ringed'], ['go-random', '#random'], ['go-empty', '#empty']]) setPic($(id).querySelector('canvas'), pic);

// ---------------------------------------------------------------- names next to things
const labels = [];
function drawLabels() {
  let n = 0;
  const taken = [], first = { star: 0, hole: 0, dead: 0, planet: 1, moon: 2, rock: 3 };
  if (names && !document.body.classList.contains('in-menu')) for (const b of [...world.bodies].sort((p, q) => first[p.group] - first[q.group])) {
    if (!['star', 'planet', 'moon', 'dead', 'hole'].includes(b.group) && b.kind !== 'comet' && b.kind !== 'city' && !b.shot && !b.named) continue;
    const s = view.screen(b); if (!s.on) continue;
    const d = Math.hypot(b.x - view.cam.position.x, b.y - view.cam.position.y, b.z - view.cam.position.z);
    if (b.group === 'moon' && d > (world.trueScale ? 5 : 60)) continue;
    const r = (b.seen || b.size) / d * innerHeight / 0.828, y = s.y + r + 4, half = b.name.length * 5;
    if (taken.some(t => Math.abs(t.x - s.x) < t.half + half && Math.abs(t.y - y) < 19)) continue; // no names on top of names
    taken.push({ x: s.x, y, half });
    const el = labels[n] ||= $('labels').appendChild(document.createElement('span')); n++;
    if (el.textContent !== b.name) el.textContent = b.name;
    el.hidden = false; el.style.transform = `translate(${s.x}px, ${y}px) translateX(-50%)`;
  }
  for (let i = n; i < labels.length; i++) labels[i].hidden = true;
}

// ---------------------------------------------------------------- go!
addEventListener('resize', () => view.resize());
addEventListener('contextmenu', e => e.preventDefault());
solar(world); view.clear(); view.lookAtAll(world);
view.ctl.autoRotate = true; view.ctl.autoRotateSpeed = 0.5;

let last = performance.now(), saved = 0;
const due = limiter();
function loop(now) {
  requestAnimationFrame(loop);
  if (!due(now, settings.fps)) return;
  // Right after loading, `now` can lie seconds before `last`. Without the max, time would stand still for that long.
  const real = Math.min(0.1, Math.max(0, now - last) / 1000); last = now;
  const rate = aim ? 0 : speed; // time waits while you aim
  const pace = Math.min(1, rate); // below normal speed the steps get smaller, not fewer, so everything still moves smoothly
  saved += real * (rate && Math.max(1, rate));
  let steps = 0;
  // Never fall behind for long: on a slow computer time simply runs slower.
  while (saved >= DT && steps < 32) { world.update(DT * pace, DT); saved -= DT; steps++; }
  if (steps === 32) saved = 0;
  if (card?.b?.gone) closeCard();
  showTemp();
  view.frame(world, real, steps * DT, follow, pace);
  drawLabels();
}
requestAnimationFrame(loop);

// main.js calls startFull (a page may not go full screen by itself), checkUpdate (at every start) and showUpdate. The rest is handy in the developer console.
window.game = { world, view, settings, startFull: () => apply.full(settings.full), checkUpdate: () => check(true), showUpdate };
