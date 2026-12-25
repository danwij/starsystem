// Turns the world into pictures. Reads bodies, never changes the rules.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { KINDS, SHOTS } from './catalog.js';
import { MIRROR, WIDE, parentOf, hostOf, pull, dist } from './physics.js';
import { EDGE, TRUE_EDGE } from './world.js';
import { wheelBoost } from './settings.js';
import * as S from './shaders.js';

const { G } = S;
// Flat colours should come out exactly as written, so three's colour conversions are off.
THREE.ColorManagement.enabled = false;

const ball = new THREE.SphereGeometry(1, 48, 32), quad = new THREE.PlaneGeometry(2, 2);
const cone = new THREE.CylinderGeometry(1, 0.12, 1, 24, 1, true).translate(0, 0.5, 0);
const rand = (a, b) => a + Math.random() * (b - a);

function lumpGeo(seed, sx = 1, sy = 1, sz = 1, detail = 2) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 0.82 + 0.2 * Math.sin(v.x * 3.1 + seed) * Math.cos(v.y * 2.7 + seed * 2) + 0.12 * Math.sin(v.z * 5 + seed * 3);
    p.setXYZ(i, v.x * k * sx, v.y * k * sy, v.z * k * sz);
  }
  g.computeVertexNormals(); // unshared corners, so this gives flat facets
  return g;
}
const lump = lumpGeo(1), cigar = lumpGeo(4, 2.2, 0.55, 0.6);
const roundLump = lumpGeo(1, 1, 1, 1, 12), roundCigar = lumpGeo(4, 2.2, 0.55, 0.6, 12); // for the realistic style

const mesh = (geo, mat, scale = 1, order = 0) => { const m = new THREE.Mesh(geo, mat); m.scale.setScalar(scale); m.frustumCulled = false; m.renderOrder = order; return m; };

/** A bunch of round puffs drawn in one go. */
class Puffs extends THREE.Mesh {
  constructor(n, alpha) {
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(quad.index.clone()); g.setAttribute('position', quad.attributes.position.clone()); // own copies: dispose() deletes them
    super(g, S.puffMat(alpha));
    this.p = new Float32Array(n * 4); this.c = new Float32Array(n * 4);
    g.setAttribute('iP', new THREE.InstancedBufferAttribute(this.p, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('iC', new THREE.InstancedBufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0; this.frustumCulled = false;
  }
  put(i, x, y, z, s, col, glow = 0) { this.p.set([x, y, z, s], i * 4); this.c.set([col.r, col.g, col.b, glow], i * 4); }
  flush(n) { this.geometry.instanceCount = n; this.geometry.attributes.iP.needsUpdate = this.geometry.attributes.iC.needsUpdate = true; }
}

function cloudPuffs(skin, group) {
  const n = 90, c = skin.c.map(x => new THREE.Color(x)), puffs = new Puffs(n, skin.dense ? 0.92 : 0.5);
  for (let i = 0; i < n; i++) {
    let x, y, z, s, k;
    const a = rand(0, 6.283), h = rand(-1, 1), f = Math.sqrt(1 - h * h);
    if (skin.shape === 'shell') { // hourglass: hot blue-green inside, cooler red outside, like real ones
      const out = i % 3 ? 0.62 : 0.95; k = out > 0.8 ? 2 + (i % 2) : i % 2;
      const w = 0.55 + 0.45 * Math.abs(h); x = Math.cos(a) * f * out * w * 1.2; z = Math.sin(a) * f * out * w * 1.2; y = h * out; s = rand(0.12, 0.2);
    } else if (skin.shape === 'threads') { const r = rand(0.7, 1); x = Math.cos(a) * f * r; z = Math.sin(a) * f * r; y = h * r; s = rand(0.06, 0.17); k = i % 4; }
    else if (skin.shape === 'pillars') { const t = i % 3, up = Math.random(); x = (t - 1) * 0.55 + rand(-0.12, 0.12) + up * 0.15; z = rand(-0.15, 0.15) + (t - 1) * 0.2; y = up * (1.5 - t * 0.3) - 0.7; s = rand(0.16, 0.26) * (1.15 - up * 0.35); k = up > 0.75 ? 3 : Math.floor(up * 3); }
    else { const r = Math.cbrt(Math.random()) * 0.85; x = Math.cos(a) * f * r * 1.15; z = Math.sin(a) * f * r; y = h * r * 0.6; s = rand(0.18, 0.38) * (1.2 - r * 0.6); k = r < 0.35 ? 3 : i % 3; }
    puffs.put(i, x, y, z, s, c[k]);
  }
  puffs.flush(n); puffs.renderOrder = 3; group.add(puffs);
}

/** Solar panels all around, with gaps to look through. */
function panelGeo() {
  const g = new THREE.IcosahedronGeometry(1, 5), p = g.attributes.position, v = [0, 1, 2].map(() => new THREE.Vector3()), mid = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    v.forEach((c, k) => c.fromBufferAttribute(p, i + k)); mid.copy(v[0]).add(v[1]).add(v[2]).divideScalar(3);
    const size = Math.sin(i * 12.9898) > 0.6 ? 0 : 0.86;
    v.forEach((c, k) => { c.lerpVectors(mid, c, size); p.setXYZ(i + k, c.x, c.y, c.z); });
  }
  return g;
}

/** What is built around a star, `shell` = 1 away from its middle. */
function megaLook(id) {
  const g = new THREE.Group();
  if (id === 'dyson') g.add(mesh(panelGeo(), S.metalMat('#7488a6', '#ffcf66')));
  if (id === 'ringworld') {
    const land = new THREE.CylinderGeometry(1, 1, WIDE * 2, 160, 1, true), n = land.attributes.normal;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), 0, -n.getZ(i)); // the ground faces the star
    const ground = mesh(land, S.worldMat(KINDS.living.skin, 3)); ground.material.side = THREE.BackSide;
    const hull = S.metalMat('#8d9db3'); hull.side = THREE.FrontSide;
    g.add(ground, mesh(new THREE.CylinderGeometry(1.003, 1.003, WIDE * 2, 160, 1, true), hull));
    for (const y of [-WIDE, WIDE]) { const wall = mesh(new THREE.TorusGeometry(1, 0.008, 6, 160).rotateX(Math.PI / 2), S.metalMat('#d5deea')); wall.position.y = y; g.add(wall); }
  }
  if (id === 'engine') { // light bounces off the mirror and leaves on the other side, so the star is pushed towards the mirror: +x
    g.add(mesh(new THREE.SphereGeometry(1, 40, 14, 0, 2 * Math.PI, 0, Math.acos(MIRROR)).rotateZ(-Math.PI / 2), S.metalMat('#7c8da6', '#fff3c4')));
    const beam = mesh(cone, S.beamMat('#ffe08a'), 1, 4); beam.rotation.z = Math.PI / 2; beam.scale.set(0.7, 3, 0.7); g.add(beam);
  }
  return g;
}

/** Builds the picture of one kind of body with radius 1. `look.tick` animates it. */
export function makeLook(b) {
  const k = KINDS[b.kind], skin = b.skin || k.skin, look = new THREE.Group(), parts = {};
  const spin = new THREE.Group(), tilt = new THREE.Group();
  tilt.rotation.z = skin.tilt || 0; tilt.add(spin); look.add(tilt);
  const ink = (geo, color, px) => { if (S.real) return; const m = mesh(geo, S.inkMat(color, px)); spin.add(m); };
  const ring = (colors, thin) => {
    const m = mesh(new THREE.RingGeometry(1.35, 2.25, 96, 1), S.ringMat(colors, 1.35, 2.25)); m.rotation.x = Math.PI / 2;
    m.material.uniforms.uThin.value = thin ? 1 : 0; tilt.add(m); return parts.ring = m;
  };
  const beams = (color, len, wide, parent) => { for (const s of [1, -1]) { const m = mesh(cone, S.beamMat(color), 1, 4); m.scale.set(wide, len * s, wide); parent.add(m); } };

  switch (skin.t) {
    case 'star': {
      const m = mesh(ball, S.starMat(skin, b.seed, k.dim)); spin.add(m);
      ink(ball, new THREE.Color(skin.c[0]).multiplyScalar(0.55), 1);
      const wide = k.group === 'dead' ? 4.5 : k.dim ? 1.5 : 2.1;
      look.add(parts.halo = mesh(quad, S.haloMat(skin.c[1], 1 / wide, k.dim ? 0.5 : 1), wide, 2));
      if (k.disc) { const d = mesh(new THREE.RingGeometry(1.4, 4, 96, 1), S.discMat(['#7d4a3a', '#b87550', '#e8b07a'], 1.4, 4, 0)); d.rotation.x = Math.PI / 2; d.rotation.y = 0.12; look.add(d); }
      if (k.jets) beams('#ffb08a', 7, 0.7, look);
      if (k.beams) { parts.axis = new THREE.Group(); parts.axis.rotation.z = 0.7; beams('#9ff6ff', 26, 3.2, parts.axis); spin.add(parts.axis); }
      if (k.field) { // magnetic loops: r = L sin^2(angle), the true shape of a magnet's field
        const m2 = new THREE.MeshBasicMaterial({ color: '#ff8fc4' });
        for (const L of [2.6, 4.2]) for (let i = 0; i < 6; i++) {
          const pts = Array.from({ length: 25 }, (_, j) => { const t = 0.35 + (Math.PI - 0.7) * j / 24, r = L * Math.sin(t) ** 2; return new THREE.Vector3(r * Math.sin(t), r * Math.cos(t), 0); });
          const loop = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.045, 5), m2); loop.rotation.y = i * Math.PI / 3 + L; spin.add(loop);
        }
      }
      break;
    }
    case 'hole': {
      look.add(mesh(ball, S.blackMat()));
      look.add(mesh(quad, S.photonMat(skin.c[1]), 1.32));
      const d = mesh(new THREE.RingGeometry(1.55, 4.6, 128, 1), S.discMat(skin.c, 1.55, 4.6, 1)); d.rotation.set(Math.PI / 2 - 0.12, 0.16, 0); look.add(d);
      if (k.jets) beams('#9fd4ff', 13, 0.9, look);
      break;
    }
    case 'worm': look.add(mesh(quad, S.wormMat(skin.c))); look.add(mesh(quad, S.haloMat(skin.c[1], 0.55, 0.8), 1.8, 2)); break;
    case 'cloud': cloudPuffs(skin, spin); break;
    case 'galaxy': {
      const disc = (x, s, turn, rx, ry) => { const m = mesh(quad, S.galaxyMat(skin.c, turn), s, -1); m.position.x = x; m.rotation.set(rx, ry, 0.4); look.add(m); };
      if (skin.two) { disc(-0.42, 0.72, 1, -0.7, 0.3); disc(0.45, 0.55, -1, -1.0, -0.5); } else disc(0, 1, 1, -0.75, 0.25);
      break;
    }
    case 'cluster': {
      const c = skin.c.map(x => new THREE.Color(x)), p = new Puffs(220, 1);
      for (let i = 0; i < 220; i++) { const r = Math.random() ** 1.8, a = rand(0, 6.283), h = rand(-1, 1), f = Math.sqrt(1 - h * h); p.put(i, Math.cos(a) * f * r, h * r, Math.sin(a) * f * r, rand(0.014, 0.034), c[i % 3], 1); }
      p.flush(220); look.add(p); break;
    }
    case 'city': { // O'Neill's plan: a tube with long windows, and mirrors that throw sunlight in
      const hull = new THREE.CapsuleGeometry(0.3, 1.3, 6, 24);
      spin.add(mesh(hull, S.metalMat(skin.c[1]))); ink(hull);
      const dock = mesh(new THREE.TorusGeometry(0.42, 0.06, 8, 32), S.metalMat(skin.c[0])); dock.rotation.x = Math.PI / 2; dock.position.y = 0.72; spin.add(dock);
      for (let i = 0; i < 3; i++) {
        const side = new THREE.Group(), glass = mesh(new THREE.BoxGeometry(0.2, 1.1, 0.04), new THREE.MeshBasicMaterial({ color: skin.c[2] })), mirror = mesh(new THREE.BoxGeometry(0.3, 1.2, 0.02).translate(0, 0.6, 0), S.metalMat('#dfeaf5'));
        glass.position.z = 0.29; mirror.position.set(0, -0.6, 0.32); mirror.rotation.x = 0.5;
        side.rotation.y = i * Math.PI * 2 / 3; side.add(glass, mirror); spin.add(side);
      }
      break;
    }
    default: {
      const geo = skin.t === 'lump' ? (S.real ? roundLump : lump) : skin.t === 'cigar' ? (S.real ? roundCigar : cigar) : ball;
      spin.add(parts.world = mesh(geo, S.worldMat(skin, b.seed))); ink(geo);
      if (skin.ring || b.ring) ring(skin.ring || ['#c9c2b4', '#ece6d8', '#98a3ab'], skin.thin);
      if (k.comet) look.add(parts.coma = mesh(quad, S.haloMat('#8fdcf5', 0.2, 1), 3.4, 2));
    }
  }
  if (b.built) { look.add(parts.built = megaLook(b.built)); parts.built.scale.setScalar(2); }
  look.userData = { parts, tick(dt, t, w) {
    if (parts.built && b.built !== 'engine') parts.built.rotation.y += dt * 0.06;
    const speed = b.spin ?? (k.group === 'star' ? 0.12 : k.group === 'dead' ? 2.4 : k.group === 'cloud' ? 0.02 : 0.5);
    if (b.kind === 'visitor') spin.rotation.z += dt * 1.4;
    if (k.locked && G.uLN.value) spin.rotation.y = 0; else spin.rotation.y += dt * speed;
    if (parts.world) {
      const un = parts.world.material.uniforms;
      un.uHeat.value = b.heat ?? skin.heat ?? 0; un.uAurora.value = b.aurora || 0; un.uLife.value = (b.comfy || 0) > 12 ? 1 : 0;
    }
    if (parts.ring && b.ring && w) parts.ring.material.uniforms.uGrow.value = Math.min(1, (w.show - b.ring) / 2.5);
    if (parts.coma) parts.coma.visible = !w || b.sun > 0.15;
  } };
  return look;
}

/** Frees the graphics memory of a look, except shapes that every look shares. */
function dispose(o) { o.traverse(m => { if (!m.material) return; m.material.dispose(); if (![ball, quad, cone, lump, cigar, roundLump, roundCigar].includes(m.geometry)) m.geometry.dispose(); }); }

const CLOSEST = 2e-5, FARTHEST = 9000; // zooming in the realistic scale: from a comet of a few km to beyond Pluto
// How small things may look, as a part of their distance: far-away worlds are drawn a little too big, so small fingers can find them.
const LEAST = { planet: 0.0065, moon: 0.003, rock: 0.0035, dead: 0.004 };
const TRUE_LEAST = { star: 0.006, hole: 0.004, planet: 0.0035, moon: 0.0018, rock: 0.0018, dead: 0.004 }; // realistic scale: from afar everything is a dot

export class View {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.r.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.kept = []; this.thumbs = this.drawThumbs(); this.allThumbs = { false: this.thumbs };

    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(45, 1, 0.5, 5000);
    this.cam.position.set(0, 95, 170);
    this.ctl = new OrbitControls(this.cam, canvas);
    Object.assign(this.ctl, { enableDamping: true, dampingFactor: 0.08, minDistance: 5, maxDistance: 520, maxPolarAngle: 1.5, minPolarAngle: 0.08, zoomSpeed: 0.9, screenSpacePanning: false, maxTargetRadius: EDGE });
    const boost = wheelBoost();
    // Capture: before the controls use it. Firefox counts in lines, three per notch, but only if deltaMode is read first.
    canvas.addEventListener('wheel', e => { this.ctl.zoomSpeed = 0.9 * boost(e.timeStamp, (e.deltaMode ? 33 : 1) * e.deltaY); }, { capture: true, passive: true });
    this.sky = mesh(new THREE.SphereGeometry(1000, 32, 16), S.skyMat(), 1, -10);
    this.scene.add(this.sky);

    this.looks = new Map();
    this.origin = new THREE.Vector3();
    this.fx = []; this.waves = []; this.shake = 0; this.pace = 1;
    this.pool = new Puffs(3000, 1); this.parts = []; this.scene.add(this.pool);
    this.rockMeshes = [['#5c4b40', '#85705f', '#ad9680'], ['#6b8a9c', '#a5c6d4', '#e4f4fa']].map(c => {
      const m = new THREE.InstancedMesh(lump, S.worldMat({ t: 'lump', c }), 900), o = new THREE.InstancedMesh(lump, S.inkMat('#071019', 0.6), 900);
      o.instanceMatrix = m.instanceMatrix; m.frustumCulled = o.frustumCulled = false; this.scene.add(m, o);
      return [m, o];
    });
    this.lineGeo = new THREE.BufferGeometry();
    const N = 200, t = new Float32Array((N + 1) * 4), idx = [];
    for (let i = 0; i <= N; i++) { t.set([i / N * 2 * Math.PI, -1, i / N * 2 * Math.PI, 1], i * 4); if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    this.lineGeo.setAttribute('aT', new THREE.BufferAttribute(t, 2)); this.lineGeo.setIndex(idx);
    this.lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 6), 3));
    this.lines = []; this.zones = [];
    this.showOrbits = true; this.showZone = false;

    this.final = S.finalMat(null, null);
    this.final.uniforms.uNF.value.set(this.cam.near, this.cam.far);
    this.post = new THREE.Scene(); this.post.add(mesh(quad, this.final));
    this.flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.real = false; this.trueScale = false; this.setLines(0);
  }

  /** Cartoon or realistic. Afterwards `thumbs` has the button pictures in that style. */
  async setReal(on) {
    this.wantReal = on;
    if (on) await (this.warm ||= this.warmUp());
    if (this.wantReal !== on || on === S.real) return; // changed again while waiting, or already there
    S.setReal(on, this.scene); S.setReal(on, this.post);
    for (const l of this.looks.values()) { this.scene.remove(l); dispose(l); } // frame() builds them again
    this.looks.clear();
    this.pool.material.dispose(); this.pool.material = S.puffMat(1);
    for (const [, outline] of this.rockMeshes) outline.visible = !on;
    this.thumbs = this.allThumbs[on] ||= this.drawThumbs(); this.resize(); // drawing them changed the canvas size
    this.real = on;
  }

  /** Prepares every realistic shader in the background, so the game does not freeze. They are kept, or they would have to be made again. */
  warmUp() {
    const all = this.warmScene = new THREE.Scene();
    S.setReal(true);
    for (const [id, k] of Object.entries(KINDS)) if (!k.recipe || k.around) all.add(makeLook({ kind: k.around || id, built: k.around && id, seed: 0 }));
    all.add(mesh(ball, S.skyMat()), mesh(quad, S.shockMat('#fff')), mesh(quad, S.orbitMat()), mesh(quad, S.zoneMat()), new THREE.InstancedMesh(lump, S.worldMat({ t: 'lump', c: ['#fff'] }), 1));
    S.setReal(false);
    return this.r.compileAsync(all, this.cam);
  }

  /** How many lines of pixels to draw, whatever the size of the window. 0 (Auto): all the screen has, or fewer while the computer is too slow. */
  setLines(lines) {
    this.lines3d = lines;
    this.scale = 1; this.slow = 0; this.calm = 0; this.patience = 5;
    this.resize();
  }

  /** Auto: sharper or coarser, depending on how smoothly the game runs. */
  adapt(real) {
    this.slow = this.slow * 0.97 + (real > 0.045 ? 0.03 : 0);
    this.calm = this.slow < 0.1 && real < 0.036 ? this.calm + real : 0;
    const least = Math.min(1, 0.7 / devicePixelRatio);
    if (this.slow > 0.7 && this.scale > least) { this.scale = Math.max(least, this.scale * 0.75); this.patience *= 2; } // wait longer before each new try
    else if (this.calm > this.patience && this.scale < 1) this.scale = Math.min(1, this.scale / 0.75);
    else return;
    this.slow = this.calm = 0; this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.quality = Math.min(this.lines3d ? (this.lines3d + 0.01) / h : devicePixelRatio * this.scale, this.r.capabilities.maxTextureSize / Math.max(w, h)); // + 0.01: three.js rounds down. Older graphics cards have a limit.
    this.r.setPixelRatio(this.quality); this.r.setSize(w, h);
    this.r.getDrawingBufferSize(G.uRes.value);
    // Picture and depth are rebuilt together: resizing them in place leaves them out of step and draws nothing.
    this.rt?.depthTexture.dispose(); this.rt?.dispose();
    const { x, y } = G.uRes.value;
    this.rt = new THREE.WebGLRenderTarget(x, y, { samples: 4, depthTexture: new THREE.DepthTexture(x, y, THREE.UnsignedIntType) });
    this.final.uniforms.tScene.value = this.rt.texture; this.final.uniforms.tDepth.value = this.rt.depthTexture;
    G.uInk.value = 2.6 * this.quality;
    this.cam.aspect = w / h;
    this.cam.setViewOffset(w, h, 0, Math.min(80, h / 8), w, h); // the tray covers the bottom, so the middle of the picture sits a bit higher
  }

  // ---------------------------------------------------------------- tray pictures: the real thing, drawn small
  drawThumbs() {
    const out = {}, size = 176, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    this.r.setPixelRatio(1); this.r.setSize(size, size, false); G.uRes.value.set(size, size); G.uInk.value = 4;
    cam.position.set(0, 1.9, 7.2); cam.lookAt(0, 0, 0);
    G.uLN.value = 1; G.uL.value[0].set(-30, 28, 34, 0); G.uLB.value.fill(0); G.uON.value = 0;
    const wide = { ringed: 0.62, babystar: 0.42, blackhole: 0.38, quasar: 0.36, pulsar: 0.5, magnetar: 0.42, whitedwarf: 0.6, neutron: 0.5, asteroid: 1.1, comet: 0.62, visitor: 0.72, cluster: 1.5, galaxy: 1.6, crash: 1.5, moon: 0.95, dwarf: 1, wormhole: 1.3, dyson: 0.6, ringworld: 0.62, engine: 0.5, city: 1.6, supergiant: 1.35, redgiant: 1.25, reddwarf: 0.85 };
    for (const [id, k] of Object.entries({ ...KINDS, ...SHOTS })) {
      if (k.recipe && !k.around) continue;
      const g = makeLook({ kind: k.around || k.kind || id, built: k.around && id, skin: k.skin, seed: 7.3, sun: 1, heat: k.skin?.heat });
      g.scale.setScalar(wide[id] || wide[k.kind] * (k.r ? 0.25 + k.r * 2 : 1) || (k.group === 'cloud' ? 1.45 : 1.1)); g.userData.tick(1.2, 1, null); scene.add(g);
      if (id === 'engine') g.rotation.y = 0.7; // from the side its mirror is only a line
      this.r.setClearColor(0, 0); this.r.render(scene, cam);
      const c = document.createElement('canvas'); c.width = c.height = size;
      c.getContext('2d').drawImage(this.r.domElement, 0, 0); // same tick, so the picture is still there
      out[id] = c; scene.remove(g); this.kept.push(g); // not disposed: then its shaders would have to be made again, which takes Firefox most of a minute
    }
    G.uLN.value = 0;
    return out;
  }

  // ---------------------------------------------------------------- particles and effects
  /** Realistic scale: effects at b shrink as much as the thing they belong to, but stay big enough to see from afar. */
  fit(b, owner = b) { return this.trueScale ? Math.max(this.cam.position.distanceTo(b) / 150, owner.r / (KINDS[owner.kind]?.r || Infinity)) : 1; }

  spark(o) { if (this.parts.length >= 3000) this.parts.shift(); o.max = o.life; o.col = new THREE.Color(o.c); this.parts.push(o); }

  /** Where b is, seen from its owner in the last picture: that is what `along` moves on from. The owner may have flown far since then. */
  at(b) {
    const was = this.trueScale && this.looks.get(this.owner.id)?.position, o = this.owner;
    return was ? { x: b.x - o.x + was.x, y: b.y - o.y + was.y, z: b.z - o.z + was.z } : b;
  }

  burst(b, n, speed, colors, { size = 1, life = 2.5, glow = 0, flat = 0, base = null } = {}) {
    const on = this.trueScale ? base : null, fit = this.fit(b, this.owner);
    const [bx, by, bz] = base && !on ? [base.vx, base.vy, base.vz].map(v => v * this.pace) : [0, 0, 0];
    speed *= fit; size *= fit; b = this.at(b);
    for (let i = 0; i < n; i++) {
      const a = rand(0, 6.283), h = rand(-1, 1) * (1 - flat), f = Math.sqrt(1 - h * h), v = speed * rand(0.35, 1);
      this.spark({ x: b.x, y: b.y, z: b.z, vx: Math.cos(a) * f * v + bx, vy: h * v + by, vz: Math.sin(a) * f * v + bz,
        s: size * rand(0.5, 1.3), life: life * rand(0.5, 1.2), c: colors[i % colors.length], glow, on });
    }
  }

  ring3(b, size, color, life = 1.6) { size *= this.fit(b, this.owner); const m = mesh(quad, S.shockMat(color), 0.1, 5); m.position.copy(this.at(b)); this.scene.add(m); this.fx.push({ m, life, max: life, size, kind: 'shock', on: this.owner }); }
  glow(b, size, color, life = 1) { size *= this.fit(b, this.owner); const m = mesh(quad, S.haloMat(color, 0.05, 1.6), size, 5); m.position.copy(this.at(b)); this.scene.add(m); this.fx.push({ m, life, max: life, size, kind: 'glow', on: this.owner }); }
  beams(b, color, len, wide, life) {
    const fit = this.fit(b, this.owner); len *= fit; wide *= fit;
    const g = new THREE.Group(); g.position.set(b.x, b.y, b.z); g.rotation.set(0.35, 0, 0.25);
    for (const s of [1, -1]) { const m = mesh(cone, S.beamMat(color), 1, 5); m.scale.set(wide, len * s, wide); g.add(m); }
    this.scene.add(g); this.fx.push({ m: g, life, max: life, kind: 'beam' });
  }

  /** A glowing line from where shot b was last time to where it is now, as it can cross the whole sky between two pictures. */
  streak(b) {
    const { x, y, z } = b.tail, d = dist(b, b.tail), n = Math.min(300, Math.ceil(d * 1.5 / this.fit(b))), s = Math.max(Math.min(1.5, b.r * 0.5), this.cam.position.distanceTo(b) * 0.003); // wide enough to see from afar
    for (let i = 1; i <= n; i++) { const k = i / n; this.spark({ x: x + (b.x - x) * k, y: y + (b.y - y) * k, z: z + (b.z - z) * k, vx: 0, vy: 0, vz: 0, s, life: 1.5, c: b.skin.c[2], glow: 1 }); }
    b.tail = { x: b.x, y: b.y, z: b.z };
  }

  /** What each kind of world event looks like. */
  event(type, d) {
    const wide = this.trueScale ? 1.5 : d.r, small = this.fit(d.b || d, this.owner = d.a || d.shot && d.target || d.b || d); // see fit
    const fire = ['#ff6a2a', '#ffb03a', '#fff0a8', '#e0404f'];
    switch (type) {
      case 'wobble': d.wobble = 1; break;
      case 'hit': this.streak(d.shot); break;
      case 'lost': if (d.shot) this.streak(d); break;
      case 'smash': {
        const b = d.b, big = Math.min(5, Math.max(1, b.r)), c = b.skin.c.slice(0, 3);
        this.glow(b, 24 * big, '#ffcf8a', 1.4); this.ring3(b, 18 * big, '#ffd9a0', 1.8); this.shake = Math.min(1, 0.4 + big * 0.15);
        this.burst(b, 200, 7 * big, [...fire, ...c], { size: 0.45 * big, life: 3, base: b }); break;
      }
      case 'supernova': this.glow(d, 130, '#ffcf8a', 1.8); this.ring3(d, 120, '#ffd9a0', 2.6); this.burst(d, 260, 34, [...fire, '#6fd0ee'], { size: 2.6, life: 3 }); this.shake = 1; break;
      case 'hypernova': this.glow(d, 120, '#c7a8ff', 1.8); this.ring3(d, 110, '#d9c4ff', 2.4); this.beams(d, '#d3b8ff', 260, 14, 3.5); this.burst(d, 240, 34, ['#8c6cff', '#c9b0ff', '#ffffff', '#ff7ab0'], { size: 2.4, life: 3 }); this.shake = 1; break;
      case 'whitenova': this.glow(d, 110, '#cfeaff', 1.6); this.ring3(d, 100, '#e4f5ff', 2.2); this.burst(d, 230, 32, ['#ffffff', '#a8dcf8', '#ffd58a', '#f0904a'], { size: 2.2, life: 3 }); this.shake = 0.8; break;
      case 'kilonova': this.glow(d, 80, '#ffe08a', 1.5); this.ring3(d, 80, '#ffe9a8', 2); this.burst(d, 240, 26, ['#ffd23f', '#ffe98a', '#e0a020', '#c86bd6'], { size: 1.3, life: 3.4, glow: 1 }); this.beams(d, '#ffe9a8', 130, 7, 2.5); this.shake = 0.7; break;
      case 'nova': this.glow(d, 34, '#bfeaff', 1); this.ring3(d, 26, '#d5f3ff', 1.3); this.burst(d, 70, 13, ['#a8e4ff', '#ffffff', '#ffd98a'], { size: 0.8, life: 1.6, base: d }); break;
      case 'waves': for (let i = 0; i < 3; i++) this.waves.push({ x: d.x, y: d.y, z: d.z, t: -i * 0.55 }); this.ring3(d, 60, '#8fdcff', 1.5); break;
      case 'flash': this.glow(d, 45, '#d9e6ff', 1.2); this.ring3(d, 40, '#ffffff', 1.2); break;
      case 'shred': {
        const c = d.b.skin.c || fire, n = d.b.group === 'star' ? 170 : 40, s = d.b.group === 'star' ? 1.1 : 0.45;
        for (let i = 0; i < n; i++) this.spark({ from: { ...d.b, ...this.at(d.b) }, to: d.a, on: d.a, turn: rand(0.6, 2.2), lift: rand(-1, 1) * 0.6, s: s * small * rand(0.5, 1.2), delay: i / n * 2.4, life: rand(1.6, 2.6), c: c[i % c.length], glow: 1 });
        break;
      }
      case 'gulp': this.burst(d.b, 40, 9, fire, { size: 0.9, life: 1.3, base: d.a }); this.ring3(d.b, 12, '#ffd98a', 0.8); d.a.wobble = 0.5; break;
      case 'hug': this.glow(d.a, 60, '#ffe9b8', 1.3); this.burst(d.a, 120, 18, [...d.a.skin.c, ...d.b.skin.c], { size: 1.5, life: 1.8 }); break;
      case 'bonk': this.burst(d.b, 26, 7, ['#ffb35c', '#fff0c0', '#8d7a6c'], { size: 0.45, life: 1, base: d.a }); this.ring3(d.b, 5, '#fff0c0', 0.6); break;
      case 'pelt': this.burst(d.b, 8, 4, ['#ffb35c', '#fff0c0', '#8d7a6c'], { size: 0.3, life: 0.7, base: d.a }); this.ring3(d.b, 2.5, '#fff0c0', 0.4); break;
      case 'crash': this.glow(d.b, 22, '#ffb87a', 1); this.burst(d.b, 130, 9, [...fire, '#6b5a58', '#8d7a6c'], { size: 0.4, life: 3, base: d.a }); this.shake = 0.5; break;
      case 'graze': this.glow(d.b, 12, '#ffb87a', 0.7); this.burst(d.b, 60, 7, [...fire, '#8d7a6c'], { size: 0.35, life: 2, base: d.a }); this.shake = 0.25; break;
      case 'ring': this.burst(d.b, 50, 3, ['#cfd3da', '#9aa0ab', '#f2f2ee'], { size: 0.35, life: 1.8, flat: 0.8, base: d.a }); break;
      case 'jump': this.ring3(d, 11, '#a8ffe6', 0.7); break;
      case 'puff': this.burst(d, 120, 15, ['#f2785a', '#8af0d0', '#ffd0a0'], { size: 1.6, life: 2 }); break;
      case 'birth': this.glow(d, 30, '#ffd0a0', 1.4); this.burst(d, 40, 8, ['#ffb3b0', '#ffd9a0'], { size: 0.8, life: 1.5 }); break;
      case 'burst': this.burst(d, 40, 7, d.skin.c.slice(0, 3), { size: Math.min(2, wide * 0.4), life: 1.2 }); this.ring3(d, wide * 3 + 3, '#ffffff', 0.7); break;
      case 'radio': this.glow(d, 40, '#ff9fd0', 0.9); this.ring3(d, 70, '#ffc2e2', 1.3); this.ring3(d, 45, '#ffc2e2', 1); break;
      case 'flare': {
        const { b, target, speed } = d, a0 = target ? Math.atan2(target.z - b.z, target.x - b.x) : rand(0, 6.28);
        for (let i = 0; i < 150; i++) {
          const a = a0 + rand(-0.38, 0.38), v = speed * rand(0.75, 1.1), up = rand(-0.2, 0.2);
          const { x, y, z } = this.at(b);
          this.spark({ on: b, x: x + Math.cos(a) * b.r, y: y + up * b.r, z: z + Math.sin(a) * b.r, vx: Math.cos(a) * v, vy: up * v, vz: Math.sin(a) * v, grow: 1.2, s: rand(0.5, 1.1) * small, life: rand(1.2, 2.6), delay: rand(0, 0.4), c: b.skin.c[i % 3], glow: 1 });
        }
        this.glow(b, (this.trueScale ? b.seen / small : b.r) * 3.5, b.skin.c[1], 0.8);
      }
    }
  }

  /** Steady streams: comet tails, stolen gas, star wind, boiling giants. */
  emit(w, dt) {
    const stars = w.bodies.filter(b => b.warm);
    const away = (b, s) => { const d = dist(b, s) || 1; return [(b.x - s.x) / d, (b.y - s.y) / d, (b.z - s.z) / d]; };
    const q = this.trueScale ? 0 : this.pace, often = rate => Math.random() < rate * dt; // q: in the realistic scale streams go along with b (see on) instead of getting its speed
    for (const b of w.bodies) {
      const fit = this.fit(b), r = this.trueScale ? b.seen : b.r, on = this.trueScale ? b : null;
      if (b.shot && dist(b, b.tail) > 0.3 * fit) this.streak(b); // a slow one waits, or the trail would pile up
      const s = stars.length && (b.kind === 'comet' || b.boil) ? stars.reduce((p, q) => (dist(q, b) / q.warm < dist(p, b) / p.warm ? q : p)) : null;
      if (s && b.kind === 'comet' && b.sun > 0.15) {
        const [x, y, z] = away(b, s), k = Math.min(1.6, 0.5 + b.sun * 0.35);
        for (let i = 0; i < 3; i++) if (often(28)) this.spark({ x: b.x, y: b.y, z: b.z, vx: x * 24 * k * fit, vy: y * 24 * k * fit, vz: z * 24 * k * fit, s: rand(0.18, 0.4) * fit, life: 0.9 * k, c: '#7cd3ff', glow: 1, on });
        for (let i = 0; i < 3; i++) if (often(28)) this.spark({ x: b.x, y: b.y, z: b.z, vx: b.vx * q * 0.55 + (x * 8 * k + rand(-0.8, 0.8)) * fit, vy: b.vy * q * 0.55 + y * 8 * k * fit, vz: b.vz * q * 0.55 + (z * 8 * k + rand(-0.8, 0.8)) * fit, s: rand(0.3, 0.75) * fit, life: 1.7 * k, c: '#f5e3b8', on });
      }
      if (s && b.boil && often(45)) { const [x, y, z] = away(b, s); this.spark({ x: b.x + x * r, y: b.y + rand(-1, 1) * r * 0.6, z: b.z + z * r, vx: b.vx * q * 0.7 + x * 7 * fit, vy: y * 7 * fit, vz: b.vz * q * 0.7 + z * 7 * fit, s: rand(0.4, 0.9) * fit, life: 1.5, c: '#ffb39a', on }); }
      if (b.donor && often(70)) this.spark({ from: b.donor, to: b, live: 1, turn: 1.3, lift: rand(-0.4, 0.4), s: rand(0.3, 0.75) * fit, life: rand(1.4, 2), c: b.donor.skin.c[1], glow: 1 });
      if (KINDS[b.kind].wind && often(60)) { const a = rand(0, 6.28), h = rand(-1, 1), f = Math.sqrt(1 - h * h), v = 15 * fit; this.spark({ x: b.x + Math.cos(a) * f * r, y: b.y + h * r, z: b.z + Math.sin(a) * f * r, vx: b.vx * q + Math.cos(a) * f * v, vy: h * v, vz: b.vz * q + Math.sin(a) * f * v, grow: 1, s: rand(0.5, 1) * fit, life: 1.6, c: ['#a0b4ff', '#ff9ac0', '#e6e0ff'][Math.floor(rand(0, 3))], on }); }
    }
  }

  moveParticles(dt) {
    const keep = [], o = this.origin;
    // What an effect belongs to flies on, much faster than a close-up is wide, so take the effect along.
    const along = (e, p) => { const go = this.trueScale && e.on && this.looks.get(e.on.id)?.moved; if (go) { p.x += go.x; p.y += go.y; p.z += go.z; } };
    this.pool.position.copy(o);
    let n = 0;
    for (const p of this.parts) {
      along(p, p.from || p);
      if (p.delay > 0) { p.delay -= dt; keep.push(p); continue; }
      p.life -= dt; if (p.life <= 0) continue;
      const t = 1 - p.life / p.max;
      let s = p.s * Math.min(1, p.life / p.max * 2.2) * Math.min(1, t * 9 + 0.3) * (1 + (p.grow || 0) * t);
      if (p.to) { // gas falling along a curve and swirling in
        const a = p.from, b = p.to, dx = a.x - b.x, dz = a.z - b.z, d0 = Math.hypot(dx, dz);
        const start = Math.max(0, d0 - (p.live ? a.r * 0.9 : 0)), r = start * (1 - t) ** 1.4 + b.r * 1.3, ang = Math.atan2(dz, dx) - p.turn * 3.2 * t * t;
        p.x = b.x + Math.cos(ang) * r; p.z = b.z + Math.sin(ang) * r; p.y = b.y + (a.y - b.y) * (1 - t) + p.lift * (1 - t) * a.r * 0.5;
      } else { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
      this.pool.put(n++, p.x - o.x, p.y - o.y, p.z - o.z, s, p.col, p.glow || 0); keep.push(p);
    }
    this.parts = keep; this.pool.flush(n);
    this.fx = this.fx.filter(f => {
      f.life -= dt; const k = Math.max(0, f.life / f.max);
      along(f, f.m.position);
      if (f.kind === 'shock') { f.m.scale.setScalar(f.size * (1 - k * k) + 0.1); f.m.material.uniforms.uLife.value = k; }
      else if (f.kind === 'glow') f.m.material.uniforms.uPow.value = 1.6 * k;
      else f.m.children.forEach(c => { c.material.uniforms.uLife.value = Math.min(1, k * 2); });
      if (f.life > 0) return true;
      this.scene.remove(f.m); dispose(f.m); return false;
    });
  }

  // ---------------------------------------------------------------- every frame
  clear() {
    for (const l of this.looks.values()) { this.scene.remove(l); dispose(l); }
    this.looks.clear(); this.parts = []; this.waves = [];
    this.fx.forEach(f => { this.scene.remove(f.m); dispose(f.m); }); this.fx = [];
    const c = new THREE.Color().setHSL(rand(0.5, 0.62), 0.5, 0.2), un = this.sky.material.uniforms;
    un.uSeed.value = rand(0, 20);
    un.uC.value.forEach((x, i) => x.copy(c).multiplyScalar(0.85 + i * 0.3));
  }

  /** dt is show time (see World.update); worlds themselves move and turn `pace` times as fast. */
  frame(w, real, dt, follow, pace) {
    this.pace = pace; this.trueScale = w.trueScale;
    if (!this.lines3d) this.adapt(real); // before drawing: resizing wipes the canvas

    const t = G.uTime.value += dt || real * 0.15, cam = this.cam;
    // lights and shadow casters
    const stars = w.bodies.filter(b => b.warm).sort((a, b) => b.warm - a.warm).slice(0, S.MAX_LIGHTS);
    G.uLN.value = stars.length;
    stars.forEach((s, i) => { G.uLC.value[i].set(s.skin.c[1]); }); // their places follow below, when the camera is where it will be
    const solid = w.bodies.filter(b => b.group === 'planet' || b.group === 'moon' || b.group === 'dead' && !b.warm).slice(0, S.MAX_SHADOWS);
    G.uON.value = solid.length;

    for (const b of w.bodies) {
      let l = this.looks.get(b.id);
      const was = l ? l.position.clone() : b;
      const kind = b.kind + !!b.ring + (b.built || '');
      if (l && l.kind !== kind) { this.scene.remove(l); dispose(l); l = null; }
      if (!l) { l = makeLook(b); l.kind = kind; this.looks.set(b.id, l); this.scene.add(l); }
      l.position.set(b.x, b.y, b.z); l.moved = l.position.clone().sub(was);
      const far = l.position.distanceTo(cam.position);
      const least = (this.trueScale ? TRUE_LEAST : LEAST)[b.group] || 0;
      let s = Math.max(b.size, far * least);
      if (KINDS[b.kind].pulse) s *= 1 + 0.12 * Math.sin(w.t * 2.2);
      if (b.wobble > 0) { s *= 1 + 0.1 * Math.sin(t * 40) * b.wobble; if (!b.dying) b.wobble -= real; }
      l.scale.setScalar(s); b.seen = Math.max(s, b.shell < s * 3 ? b.shell : 0); // names and taps go with what surrounds a star closely
      l.userData.parts.built?.scale.setScalar(b.shell / s); // its own size, however big the star looks
      l.userData.tick(dt * pace, t, w);
      if (b.group === 'cloud' && b.fades) l.scale.multiplyScalar(1 + b.age / b.fades);
      if (b.group === 'cloud' && b.fades) l.traverse(m => { if (m.isMesh) m.material.uniforms.uAlpha.value = 0.5 * Math.min(1, (b.fades - b.age) / 20); });
    }
    for (const [id, l] of this.looks) if (!w.bodies.some(b => b.id === id)) { this.scene.remove(l); dispose(l); this.looks.delete(id); }

    const m4 = this.m4 ||= new THREE.Matrix4(), e = new THREE.Euler(), qn = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const count = [0, 0];
    for (const p of w.rocks) {
      if (p.dead) continue;
      const s = Math.max(p.size, v.set(p.x, p.y, p.z).distanceTo(cam.position) * 0.0011);
      m4.compose(v, qn.setFromEuler(e.set(p.spin + t * 0.3, p.spin * 2, 0)), sc.setScalar(s));
      this.rockMeshes[p.icy][0].setMatrixAt(count[p.icy]++, m4);
    }
    this.rockMeshes.forEach(([m, o], i) => { m.count = o.count = count[i]; m.instanceMatrix.needsUpdate = true; });

    // camera: glide to and stay with the followed body
    if (this.trueScale) { // in a close-up a world would be out of sight at once, so fly along with it, also when its card is closed
      const near = cam.position.distanceTo(this.ctl.target);
      if (follow) this.ride = follow;
      else if (this.ride && (near > this.ride.r * 1000 || this.ctl.target.distanceTo(this.ride) > near * 3)) this.ride = null; // zoomed out or moved away
      this.ctl.minDistance = Math.max(CLOSEST, this.ride ? this.ride.r * 1.6 : 0);
      const moved = this.ride && !this.ride.held && this.looks.get(this.ride.id)?.moved;
      if (moved) { this.ctl.target.add(moved); cam.position.add(moved); }
    }
    if (follow) {
      v.set(follow.x, follow.y, follow.z).sub(this.ctl.target);
      const k = this.near === follow.id ? 1 : 1 - Math.exp(-real * 5); // glide first, then hold on tight
      this.ctl.target.addScaledVector(v, k); cam.position.addScaledVector(v, k);
      if (v.length() < (this.trueScale ? cam.position.distanceTo(this.ctl.target) * 0.003 : 0.4)) this.near = follow.id;
      if (this.zoomTo) this.zoomStep(real);
    } else { this.near = 0; if (this.zoomTo) this.zoomStep(real); }
    this.ctl.update(real);

    // Graphics cards count in few digits. In the realistic scale everything is drawn as seen from the middle of the view, so small worlds far out do not shake.
    const o = this.trueScale ? this.origin.copy(this.ctl.target) : this.origin.set(0, 0, 0);
    this.scene.position.copy(o).negate();
    stars.forEach((s, i) => { G.uL.value[i].set(s.x - o.x, s.y - o.y, s.z - o.z, s.shell || 0); G.uLB.value[i] = S.BUILT.indexOf(s.built) + 1; });
    solid.forEach((b, i) => G.uO.value[i].set(b.x - o.x, b.y - o.y, b.z - o.z, b.size));
    if (this.trueScale) this.setDepth(Math.min(0.5, cam.position.distanceTo(o) * 0.15), 60000);
    this.moveParticles(dt);
    if (dt) this.emit(w, dt);
    this.drawPaths(w); this.drawZones(w);
    this.sky.position.copy(cam.position);

    const jolt = this.shake > 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches ? this.shake * 0.006 * cam.position.distanceTo(this.ctl.target) : 0;
    this.shake = Math.max(0, this.shake - real * 1.2);
    const save = cam.position.clone(); cam.position.x += rand(-jolt, jolt); cam.position.y += rand(-jolt, jolt); cam.updateMatrixWorld();

    this.lens(w, dt);
    if (this.trueScale) { cam.position.sub(o); cam.updateMatrixWorld(); }
    this.r.setRenderTarget(this.rt); this.r.setClearColor('#0b2233', 1); this.r.render(this.scene, cam);
    this.r.setRenderTarget(null); this.r.render(this.post, this.flatCam);
    cam.position.copy(save);
    if (this.trueScale) cam.updateMatrixWorld(); // names and taps need the real place
  }

  setDepth(near, far) {
    if (this.cam.near === near && this.cam.far === far) return;
    this.cam.near = near; this.cam.far = far; this.cam.updateProjectionMatrix(); this.final.uniforms.uNF.value.set(near, far);
  }

  zoomStep(real) {
    const d = this.cam.position.clone().sub(this.ctl.target), k = d.length();
    const next = k + (this.zoomTo - k) * (1 - Math.exp(-real * 4));
    this.cam.position.copy(this.ctl.target).add(d.multiplyScalar(next / k));
    if (Math.abs(next - this.zoomTo) < this.zoomTo * 0.02) this.zoomTo = 0;
  }
  zoom(f) { const d = this.zoomTo || this.cam.position.distanceTo(this.ctl.target); this.zoomTo = THREE.MathUtils.clamp(d * f, ...(this.trueScale ? [this.ctl.minDistance * 1.2, FARTHEST] : [6, 500])); }
  /** How close to get to b when visiting it. */
  closeUp(b) {
    const d = Math.max(b.r * (b.group === 'cloud' ? 4 : b.group === 'hole' ? 12 : 8), (b.shell || 0) * 3);
    return this.trueScale ? Math.min(FARTHEST, Math.max(CLOSEST * 1.2, d)) : Math.min(300, Math.max(9, d));
  }
  lookAtAll(w) {
    this.trueScale = w.trueScale;
    if (!w.trueScale) this.setDepth(0.5, 5000);
    Object.assign(this.ctl, w.trueScale ? { minDistance: CLOSEST, maxDistance: FARTHEST, maxTargetRadius: TRUE_EDGE } : { minDistance: 5, maxDistance: 520, maxTargetRadius: EDGE });
    const reach = Math.max(64, ...w.bodies.filter(b => b.group !== 'sky').map(b => Math.hypot(b.x, b.z) + b.r));
    this.ctl.target.set(0, 0, 0); this.near = 0; this.ride = null; this.zoomTo = 0;
    const d = Math.min(w.trueScale ? FARTHEST : 480, reach * 1.5 / Math.min(1, this.cam.aspect)); this.cam.position.set(0, d * 0.55, d * 0.835);
  }

  lens(w, dt) {
    const un = this.final.uniforms, v = new THREE.Vector3(), f = 1 / Math.tan(this.cam.fov * Math.PI / 360) / 2;
    let n = 0;
    for (const b of w.bodies) {
      if (n >= S.MAX_HOLES || b.group !== 'hole') continue;
      const z = -v.set(b.x, b.y, b.z).applyMatrix4(this.cam.matrixWorldInverse).z;
      if (z < this.cam.near * 2) continue;
      v.set(b.x, b.y, b.z).project(this.cam);
      un.uHole.value[n++].set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, b.seen * 1.75 / z * f, z);
    }
    un.uHN.value = n;
    this.waves = this.waves.filter(x => (x.t += dt) < 2.6);
    for (let i = 0; i < S.MAX_WAVES; i++) {
      const x = this.waves[i], o = un.uWave.value[i];
      if (!x || x.t < 0) { o.w = 0; continue; }
      v.set(x.x, x.y, x.z).project(this.cam);
      o.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, x.t * 0.6, v.z < 1 ? 0.02 * (1 - x.t / 2.6) : 0);
    }
  }

  /** The oval each world is following right now, worked out from its position and speed (Kepler). */
  drawPaths(w) {
    let n = 0;
    if (this.showOrbits) for (const b of w.bodies) {
      if (b.held || b.fades || !['planet', 'moon', 'rock'].includes(b.group)) continue;
      if (this.setPath(n, b, w)) n++;
    }
    for (let i = n; i < this.lines.length; i++) this.lines[i].visible = false;
  }
  setPath(i, b, w) {
    const p = parentOf(b, w.bodies); if (!p) return false;
    const h = hostOf(b, p, w.bodies), V = THREE.Vector3;
    const r = new V(b.x - h.x, b.y - h.y, b.z - h.z), v = new V(b.vx - h.vx, b.vy - h.vy, b.vz - h.vz), R = r.length();
    const mu = p.reach ? pull(p, R) * R * R : h.m, a = 1 / (2 / R - v.lengthSq() / mu);
    if (!(a > 0) || a > (this.trueScale ? TRUE_EDGE : 600)) return false;
    if (this.trueScale && this.cam.position.distanceTo(b) < a * 0.05) return false; // so close by, the corners of the line would show
    const H = new V().crossVectors(r, v), ev = new V().crossVectors(v, H).divideScalar(mu).addScaledVector(r, -1 / R), ecc = ev.length();
    if (ecc > 0.98) return false;
    const P = ecc > 1e-3 ? ev.divideScalar(ecc) : r.clone().normalize(), Q = H.normalize().cross(P), bb = a * Math.sqrt(1 - ecc * ecc);
    const l = this.lines[i] ||= (() => { const m = mesh(this.lineGeo, S.orbitMat(), 1, 1); this.scene.add(m); return m; })(), un = l.material.uniforms;
    un.uE.value = Math.atan2(r.dot(Q) / bb, r.dot(P) / a + ecc);
    un.uCen.value.set(h.x, h.y, h.z).sub(this.origin).addScaledVector(P, -a * ecc);
    un.uP.value.copy(P).multiplyScalar(a); un.uQ.value.copy(Q).multiplyScalar(bb);
    un.uCol.value.set(b.group === 'planet' ? b.skin.c[1] : '#bfe6f2').lerp(new THREE.Color('#ffffff'), 0.35);
    return l.visible = true;
  }

  drawZones(w) {
    const stars = this.showZone ? w.bodies.filter(b => b.warm && b.group === 'star' && b.built !== 'dyson') : [];
    stars.forEach((s, i) => {
      const z = this.zones[i] ||= (() => { const m = mesh(new THREE.RingGeometry(0.9, 1.4, 128, 1), S.zoneMat(), 1, 0); m.rotation.x = -Math.PI / 2; this.scene.add(m); return m; })();
      z.visible = true; z.position.set(s.x, s.y - 0.1, s.z); z.scale.setScalar(s.warm);
    });
    for (let i = stars.length; i < this.zones.length; i++) this.zones[i].visible = false;
  }

  // ---------------------------------------------------------------- pointer helpers
  ray(x, y) { const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), this.cam); return r.ray; }

  /** Where the pointer touches the flat "floor" that the planets move on. */
  floor(x, y, height = this.trueScale ? this.ctl.target.y : 0) {
    const ray = this.ray(x, y), p = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height), new THREE.Vector3());
    const t = this.ctl.target, far = this.trueScale ? this.cam.position.distanceTo(t) * 2 : 300;
    if (!p || p.distanceTo(t) > far * 1.4) { const d = ray.direction.clone().setY(0).normalize(); return { x: t.x + d.x * far, y: height, z: t.z + d.z * far }; }
    return { x: p.x, y: height, z: p.z };
  }
  far(x, y) { const d = this.ray(x, y).direction, far = 900 * this.skyScale, c = this.cam.position; return { x: c.x + d.x * far, y: c.y + d.y * far, z: c.z + d.z * far }; }
  /** Galaxies have to stay behind everything else. */
  get skyScale() { return this.trueScale ? 25 : 1; }

  screen(b) { const v = new THREE.Vector3(b.x, b.y, b.z).project(this.cam); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, on: v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 }; }

  /** Finds the body under the pointer, forgiving near misses. */
  pick(x, y, bodies) {
    const f = innerHeight / 2 / Math.tan(this.cam.fov * Math.PI / 360);
    let best = null, score = Infinity;
    for (const b of bodies) {
      const s = this.screen(b); if (!s.on) continue;
      const d = Math.hypot(b.x - this.cam.position.x, b.y - this.cam.position.y, b.z - this.cam.position.z);
      const r = (b.seen || b.size) / d * f * (b.group === 'hole' ? 1.6 : 1), off = Math.hypot(s.x - x, s.y - y);
      const big = b.group === 'cloud' || b.group === 'sky';
      const dot = this.trueScale && b.seen > b.size * 1.01 ? 0.5 - Math.min(r, 40) * 0.01 : 0; // a planet and its moons are one dot from afar: that is the planet
      const sc = off < r ? d * 1e-4 + dot + (big ? 50 : 0) : off - r < 20 && !big ? 1 + off - r : Infinity;
      if (sc < score) { score = sc; best = b; }
    }
    return best;
  }
}
