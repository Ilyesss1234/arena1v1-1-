import * as THREE from 'three';
import { io } from '/socket.io/socket.io.esm.min.js';
import * as G from '/shared/game.js';
import { makeCharacter, SKINS } from './character.js';

const $ = s => document.querySelector(s);
const DEFAULT_KEYS = { fwd: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', run: 'ShiftLeft', crouch: 'KeyC', fire: 'Mouse0', aim: 'Mouse2', reload: 'KeyR', w1: 'Digit1', w2: 'Digit2', w3: 'Digit3', wall: 'KeyQ', floor: 'KeyF', ramp: 'KeyE', mat: 'KeyV', cone: 'KeyX', edit: 'KeyG' };
const cfg = Object.assign({ q: 1, fov: 75, sens: 100, vol: 60, name: '', skin: 0, aimMode: 'hold', editRelease: true }, JSON.parse(localStorage.getItem('a1cfg') || '{}'));
cfg.keys = { ...DEFAULT_KEYS, ...(cfg.keys || {}) };
const save = () => localStorage.setItem('a1cfg', JSON.stringify(cfg));
const rnd = Math.random;

// ================= Render =================
const renderer = new THREE.WebGLRenderer({ canvas: $('#c'), antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const FOG = 0xbfe3f5;
scene.fog = new THREE.Fog(FOG, 40, 140);
const cam = new THREE.PerspectiveCamera(cfg.fov, 1, 0.1, 300);
const sky = document.createElement('canvas'); sky.width = 4; sky.height = 256;
{ const x = sky.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#3b8be0'); g.addColorStop(.6, '#9fd4f5'); g.addColorStop(1, '#e8f6ff'); x.fillStyle = g; x.fillRect(0, 0, 4, 256); }
scene.background = new THREE.CanvasTexture(sky); scene.background.colorSpace = THREE.SRGBColorSpace;
scene.add(new THREE.HemisphereLight(0xcfe9ff, 0x5a7a3a, 1.0));
const sun = new THREE.DirectionalLight(0xfff1d0, 1.5); sun.position.set(35, 55, 20);
Object.assign(sun.shadow.camera, { left: -58, right: 58, top: 58, bottom: -58, near: 5, far: 150 }); sun.shadow.bias = -0.0006;
scene.add(sun);

function applyQ() {
  const q = +cfg.q;
  renderer.setPixelRatio([0.7, 1, Math.min(devicePixelRatio, 1.5)][q]);
  renderer.shadowMap.enabled = q > 0; sun.castShadow = q > 0;
  sun.shadow.mapSize.set(q === 2 ? 2048 : 1024, q === 2 ? 2048 : 1024);
  if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  scene.fog.far = [90, 140, 200][q];
  cam.fov = cfg.fov; cam.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
  cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix();
  scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
}
addEventListener('resize', applyQ);

// ================= Texturas =================
function ctex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const T = {
  grass: ctex(128, 128, (x, w, h) => { x.fillStyle = '#62b247'; x.fillRect(0, 0, w, h); for (let i = 0; i < 700; i++) { x.fillStyle = `hsl(${85 + rnd() * 30} 50% ${32 + rnd() * 22}%)`; x.fillRect(rnd() * w, rnd() * h, 2, 4); } }),
  brick: ctex(128, 128, (x, w, h) => { x.fillStyle = '#b5523b'; x.fillRect(0, 0, w, h); x.strokeStyle = '#ead9c5'; x.lineWidth = 3; for (let r = 0; r < 8; r++) { const y = r * 16; x.beginPath(); x.moveTo(0, y); x.lineTo(w, y); x.stroke(); for (let c = 0; c < 4; c++) { const xx = c * 32 + (r % 2 ? 16 : 0); x.beginPath(); x.moveTo(xx, y); x.lineTo(xx, y + 16); x.stroke(); } } }),
  metal: ctex(64, 64, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#8996a3' : '#b6c1cc'; x.fillRect(i * 8, 0, 8, h); } }),
  conc: ctex(64, 64, (x, w, h) => { x.fillStyle = '#bcbfc5'; x.fillRect(0, 0, w, h); for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(0,0,0,${rnd() * .1})`; x.fillRect(rnd() * w, rnd() * h, 2, 2); } x.strokeStyle = '#8e929a'; x.lineWidth = 2; x.strokeRect(0, 0, w, h); }),
  wood: ctex(64, 64, (x, w, h) => { for (let i = 0; i < 4; i++) { x.fillStyle = i % 2 ? '#b57a3f' : '#d09858'; x.fillRect(0, i * 16, w, 15); } x.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 1; i < 4; i++) x.fillRect(0, i * 16 - 1, w, 2); }),
};
const smat = (k, sx, sy, color = 0xffffff, o = {}) => {
  const t = T[k].clone(); t.needsUpdate = true; t.repeat.set(sx, sy);
  return new THREE.MeshStandardMaterial({ map: t, color, roughness: 0.9, ...o });
};

// ================= Mundo =================
function wedge(len, wid, h) {
  const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(len, 0); s.lineTo(len, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: wid, bevelEnabled: false }); g.translate(-len / 2, 0, -wid / 2); return g;
}
const RAMP_ROT = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
const shadowed = m => { m.castShadow = m.receiveShadow = true; return m; };

function buildWorld() {
  const gT = T.grass.clone(); gT.needsUpdate = true; gT.repeat.set(20, 20);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(G.ARENA * 2, G.ARENA * 2), new THREE.MeshStandardMaterial({ map: gT, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const out = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: 0x4e9a3a, roughness: 1 }));
  out.rotation.x = -Math.PI / 2; out.position.y = -0.05; scene.add(out);
  // línea central y marcas del suelo
  const line = new THREE.Mesh(new THREE.PlaneGeometry(G.ARENA * 2, 0.5), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .35 }));
  line.rotation.x = -Math.PI / 2; line.position.y = 0.02; scene.add(line);
  for (const s of G.MAP) {
    if (s.t === 'box') {
      const w = s.x1 - s.x0, h = s.top - s.b, d = s.z1 - s.z0;
      const m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), smat(s.m, Math.max(1, w / 3), Math.max(1, h / 3), s.c)));
      m.position.set((s.x0 + s.x1) / 2, s.b + h / 2, (s.z0 + s.z1) / 2); scene.add(m);
      if (h > 2.5 && s.m !== 'metal') { // moldura del tejado
        const tr = shadowed(new THREE.Mesh(new THREE.BoxGeometry(w + .4, .35, d + .4), new THREE.MeshStandardMaterial({ color: 0x3a4150, roughness: .8 })));
        tr.position.set(m.position.x, s.top - .1, m.position.z); scene.add(tr);
      }
    } else {
      const m = shadowed(new THREE.Mesh(wedge(s.len, s.wid, s.h), smat(s.m, 1, 1)));
      m.position.set(s.x, s.b, s.z); m.rotation.y = RAMP_ROT[s.dir]; scene.add(m);
    }
  }
  // árboles (instanciados): trunk + 2 conos
  const spots = G.TREES.slice();
  for (let i = 0; i < 70; i++) { const a = rnd() * 6.283, r = 50 + rnd() * 55; spots.push([Math.cos(a) * r, Math.sin(a) * r]); }
  const tr = new THREE.InstancedMesh(new THREE.CylinderGeometry(.3, .4, 2.6, 6), new THREE.MeshStandardMaterial({ color: 0x7a5230 }), spots.length);
  const f1 = new THREE.InstancedMesh(new THREE.ConeGeometry(2.1, 3.2, 7), new THREE.MeshStandardMaterial({ color: 0x2f9a47, roughness: 1 }), spots.length);
  const f2 = new THREE.InstancedMesh(new THREE.ConeGeometry(1.5, 2.6, 7), new THREE.MeshStandardMaterial({ color: 0x3bb552, roughness: 1 }), spots.length);
  const M4 = new THREE.Matrix4();
  spots.forEach(([x, z], i) => {
    const s = .85 + rnd() * .5;
    tr.setMatrixAt(i, M4.compose(new THREE.Vector3(x, 1.3 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s)));
    f1.setMatrixAt(i, M4.compose(new THREE.Vector3(x, 3.6 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s)));
    f2.setMatrixAt(i, M4.compose(new THREE.Vector3(x, 5.5 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s)));
  });
  [tr, f1, f2].forEach(m => { m.castShadow = true; scene.add(m); });
  // montañas y nubes
  const mm = new THREE.MeshStandardMaterial({ color: 0x7e8fb0, roughness: 1, flatShading: true });
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * 6.283, h = 40 + rnd() * 40, c = new THREE.Mesh(new THREE.ConeGeometry(30 + rnd() * 20, h, 5), mm);
    c.position.set(Math.cos(a) * 170, h / 2 - 2, Math.sin(a) * 170); scene.add(c);
  }
  const cm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .9, fog: false });
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), cm);
    c.scale.set(14 + rnd() * 10, 3 + rnd() * 2, 7 + rnd() * 5); c.position.set((rnd() - .5) * 260, 60 + rnd() * 25, (rnd() - .5) * 260);
    c.userData.cloud = 1; scene.add(c);
  }
}
buildWorld();
const clouds = []; scene.traverse(o => { if (o.userData.cloud) clouds.push(o); });

// ================= Piezas construidas =================
const pieces = new Map(), occ = new Set(), pops = [], pending = new Map();
let solids = G.MAPSOLIDS.slice(), ctoken = 1, lastPlace = 0, edit = null;
const pieceMats = [smat('wood', 1, 1, 0xffffff), smat('conc', 1, 1, 0xdde3f0), smat('metal', 1, 1, 0xc9ddf5)];
const pieceMatsDS = pieceMats.map(m => { const c = m.clone(); c.side = THREE.DoubleSide; return c; });
const rampGeo = wedge(G.CELL, G.CELL, G.LVL); rampGeo.userData.shared = true;
const coneGeo = new THREE.ConeGeometry(2.83, G.CONE_H, 4); coneGeo.rotateY(Math.PI / 4); coneGeo.translate(0, G.CONE_H / 2, 0); coneGeo.userData.shared = true;
function rampCell(i, j) {
  const h0 = G.LVL * i / 2, h1 = G.LVL * (i + 1) / 2, sh = new THREE.Shape();
  sh.moveTo(0, 0); sh.lineTo(2, 0); sh.lineTo(2, h1); sh.lineTo(0, h0); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: 2, bevelEnabled: false }); g.translate(-2 + 2 * i, 0, -2 + 2 * j); return g;
}
function coneCell(col, row) {
  const xo = col ? 2 : -2, zo = row ? 2 : -2, h = G.CONE_H, A = [0, h, 0];
  const tri = [[A, [xo, 0, 0], [xo, 0, zo]], [A, [xo, 0, zo], [0, 0, zo]], [[0, 0, 0], [0, h, 0], [xo, 0, 0]], [[0, 0, 0], [0, h, 0], [0, 0, zo]]];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flat(2), 3)); g.computeVertexNormals(); return g;
}
function pieceGroup(p, ss) {
  const g = new THREE.Group(), mt = pieceMats[p.m], cx = p.gx * G.CELL, cz = p.gz * G.CELL, b = p.gy * G.LVL;
  const add = (geo, mm = mt) => { const m = shadowed(new THREE.Mesh(geo, mm)); g.add(m); return m; };
  if (p.t === 'wall' || p.t === 'floor') {
    const c = p.t === 'floor' ? [cx, b - .15, cz] : p.r === 0 ? [cx, b + 1.5, cz + 2] : [cx + 2, b + 1.5, cz];
    g.position.set(...c);
    for (const s of ss) { const m = add(new THREE.BoxGeometry(s.x1 - s.x0, s.top - s.b, s.z1 - s.z0)); m.position.set((s.x0 + s.x1) / 2 - c[0], (s.b + s.top) / 2 - c[1], (s.z0 + s.z1) / 2 - c[2]); }
  } else if (p.t === 'ramp') {
    g.position.set(cx, b, cz); g.rotation.y = RAMP_ROT[p.r];
    if (!p.mask) add(rampGeo); else for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) if (!((p.mask >> (i * 2 + j)) & 1)) add(rampCell(i, j));
  } else {
    g.position.set(cx, b, cz);
    if (!p.mask) add(coneGeo); else for (let row = 0; row < 2; row++) for (let col = 0; col < 2; col++) if (!((p.mask >> (row * 2 + col)) & 1)) add(coneCell(col, row), pieceMatsDS[p.m]);
  }
  return g;
}
const rebuildSolids = () => { solids = G.MAPSOLIDS.concat([...pieces.values()].flatMap(q => q.ss)); };
function disposeGroup(g) { scene.remove(g); g.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); }); }
// si una pared aparece sobre el jugador, lo empuja fuera (como Fortnite)
function ejectPlayer(ss) {
  for (const s of ss) {
    if (s.t !== 'box' || Math.min(s.x1 - s.x0, s.z1 - s.z0) > 1 || pos.y >= s.top - .05 || pos.y + 1.8 <= s.b + .05) continue;
    const x0 = s.x0 - .4, x1 = s.x1 + .4, z0 = s.z0 - .4, z1 = s.z1 + .4;
    if (pos.x <= x0 || pos.x >= x1 || pos.z <= z0 || pos.z >= z1) continue;
    const dl = pos.x - x0, dr = x1 - pos.x, db = pos.z - z0, df = z1 - pos.z, m = Math.min(dl, dr, db, df);
    if (m === dl) pos.x = x0 - .02; else if (m === dr) pos.x = x1 + .02; else if (m === db) pos.z = z0 - .02; else pos.z = z1 + .02;
  }
}
function addPiece(p, quiet) {
  const q = G.norm(p), ss = G.pieceSolids(q), key = G.occKey(q);
  ss.forEach(x => x.pid = p.id);
  const group = pieceGroup(q, ss); group.scale.setScalar(.9); scene.add(group); pops.push({ m: group, t: 0 });
  pieces.set(p.id, { p: q, ss, group, key }); occ.add(key); rebuildSolids(); ejectPlayer(ss);
  if (!quiet) { burst([group.position.x, group.position.y + 1, group.position.z], 10, G.MAT[q.m].c, 3); sfx('build', [group.position.x, group.position.y, group.position.z]); }
}
function delPiece(id, fx = true) {
  const q = pieces.get(id); if (!q) return;
  disposeGroup(q.group); pieces.delete(id); occ.delete(q.key); rebuildSolids();
  if (fx) burst([q.group.position.x, q.group.position.y + 1, q.group.position.z], 26, 0xcfcfcf, 5);
}
function applyEdit(id, mask) {
  const q = pieces.get(id); if (!q || q.p.mask === mask) return;
  disposeGroup(q.group); q.p.mask = mask; q.ss = G.pieceSolids(q.p); q.ss.forEach(x => x.pid = id);
  q.group = pieceGroup(q.p, q.ss); q.group.scale.setScalar(.9); scene.add(q.group); pops.push({ m: q.group, t: 0 });
  rebuildSolids(); burst([q.group.position.x, q.group.position.y + 1, q.group.position.z], 12, G.MAT[q.p.m].c, 3); sfx('build', [q.group.position.x, q.group.position.y, q.group.position.z]);
}
// fantasmas de previsualización
const ghostMat = new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: .45, depthWrite: false });
const ghostBox = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), ghostMat), ghostRamp = new THREE.Mesh(rampGeo, ghostMat), ghostCone = new THREE.Mesh(coneGeo, ghostMat);
for (const g of [ghostBox, ghostRamp, ghostCone]) { g.visible = false; scene.add(g); }
// cuadrícula de edición
const editGroup = new THREE.Group(); scene.add(editGroup);

// ================= Partículas, trazadores, sonido =================
const PN = 300, pp = new Float32Array(PN * 3), pc = new Float32Array(PN * 3), pv = new Float32Array(PN * 3), pl = new Float32Array(PN);
const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('color', new THREE.BufferAttribute(pc, 3));
const pts = new THREE.Points(pg, new THREE.PointsMaterial({ size: .22, vertexColors: true, transparent: true, depthWrite: false })); pts.frustumCulled = false; scene.add(pts);
let pi = 0; const col = new THREE.Color();
function burst(p, n, color, spd = 4) {
  col.set(color);
  for (let k = 0; k < n; k++) {
    const i = pi++ % PN; pp.set(p, i * 3); pc.set([col.r, col.g, col.b], i * 3);
    pv.set([(rnd() - .5) * spd, rnd() * spd, (rnd() - .5) * spd], i * 3); pl[i] = .5 + rnd() * .3;
  }
}
const tracers = [];
const tMat = new THREE.LineBasicMaterial({ color: 0xffe28a, transparent: true });
for (let i = 0; i < 24; i++) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), tMat.clone()); l.visible = false; l.frustumCulled = false; l.userData.life = 0; scene.add(l); tracers.push(l); }
let ti = 0;
function tracer(a, b) {
  const l = tracers[ti++ % tracers.length], p = l.geometry.attributes.position;
  p.setXYZ(0, ...a); p.setXYZ(1, ...b); p.needsUpdate = true; l.userData.life = .08; l.visible = true; l.material.opacity = 1;
}
let ac;
function tone(f0, f1, d, type = 'sine', g = .3) {
  const o = ac.createOscillator(), gn = ac.createGain(), t = ac.currentTime;
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d);
  gn.gain.setValueAtTime(g, t); gn.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(gn).connect(ac.destination); o.start(); o.stop(t + d);
}
function noise(d, g, f) {
  const n = ac.sampleRate * d | 0, b = ac.createBuffer(1, n, ac.sampleRate), a = b.getChannelData(0);
  for (let i = 0; i < n; i++) a[i] = (rnd() * 2 - 1) * (1 - i / n);
  const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), gn = ac.createGain(); s.buffer = b; fl.frequency.value = f; gn.gain.value = g;
  s.connect(fl).connect(gn).connect(ac.destination); s.start();
}
function sfx(type, at) {
  if (!+cfg.vol) return;
  ac ??= new AudioContext();
  let v = cfg.vol / 100;
  if (at) { const d = Math.hypot(at[0] - cam.position.x, at[1] - cam.position.y, at[2] - cam.position.z); v *= Math.max(.12, 1 - d / 70); }
  const gain = (g) => g * v;
  if (type === 'shoot0') { noise(.12, gain(.5), 2500); tone(220, 60, .1, 'square', gain(.15)); }
  else if (type === 'shoot1') { noise(.3, gain(.9), 1400); tone(120, 40, .25, 'sawtooth', gain(.2)); }
  else if (type === 'shoot2') { noise(.4, gain(.8), 4000); tone(300, 40, .35, 'sawtooth', gain(.25)); }
  else if (type === 'hit') tone(900, 400, .09, 'triangle', gain(.35));
  else if (type === 'hurt') tone(200, 80, .2, 'sawtooth', gain(.4));
  else if (type === 'reload') { tone(500, 300, .05, 'square', gain(.15)); setTimeout(() => tone(350, 600, .06, 'square', gain(.15)), 350); }
  else if (type === 'build') tone(140, 50, .15, 'sine', gain(.5));
  else if (type === 'tick') tone(660, 660, .08, 'sine', gain(.3));
  else if (type === 'go') tone(440, 880, .3, 'triangle', gain(.4));
}

// ================= Estado de juego =================
let sock = null, me = null, roomInfo = null, mode = 'menu', st = 'waiting', round = 1;
const pos = { x: 0, y: 0, z: 0 }; let vy = 0, grounded = true, yaw = Math.PI, pitch = 0, hp = 100, cr = false, run = false, speed = 0;
let wi = 0, ammo = G.WEAPONS.map(w => w.mag), reloading = false, sel = null, mat = 0, aimHeld = false, aimK = 0, aiming = false;
let scores = {}, locked = false, mouseDown = false, lastShot = 0, lastSend = 0, lastTick = -1;
const keys = {}, others = new Map();
let myChar = null, rotA = 0;

function setMyChar() {
  if (myChar) { scene.remove(myChar.root); myChar.dispose(); }
  myChar = makeCharacter(cfg.skin); scene.add(myChar.root); myChar.setWeapon(wi);
}
function otherOf(id) {
  let o = others.get(id);
  if (!o) {
    const info = roomInfo?.ps.find(p => p.id === id);
    o = { id, ch: makeCharacter(info?.skin ?? 1), x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, yaw: 0, ty2: 0, pitch: 0, hp: 100, cr: false, w: 0, fresh: true };
    scene.add(o.ch.root); others.set(id, o);
  }
  return o;
}
function clearOthers() { for (const o of others.values()) { scene.remove(o.ch.root); o.ch.dispose(); } others.clear(); }
function clearPieces() { cancelEdit(); pending.clear(); for (const id of [...pieces.keys()]) delPiece(id, false); }

// ================= UI =================
const show = (id, v = true) => $(id).classList.toggle('hidden', !v);
let errT; function err(msg) { let e = $('#err'); if (!e) { e = document.createElement('div'); e.id = 'err'; document.body.appendChild(e); } e.textContent = msg; e.classList.remove('hidden'); clearTimeout(errT); errT = setTimeout(() => e.classList.add('hidden'), 3500); }
let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => t.style.opacity = 0, 1800); }
function say(txt, ms = 1500) { $('#center').textContent = txt; clearTimeout(say.t); if (ms) say.t = setTimeout(() => $('#center').textContent = '', ms); }

$('#name').value = cfg.name;
$('#skins').innerHTML = SKINS.map((s, i) => `<button class="sk" data-i="${i}" title="${s.n}" aria-label="${s.n}"><i style="background:linear-gradient(135deg,#${s.shirt.toString(16).padStart(6, '0')} 50%,#${s.acc.toString(16).padStart(6, '0')} 50%)"></i></button>`).join('');
function markSkin() { document.querySelectorAll('.sk').forEach(b => b.classList.toggle('on', +b.dataset.i === +cfg.skin)); }
markSkin();
$('#skins').onclick = e => { const b = e.target.closest('.sk'); if (!b) return; cfg.skin = +b.dataset.i; save(); markSkin(); setMyChar(); };
$('#name').oninput = e => { cfg.name = e.target.value; save(); };
const who = () => ({ name: cfg.name || 'Jugador', skin: cfg.skin });

function connect() {
  if (sock) return sock;
  sock = io(); wireSocket(sock); return sock;
}
$('#bPlay').onclick = () => show('#modes');
$('#mClose').onclick = () => show('#modes', false);
$('#mQuick').onclick = () => { show('#modes', false); connect().emit('quick', who()); };
$('#mPriv').onclick = () => { show('#modes', false); connect().emit('create', who()); };
$('#mPrac').onclick = () => { show('#modes', false); connect().emit('practice', { ...who(), diff: +$('#diff').value }); };
$('#bJoin').onclick = () => { const c = $('#code').value.trim(); if (c.length < 4) return err('Escribe el código de la sala.'); connect().emit('join', { ...who(), code: c }); };
$('#code').onkeydown = e => { if (e.key === 'Enter') $('#bJoin').click(); };
const q = new URLSearchParams(location.search).get('sala'); if (q) { $('#code').value = q.toUpperCase().slice(0, 5); setTimeout(() => err('Pulsa «Unirse» para entrar a la sala ' + $('#code').value), 400); }

function openSettings() { $('#sQ').value = cfg.q; $('#sFov').value = cfg.fov; $('#sSens').value = cfg.sens; $('#sVol').value = cfg.vol; $('#sAim').value = cfg.aimMode; $('#sEdit').value = cfg.editRelease ? '1' : '0'; renderKeys(); show('#settings'); }
$('#bSet').onclick = $('#bPSet').onclick = openSettings;
$('#sClose').onclick = () => { rebinding = null; show('#settings', false); if (mode === 'game' && !locked && st !== 'over') show('#pause'); };
$('#sQ').onchange = e => { cfg.q = +e.target.value; save(); applyQ(); };
$('#sFov').oninput = e => { cfg.fov = +e.target.value; save(); cam.fov = cfg.fov; cam.updateProjectionMatrix(); };
$('#sSens').oninput = e => { cfg.sens = +e.target.value; save(); };
$('#sVol').oninput = e => { cfg.vol = +e.target.value; save(); };

$('#bCopy').onclick = () => navigator.clipboard?.writeText(roomInfo.code).then(() => toast('Código copiado'));
$('#bLink').onclick = () => navigator.clipboard?.writeText(`${location.origin}/?sala=${roomInfo.code}`).then(() => toast('Enlace copiado'));
$('#bLeave').onclick = $('#bQuit').onclick = $('#bMenu').onclick = toMenu;
$('#bResume').onclick = lock;
$('#bRematch').onclick = () => { sock.emit('rematch'); $('#bRematch').textContent = 'Esperando rival…'; $('#bRematch').disabled = true; };

function toMenu() {
  sock?.emit('leave'); mode = 'menu'; roomInfo = null; st = 'waiting'; me = null;
  document.exitPointerLock?.(); clearOthers(); clearPieces();
  ['#lobby', '#hud', '#pause', '#end'].forEach(i => show(i, false)); show('#menu');
  yaw = Math.PI; pitch = 0; sel = null; wi = 0; setMyChar();
}
function drawLobby() {
  const r = roomInfo; if (!r) return;
  $('#lTitle').textContent = r.mode === 'duel' ? 'Buscando rival' : 'Sala privada';
  $('#lCode').textContent = r.mode === 'private' ? r.code : '· · ·';
  $('#bCopy').classList.toggle('hidden', r.mode !== 'private'); $('#bLink').classList.toggle('hidden', r.mode !== 'private');
  $('#lPl').innerHTML = r.ps.map(p => `<div class="pl"><span>${p.name.replace(/[<>&]/g, '')}</span><span>${p.id === me ? 'Tú' : 'Listo'}</span></div>`).join('');
  $('#lMsg').textContent = r.mode === 'private' ? 'Comparte el código o el enlace. La partida empieza al entrar el segundo jugador.' : 'Esperando al segundo jugador…';
}
function enterGame() {
  mode = 'game'; ['#menu', '#lobby', '#end', '#modes'].forEach(i => show(i, false)); show('#hud'); buildHotbar(); show('#pause'); lock();
}
function lock() { $('#c').requestPointerLock?.(); }
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === $('#c');
  if (!locked) { aimHeld = false; mouseDown = false; cancelEdit(); }
  show('#pause', mode === 'game' && !locked && st !== 'over' && $('#settings').classList.contains('hidden') ? true : false);
});
$('#pause').addEventListener('click', e => { if (e.target.id === 'pause') lock(); });
$('#c').addEventListener('click', () => { if (mode === 'game' && !locked && st !== 'over') lock(); });

function buildHotbar() {
  const items = [['w1', 'Rifle'], ['w2', 'Escopeta'], ['w3', 'Sniper'], ['wall', 'Pared'], ['floor', 'Suelo'], ['ramp', 'Rampa'], ['cone', 'Cono']].map(([a, l]) => [nameOf(cfg.keys[a]), l]);
  hudCache = {};
  $('#hotbar').innerHTML = items.map((x, i) => `<div class="slot" data-i="${i}"><b>${x[0]}</b>${x[1]}</div>`).join('') + `<div class="slot mat" id="slotMat"><b></b><span>${nameOf(cfg.keys.mat)}</span></div>`;
}
let hudCache = {};
function hud() {
  const set = (k, id, v, fn) => { if (hudCache[k] !== v) { hudCache[k] = v; fn ? fn(v) : $(id).textContent = v; } };
  set('hp', '', hp, v => { $('#hp .bar i').style.width = v + '%'; $('#hpT').textContent = v; });
  const W = G.WEAPONS[wi];
  set('am', '#am', reloading ? '…' : ammo[wi]); set('am2', '#am2', ' / ' + W.mag); set('wn', '#wname', W.n);
  const opp = [...others.values()][0];
  set('eh', '', opp ? opp.hp : 100, v => $('#ebar i').style.width = v + '%');
  const sc = roomInfo ? roomInfo.ps.map(p => `${scores[p.id] || 0}`) : ['0', '0'];
  const myi = roomInfo ? roomInfo.ps.findIndex(p => p.id === me) : 0;
  const o = roomInfo?.ps.find(p => p.id !== me);
  set('sc', '#sc', `${scores[me] || 0} - ${o ? scores[o.id] || 0 : 0}`);
  set('rnd', '#rnd', `Ronda ${round} · ${o ? o.name : ''} · primero a 3`);
  const act = sel ? 3 + ['wall', 'floor', 'ramp', 'cone'].indexOf(sel) : wi;
  set('act', '', act, v => document.querySelectorAll('.slot').forEach((s, i) => s.classList.toggle('on', i === v)));
  set('mat', '', mat, v => { const b = $('#slotMat b'); if (b) b.style.background = '#' + G.MAT[v].c.toString(16).padStart(6, '0'); });
}

// ================= Red =================
function wireSocket(s) {
  s.on('connect_error', () => err('No se puede conectar con el servidor.'));
  s.on('err', m => err(m));
  s.on('queued', () => { me = s.id; roomInfo = { code: '', mode: 'duel', st: 'waiting', ps: [{ id: me, name: cfg.name || 'Jugador', skin: cfg.skin }] }; mode = 'lobby'; show('#menu', false); show('#lobby'); drawLobby(); });
  s.on('joined', d => { me = d.id; mode = 'lobby'; show('#menu', false); if (d.mode !== 'bots') show('#lobby'); });
  s.on('room', r => {
    roomInfo = r; st = r.st; if (mode === 'lobby') drawLobby();
    for (const id of [...others.keys()]) if (!r.ps.find(p => p.id === id)) { const o = others.get(id); scene.remove(o.ch.root); o.ch.dispose(); others.delete(id); }
    if (mode === 'game' && r.st === 'over') $('#bRematch').classList.toggle('hidden', r.ps.length < 2);
  });
  s.on('round', d => {
    scores = d.scores; round = d.n; clearPieces(); st = 'countdown'; hp = 100; reloading = false; ammo = G.WEAPONS.map(w => w.mag); wi = 0; sel = null; myChar.setWeapon(0);
    for (const p of d.ps) {
      if (p.id === me) { Object.assign(pos, { x: p.x, y: p.y, z: p.z }); yaw = p.yaw; pitch = 0; vy = 0; }
      else { const o = otherOf(p.id); Object.assign(o, { x: p.x, y: p.y, z: p.z, tx: p.x, ty: p.y, tz: p.z, yaw: p.yaw, ty2: p.yaw, hp: 100 }); o.ch.a.dead = false; o.ch.setWeapon(0); }
    }
    myChar.a.dead = false; $('#end').classList.add('hidden'); $('#bRematch').disabled = false; $('#bRematch').textContent = 'REVANCHA';
    if (mode !== 'game') enterGame(); else if (!locked) { show('#pause'); lock(); }
    say(`RONDA ${d.n}`, 1800);
  });
  s.on('snap', d => {
    const was = st; st = d.st;
    if (mode !== 'game') return;
    if (st === 'countdown') { const n = Math.ceil(d.t); if (n !== lastTick && n > 0) { lastTick = n; say(String(n), 900); sfx('tick'); } }
    if (was === 'countdown' && st === 'live') { say('¡YA!', 700); sfx('go'); lastTick = -1; }
    for (const p of d.p) {
      if (p.id === me) continue;
      const o = otherOf(p.id); o.tx = p.x; o.ty = p.y; o.tz = p.z; o.ty2 = p.yaw; o.pitch = p.pitch; o.hp = p.hp; o.cr = p.cr;
      if (o.w !== p.w) { o.w = p.w; o.ch.setWeapon(p.w); }
      o.ch.a.dead = p.hp <= 0; o.ch.a.aim = !!p.ad;
      if (o.fresh) { o.x = p.x; o.y = p.y; o.z = p.z; o.yaw = p.yaw; o.fresh = false; }
    }
  });
  s.on('ammo', d => { ammo = d.a; reloading = d.rl; if (d.w !== wi) { wi = d.w; myChar?.setWeapon(wi); } });
  s.on('fix', d => { Object.assign(pos, d); vy = 0; });
  s.on('shot', d => {
    const who = d.id === me ? { ch: myChar, p: pos } : others.get(d.id);
    let from = [pos.x, pos.y + 1.5, pos.z];
    if (who?.ch) { const v = new THREE.Vector3(); who.ch.muzzle.getWorldPosition(v); from = [v.x, v.y, v.z]; who.ch.a.kick = 1; }
    d.e.forEach((e, i) => { if (i < 4) tracer(from, e); });
    sfx('shoot' + d.w, from);
    if (d.id !== me) d.e.slice(0, 2).forEach(e => burst(e, 5, 0xe8e0c0, 3));
    else d.e.slice(0, 2).forEach(e => burst(e, 5, 0xe8e0c0, 3));
  });
  s.on('hit', d => {
    if (d.v === me) { hp = d.hp; $('#vig').style.opacity = 1; setTimeout(() => $('#vig').style.opacity = 0, 160); myChar.a.hit = 1; sfx('hurt'); if (hp <= 0) myChar.a.dead = true; }
    else { const o = others.get(d.v); if (o) { o.hp = d.hp; o.ch.a.hit = 1; burst([o.x, o.y + 1.3, o.z], 10, 0xff3355, 4); } }
    if (d.a === me) { const h = $('#hitm'); h.style.borderColor = d.head ? '#ff3355' : '#fff'; h.style.opacity = 1; setTimeout(() => h.style.opacity = 0, 130); sfx('hit'); }
  });
  s.on('rend', d => { scores = d.scores; say(d.w === me ? '¡RONDA GANADA!' : 'RONDA PERDIDA', 3000); });
  s.on('over', d => {
    scores = d.scores; st = 'over'; const win = d.w === me;
    $('#eTitle').textContent = win ? 'VICTORIA' : 'DERROTA'; $('#eTitle').className = win ? 'win' : 'lose';
    const o = roomInfo?.ps.find(p => p.id !== me);
    $('#eSub').textContent = d.forfeit ? 'Tu rival abandonó la partida.' : `Resultado final ${scores[me] || 0} - ${o ? scores[o.id] || 0 : 0}`;
    $('#bRematch').classList.toggle('hidden', !!d.forfeit); $('#bRematch').disabled = false; $('#bRematch').textContent = 'REVANCHA';
    show('#pause', false); show('#end'); document.exitPointerLock?.(); $('#center').textContent = '';
  });
  s.on('rmq', () => toast('Tu rival quiere la revancha'));
  s.on('bnew', d => {
    if (d.by === me && pending.has(d.c)) { // confirmación de una pieza que ya dibujé yo
      const tmp = pending.get(d.c); pending.delete(d.c); const q = pieces.get(tmp);
      if (q) { pieces.delete(tmp); pieces.set(d.id, q); q.ss.forEach(x => x.pid = d.id); return; }
    }
    if (!pieces.has(d.id)) addPiece(d);
  });
  s.on('brej', d => { const tmp = pending.get(d.c); if (tmp !== undefined) { pending.delete(d.c); delPiece(tmp, false); } });
  s.on('bdel', d => delPiece(d.id));
  s.on('bedit', d => applyEdit(d.id, d.mask));
  s.on('bfix', d => applyEdit(d.id, d.mask));
  s.on('bhit', d => { const q = pieces.get(d.id); if (q) burst([q.group.position.x, q.group.position.y + 1, q.group.position.z], 6, 0xdddddd, 3); });
  s.on('bclear', () => clearPieces());
  s.on('disconnect', () => { if (mode !== 'menu') { err('Conexión perdida con el servidor.'); toMenu(); } });
}

// ================= Entrada y teclas configurables =================
const crossEl = $('#cross'), scopeEl = $('#scope');
const ACTIONS = [['fwd', 'Avanzar'], ['back', 'Retroceder'], ['left', 'Izquierda'], ['right', 'Derecha'], ['jump', 'Saltar'], ['run', 'Correr'], ['crouch', 'Agacharse'],
  ['fire', 'Disparar / colocar'], ['aim', 'Apuntar'], ['reload', 'Recargar'], ['w1', 'Rifle'], ['w2', 'Escopeta'], ['w3', 'Francotirador'],
  ['wall', 'Pared'], ['floor', 'Suelo'], ['ramp', 'Rampa'], ['cone', 'Cono'], ['edit', 'Editar'], ['mat', 'Cambiar material']];
const NAMES = { Space: 'Espacio', ShiftLeft: 'Shift izq.', ShiftRight: 'Shift der.', ControlLeft: 'Ctrl izq.', ControlRight: 'Ctrl der.', AltLeft: 'Alt izq.', AltRight: 'Alt der.', Mouse0: 'Clic izq.', Mouse1: 'Clic central', Mouse2: 'Clic der.', Mouse3: 'Botón lateral 1', Mouse4: 'Botón lateral 2', CapsLock: 'Bloq Mayús', Backquote: 'º', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
const nameOf = c => NAMES[c] || c.replace(/^Key|^Digit|^Numpad/, '');
const K = a => !!keys[cfg.keys[a]];
const actOf = c => Object.keys(cfg.keys).find(a => cfg.keys[a] === c);
let rebinding = null;
function renderKeys() {
  $('#keysList').innerHTML = ACTIONS.map(([a, l]) => `<div class="kr"><span>${l}</span><button data-a="${a}" class="${rebinding === a ? 'cap' : ''}">${rebinding === a ? 'Pulsa una tecla…' : nameOf(cfg.keys[a])}</button></div>`).join('');
}
function renderTip() {
  const n = a => nameOf(cfg.keys[a]);
  $('#tip').textContent = `${n('fwd')}${n('left')}${n('back')}${n('right')} mover · Ratón apuntar · ${n('fire')} disparar · ${n('aim')} apuntar con mira · ${n('jump')} saltar · ${n('run')} correr · ${n('crouch')} agacharse · ${n('reload')} recargar · ${n('w1')}/${n('w2')}/${n('w3')} armas · ${n('wall')}/${n('floor')}/${n('ramp')}/${n('cone')} construir · ${n('edit')} editar (selecciona con clic y suelta) · ${n('mat')} material`;
}
$('#keysList').onclick = e => { const b = e.target.closest('button'); if (!b) return; rebinding = b.dataset.a; renderKeys(); };
$('#kReset').onclick = () => { cfg.keys = { ...DEFAULT_KEYS }; save(); renderKeys(); buildHotbar(); renderTip(); };
$('#sEdit').onchange = e => { cfg.editRelease = e.target.value === '1'; save(); };
$('#sAim').onchange = e => { cfg.aimMode = e.target.value; save(); aimHeld = false; };
function assign(code) {
  const a = rebinding; rebinding = null;
  if (code !== 'Escape') { const other = actOf(code); if (other && other !== a) cfg.keys[other] = cfg.keys[a]; cfg.keys[a] = code; save(); }
  renderKeys(); buildHotbar(); renderTip();
}
function press(code) {
  keys[code] = true;
  if (mode !== 'game' || !locked) return;
  const a = actOf(code); if (!a) return;
  const sw = i => { sel = null; cancelEdit(); if (i !== wi) { wi = i; reloading = false; myChar.setWeapon(i); sock.emit('weapon', i); } };
  if (a === 'w1') sw(0); else if (a === 'w2') sw(1); else if (a === 'w3') sw(2);
  else if (a === 'reload') { if (!reloading && ammo[wi] < G.WEAPONS[wi].mag) { sock.emit('reload'); sfx('reload'); } }
  else if (a === 'mat') mat = (mat + 1) % 3;
  else if (a === 'wall' || a === 'floor' || a === 'ramp' || a === 'cone') { cancelEdit(); sel = sel === a ? null : a; if (sel) place(); }
  else if (a === 'edit') { if (edit) { if (!cfg.editRelease) finishEdit(true); } else startEdit(); }
  else if (a === 'fire') { mouseDown = true; if (edit) edit.last = -1; else if (sel) place(); }
  else if (a === 'aim') { if (edit) edit.sel = 0; else aimHeld = cfg.aimMode === 'toggle' ? !aimHeld : true; }
}
function release(code) {
  keys[code] = false; const a = actOf(code);
  if (a === 'fire') mouseDown = false;
  if (a === 'edit' && edit && cfg.editRelease) finishEdit(true);
  if (a === 'aim' && cfg.aimMode !== 'toggle') aimHeld = false;
}
addEventListener('keydown', e => {
  if (rebinding) { e.preventDefault(); e.stopPropagation(); assign(e.code); return; }
  if (e.target.tagName === 'INPUT' || e.repeat) return;
  if (mode === 'game' && locked && actOf(e.code)) e.preventDefault();
  press(e.code);
}, true);
addEventListener('keyup', e => release(e.code));
addEventListener('mousedown', e => {
  if (rebinding) {
    e.preventDefault(); e.stopPropagation(); assign('Mouse' + e.button);
    addEventListener('click', ev => { ev.stopPropagation(); ev.preventDefault(); }, { capture: true, once: true }); return;
  }
  if (!locked || mode !== 'game') return;
  e.preventDefault(); press('Mouse' + e.button);
}, true);
addEventListener('mouseup', e => release('Mouse' + e.button));
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => { for (const k in keys) keys[k] = false; aimHeld = false; mouseDown = false; });
addEventListener('mousemove', e => {
  if (!locked) return;
  const k = .0022 * cfg.sens / 100 * (cam.fov / cfg.fov);
  yaw -= e.movementX * k; pitch = Math.max(-1.2, Math.min(1.2, pitch - e.movementY * k));
});

// ================= Construcción y edición =================
let lastR = 0;
function dirIdx() { // dirección cardinal con histéresis para que no "salte" cerca de las diagonales
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), near = Math.abs(fz) > Math.abs(fx) ? (fz > 0 ? 0 : 2) : (fx > 0 ? 1 : 3), d = G.DIRS[lastR];
  if (near !== lastR && d[0] * fx + d[1] * fz > .62) return lastR;
  return lastR = near;
}
function buildTarget() {
  const r = dirIdx(), [dx, dz] = G.DIRS[r], gx0 = Math.round(pos.x / G.CELL), gz0 = Math.round(pos.z / G.CELL), gyC = Math.floor((pos.y + .3) / G.LVL);
  let gx = gx0 + dx, gz = gz0 + dz, gy = gyC;
  if (sel === 'wall') { gx = gx0; gz = gz0; }                       // pared: borde de tu casilla hacia donde miras
  else if (sel === 'floor' || sel === 'cone') {
    if (pitch > .35) { gx = gx0; gz = gz0; gy = gyC + 1; }          // mirando arriba: techo sobre ti
    else if (pitch < -.3) { /* mirando abajo: mismo nivel, casilla de delante */ }
    else gy = gyC + 1;                                               // de frente: casilla de delante a altura de pared
  }
  const q = G.norm({ t: sel, gx, gy, gz, r, mask: 0 }), ss = G.pieceSolids(q);
  const ok = Math.abs(q.gx) <= 9 && Math.abs(q.gz) <= 9 && q.gy >= 0 && q.gy <= 7 && !occ.has(G.occKey(q)) && G.placeOk(ss);
  return { q, ss, ok };
}
function place() { // colocación instantánea: se dibuja ya y el servidor la confirma o la rechaza
  if (st !== 'live' || hp <= 0 || !sel) return;
  const t = buildTarget(); if (!t.ok) return;
  const c = ctoken++, tmp = -c; pending.set(c, tmp);
  addPiece({ ...t.q, id: tmp, m: mat });
  sock.emit('build', { t: t.q.t, gx: t.q.gx, gy: t.q.gy, gz: t.q.gz, r: t.q.r, m: mat, c });
  myChar.a.build = 1; lastPlace = performance.now();
}
function rayBox(o, d, c, m = 0) {
  let t0 = 0, t1 = 100;
  for (const [oo, dd, lo, hi] of [[o[0], d[0], c.x0 - m, c.x1 + m], [o[1], d[1], c.y0 - m, c.y1 + m], [o[2], d[2], c.z0 - m, c.z1 + m]]) {
    if (Math.abs(dd) < 1e-8) { if (oo < lo || oo > hi) return -1; continue; }
    let a = (lo - oo) / dd, b = (hi - oo) / dd; if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return -1;
  }
  return t0;
}
function startEdit() {
  if (st !== 'live' || hp <= 0 || edit) return;
  const r = G.castRay([cam.position.x, cam.position.y, cam.position.z], camDir(), [...pieces.values()].flatMap(q => q.ss), [], 16);
  const q = r.k === 's' && pieces.get(r.s.pid);
  if (!q) { toast('Apunta a una estructura para editarla'); return; }
  if (r.s.pid < 0) return; // aún sin confirmar por el servidor
  sel = null; mouseDown = false;
  const cells = G.cellBoxes(q.p);
  edit = { id: r.s.pid, q, cells, sel: 0, hover: -1, last: -1, val: true, meshes: [], sig: '' };
  for (const c of cells) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(c.x1 - c.x0 + .06, c.y1 - c.y0 + .06, c.z1 - c.z0 + .06), new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: .18, depthTest: false, depthWrite: false }));
    m.position.set((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2, (c.z0 + c.z1) / 2); m.renderOrder = 10; editGroup.add(m); edit.meshes.push(m);
  }
}
function cancelEdit() {
  if (!edit) return;
  for (const m of edit.meshes) { editGroup.remove(m); m.geometry.dispose(); m.material.dispose(); }
  edit = null;
}
function finishEdit(apply) { // EDIT ON RELEASE: al soltar la tecla se aplica solo
  const e = edit; if (!e) return; cancelEdit();
  if (!apply || !e.sel) return;
  const q = pieces.get(e.id); if (!q) return;
  const mask = q.p.mask ^ e.sel;
  if (mask >= G.fullMask(q.p.t)) { toast('No puedes eliminar toda la pieza'); return; }
  applyEdit(e.id, mask); sock.emit('edit', { id: e.id, mask }); myChar.a.build = 1;
}
function updateEdit() {
  const e = edit; if (!e) return;
  if (!pieces.has(e.id)) { cancelEdit(); return; }
  const o = [cam.position.x, cam.position.y, cam.position.z], d = camDir(); let best = -1, bt = 1e9;
  e.cells.forEach((c, i) => { const t = rayBox(o, d, c, .12); if (t >= 0 && t < bt) { bt = t; best = i; } });
  e.hover = best;
  if (!mouseDown) e.last = -1;
  else if (best >= 0 && best !== e.last) {
    if (e.last === -1) e.val = !((e.sel >> best) & 1); // el primer clic decide si se marca o se desmarca al arrastrar
    e.sel = e.val ? e.sel | (1 << best) : e.sel & ~(1 << best); e.last = best;
  }
  const mask = e.q.p.mask, sig = `${e.sel}|${best}|${mask}`;
  if (sig === e.sig) return; e.sig = sig;
  e.meshes.forEach((m, i) => {
    const hole = (mask >> i) & 1, pick = (e.sel >> i) & 1, mt = m.material;
    if (pick) { mt.color.set(hole ? 0x44ff88 : 0xff4466); mt.opacity = .6; }      // verde: se restaura · rojo: se elimina
    else if (hole) { mt.color.set(0x222233); mt.opacity = .35; }
    else { mt.color.set(0x66ccff); mt.opacity = .16; }
    if (i === best) { mt.color.lerp(new THREE.Color(0xffe066), .6); mt.opacity = Math.min(.8, mt.opacity + .25); }
  });
}

// ================= Disparo =================
const camDir = () => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
function aimDir() {
  const d = camDir(), o = [cam.position.x, cam.position.y, cam.position.z];
  const tg = [...others.values()].filter(x => x.hp > 0).map(x => ({ id: x.id, x: x.x, y: x.y, z: x.z, h: x.cr ? 1.2 : 1.8 }));
  const r = G.castRay(o, d, solids, tg, 150), eye = [pos.x, pos.y + (cr ? 1.1 : 1.55), pos.z];
  const v = [r.p[0] - eye[0], r.p[1] - eye[1], r.p[2] - eye[2]], l = Math.hypot(...v) || 1;
  return v.map(c => c / l);
}
function tryFire(now) {
  const W = G.WEAPONS[wi];
  if (st !== 'live' || hp <= 0 || sel || edit || reloading || now - lastShot < W.rate * 1000) return;
  if (ammo[wi] <= 0) { sock.emit('reload'); sfx('reload'); lastShot = now + 500; return; }
  lastShot = now; ammo[wi]--; sock.emit('shoot', { d: aimDir(), ads: aimK > .6 });
}

// ================= Bucle =================
function physics(dt) {
  const can = st === 'live' && hp > 0 && locked;
  let mx = 0, mz = 0, f = 0;
  if (can) {
    f = (K('fwd') ? 1 : 0) - (K('back') ? 1 : 0); const r = (K('right') ? 1 : 0) - (K('left') ? 1 : 0);
    if (f || r) { const l = Math.hypot(f, r); mx = (-Math.sin(yaw) * f + Math.cos(yaw) * r) / l; mz = (-Math.cos(yaw) * f - Math.sin(yaw) * r) / l; }
  }
  cr = can && K('crouch'); run = can && K('run') && f > 0 && !cr && aimK < 0.3;
  const sp = (cr ? 3 : run ? 9 : 6) * (1 - 0.3 * aimK), ox = pos.x, oz = pos.z;
  G.step(pos, solids, mx * sp * dt, mz * sp * dt);
  pos.x = Math.max(-38.6, Math.min(38.6, pos.x)); pos.z = Math.max(-38.6, Math.min(38.6, pos.z));
  speed += (Math.hypot(pos.x - ox, pos.z - oz) / dt - speed) * Math.min(1, dt * 12);
  if (can && K('jump') && grounded) { vy = 8.5; grounded = false; }
  let g = G.groundAt(pos, solids);
  if (grounded && vy <= 0 && pos.y - g < 0.4) pos.y = g;
  vy -= 26 * dt; pos.y += vy * dt; g = G.groundAt(pos, solids);
  if (pos.y <= g) { pos.y = g; vy = 0; grounded = true; } else grounded = false;
}
function updateCam(dt) {
  aiming = aimHeld && st === 'live' && hp > 0 && !sel && locked;
  aimK += ((aiming ? 1 : 0) - aimK) * Math.min(1, dt * 10);
  const hy = pos.y + (cr ? 1.2 : 1.65), d = camDir(), rx = Math.cos(yaw), rz = -Math.sin(yaw), side = .6 - .15 * aimK;
  const ox = pos.x + rx * side, oz = pos.z + rz * side;
  let dist = 3.4 - 1.7 * aimK; const r = G.castRay([ox, hy, oz], [-d[0], -d[1], -d[2]], solids, [], dist + .3);
  if (r.k !== 'n') dist = Math.max(.6, r.t - .3);
  cam.position.set(ox - d[0] * dist, Math.max(.3, hy - d[1] * dist), oz - d[2] * dist);
  cam.rotation.set(pitch, yaw, 0, 'YXZ');
  const tf = cfg.fov * (1 - aimK * (wi === 2 ? .72 : .35));
  if (Math.abs(cam.fov - tf) > .05) { cam.fov += (tf - cam.fov) * Math.min(1, dt * 12); cam.updateProjectionMatrix(); }
  const scope = wi === 2 && aimK > .85;
  scopeEl.classList.toggle('hidden', !scope); myChar.root.visible = !scope;
  crossEl.style.transform = `translate(-50%,-50%) scale(${1 - .4 * aimK})`; crossEl.style.opacity = scope ? 0 : 1;
}
function updateGhost() {
  ghostBox.visible = ghostRamp.visible = ghostCone.visible = false;
  if (!sel || mode !== 'game' || hp <= 0 || edit) return;
  const t = buildTarget(), c = t.ss[0];
  ghostMat.color.set(t.ok ? 0x66ccff : 0xff5577);
  if (c.t === 'box') { ghostBox.visible = true; ghostBox.scale.set(c.x1 - c.x0, c.top - c.b, c.z1 - c.z0); ghostBox.position.set((c.x0 + c.x1) / 2, (c.b + c.top) / 2, (c.z0 + c.z1) / 2); }
  else if (c.t === 'ramp') { ghostRamp.visible = true; ghostRamp.position.set(c.x, c.b, c.z); ghostRamp.rotation.y = RAMP_ROT[c.dir]; }
  else { ghostCone.visible = true; ghostCone.position.set(c.x, c.b, c.z); }
}
const angLerp = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (mode === 'game') {
    physics(dt);
    if (mouseDown && sel && now - lastPlace > 70) place();
    if (mouseDown && !sel && !edit) tryFire(now);
    if (edit) updateEdit();
    if (now - lastSend > 50 && st === 'live') { lastSend = now; sock.emit('state', { x: pos.x, y: pos.y, z: pos.z, yaw, pitch, cr, ad: aimK > .5 }); }
    updateCam(dt); updateGhost(); hud();
    const a = myChar.a; Object.assign(a, { speed, air: !grounded, crouch: cr, pitch, dead: hp <= 0, aim: aimK > .5 });
    myChar.root.position.set(pos.x, pos.y, pos.z); myChar.root.rotation.y = yaw; myChar.update(dt);
    for (const o of others.values()) {
      const k = Math.min(1, dt * 14), px = o.x, pz = o.z;
      o.x += (o.tx - o.x) * k; o.y += (o.ty - o.y) * k; o.z += (o.tz - o.z) * k; o.yaw = angLerp(o.yaw, o.ty2, k);
      const sp = Math.hypot(o.x - px, o.z - pz) / dt;
      Object.assign(o.ch.a, { speed: o.ch.a.speed + (sp - o.ch.a.speed) * .2, air: o.y - G.groundAt(o, solids) > .3, crouch: o.cr, pitch: o.pitch });
      o.ch.root.position.set(o.x, o.y, o.z); o.ch.root.rotation.y = o.yaw; o.ch.update(dt);
    }
  } else {
    rotA += dt * .35; const cx = 0, cz = -32;
    cam.position.set(cx + Math.sin(rotA) * 4.2 + 1.2, 1.7, cz + Math.cos(rotA) * 4.2); cam.lookAt(cx - 1.4, 1.2, cz);
    myChar.root.position.set(cx, 0, cz); myChar.root.rotation.y = Math.PI; myChar.a.pitch = 0; myChar.update(dt);
  }
  for (const p of pops) { p.t += dt * 12; p.m.scale.setScalar(Math.min(1, .9 + p.t * .1)); }
  while (pops.length && pops[0].t >= 1) pops.shift();
  for (let i = 0; i < PN; i++) {
    if (pl[i] <= 0) { pp[i * 3 + 1] = -50; continue; }
    pl[i] -= dt; pv[i * 3 + 1] -= 12 * dt; for (let c = 0; c < 3; c++) pp[i * 3 + c] += pv[i * 3 + c] * dt;
  }
  pg.attributes.position.needsUpdate = true; pg.attributes.color.needsUpdate = true;
  for (const l of tracers) if (l.visible) { l.userData.life -= dt; l.material.opacity = Math.max(0, l.userData.life / .08); if (l.userData.life <= 0) l.visible = false; }
  for (const c of clouds) { c.position.x += dt * 1.2; if (c.position.x > 150) c.position.x = -150; }
  renderer.render(scene, cam);
}

applyQ(); setMyChar(); renderTip(); requestAnimationFrame(frame);
window.__arena = { get state() { return { mode, st, hp, pos, ammo, scores }; } };
