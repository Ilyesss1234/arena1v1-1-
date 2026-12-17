import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import * as G from './public/shared/game.js';

const app = express();
app.use(express.static('public'));
app.use('/three', express.static('node_modules/three'));
const http = createServer(app);
const io = new Server(http, { pingInterval: 5000, pingTimeout: 8000 });

const WIN = 3; // rondas para ganar la partida
const SP = [{ x: 0, z: -32, yaw: Math.PI }, { x: 0, z: 32, yaw: 0 }];
const rooms = new Map();
let queue = null;

const rc = () => {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c;
  do { c = Array.from({ length: 5 }, () => a[Math.random() * a.length | 0]).join(''); } while (rooms.has(c));
  return c;
};
const newP = (id, name, skin, bot = false) => ({
  id, bot, name: (String(name || 'Jugador').trim() || 'Jugador').slice(0, 14), skin: (skin | 0) & 3,
  x: 0, y: 0, z: 0, yaw: 0, pitch: 0, hp: 100, w: 0, ammo: G.WEAPONS.map(w => w.mag), rl: 0, last: 0,
  cr: false, score: 0, lt: Date.now(), rm: false, bt: 0, sd: 1, sdt: 0, nb: 0, ne: 0,
});
const newRoom = (mode) => {
  const r = { code: rc(), mode, ps: [], builds: new Map(), bid: 1, sol: null, state: 'waiting', t: 0, round: 1, diff: 1 };
  rooms.set(r.code, r); return r;
};
const solidsOf = r => r.sol || (r.sol = G.MAPSOLIDS.concat([...r.builds.values()].flatMap(p => p.ss)));
const emit = (r, e, d) => io.to(r.code).emit(e, d);
const scores = r => Object.fromEntries(r.ps.map(p => [p.id, p.score]));
const info = r => emit(r, 'room', {
  code: r.code, mode: r.mode, st: r.state,
  ps: r.ps.map(p => ({ id: p.id, name: p.name, skin: p.skin, score: p.score, bot: p.bot })),
});
const sendAmmo = p => { if (!p.bot) io.to(p.id).emit('ammo', { a: p.ammo, rl: p.rl > 0, w: p.w }); };

function join(s, r, name, skin, start = true) {
  const p = newP(s.id, name, skin);
  r.ps.push(p); s.join(r.code); s.data.rid = r.code;
  s.emit('joined', { id: s.id, code: r.code, mode: r.mode });
  info(r);
  if (start && r.ps.length === 2 && r.state === 'waiting') startMatch(r);
}
function startMatch(r) { r.round = 1; r.ps.forEach(p => { p.score = 0; p.rm = false; }); newRound(r); }
function newRound(r) {
  r.builds.clear(); r.sol = null; emit(r, 'bclear');
  r.ps.forEach((p, i) => {
    const s = SP[i];
    Object.assign(p, { x: s.x, y: 0, z: s.z, yaw: s.yaw, pitch: 0, hp: 100, ammo: G.WEAPONS.map(w => w.mag), rl: 0, cr: false, lt: Date.now() });
    sendAmmo(p);
  });
  r.state = 'countdown'; r.t = 3;
  emit(r, 'round', { n: r.round, scores: scores(r), ps: r.ps.map(p => ({ id: p.id, x: p.x, y: p.y, z: p.z, yaw: p.yaw })) });
  info(r);
}
function endRound(r, winner) {
  if (r.state !== 'live') return;
  winner.score++; r.state = 'roundEnd'; r.t = 3.5;
  emit(r, 'rend', { w: winner.id, scores: scores(r) });
}
function endMatch(r, winner, forfeit = false) {
  r.state = 'over';
  emit(r, 'over', { w: winner.id, scores: scores(r), forfeit });
  info(r);
}
function hurt(r, v, a, amt, head) {
  if (v.hp <= 0) return;
  amt = Math.max(1, Math.round(amt)); v.hp = Math.max(0, v.hp - amt);
  emit(r, 'hit', { v: v.id, a: a.id, hp: v.hp, amt, head });
  if (!v.hp) endRound(r, a);
}
function reload(p) {
  const W = G.WEAPONS[p.w];
  if (p.rl || p.ammo[p.w] >= W.mag) return;
  p.rl = Date.now() + W.reload * 1000; sendAmmo(p);
}

function fire(r, p, dir, now, ads = false) {
  const W = G.WEAPONS[p.w];
  if (p.rl || now - p.last < W.rate * 1000 - 40) return;
  if (!p.bot && p.ammo[p.w] <= 0) { reload(p); return; }
  p.last = now;
  if (!p.bot) { p.ammo[p.w]--; sendAmmo(p); }
  const o = [p.x, p.y + (p.cr ? 1.1 : 1.55), p.z], sol = solidsOf(r);
  const tg = r.ps.filter(q => q.id !== p.id && q.hp > 0).map(q => ({ id: q.id, x: q.x, y: q.y, z: q.z, h: q.cr ? 1.2 : 1.8 }));
  let sp0 = W.spread * (ads ? 0.35 : 1); if (W.id === 'sniper' && !ads) sp0 = 0.05;
  const sp = sp0 + (p.bot ? [0.06, 0.035, 0.02][r.diff] : 0), mult = p.bot ? [0.5, 0.65, 0.8][r.diff] : 1;
  const ends = [], dmg = new Map(), bdmg = new Map();
  for (let i = 0; i < W.pel; i++) {
    const v = dir.map(c => c + (Math.random() - 0.5) * 2 * sp), l = Math.hypot(...v), d = v.map(c => c / l);
    const h = G.castRay(o, d, sol, tg, 150);
    ends.push(h.p.map(c => +c.toFixed(2)));
    if (h.k === 'p') {
      const fall = W.pel > 1 ? Math.max(0.3, 1 - h.t / 40) : 1;
      const e = dmg.get(h.id) || { a: 0, head: false };
      e.a += W.dmg * fall * (h.head ? 1.5 : 1) * mult; e.head ||= h.head; dmg.set(h.id, e);
    } else if (h.k === 's' && h.s.pid) bdmg.set(h.s.pid, (bdmg.get(h.s.pid) || 0) + W.dmg * 0.8);
  }
  emit(r, 'shot', { id: p.id, e: ends, w: p.w });
  for (const [pid, a] of bdmg) {
    const pc = r.builds.get(pid); if (!pc) continue;
    pc.hp -= a;
    if (pc.hp <= 0) { r.builds.delete(pid); r.sol = null; emit(r, 'bdel', { id: pid }); } else emit(r, 'bhit', { id: pid, hp: pc.hp });
  }
  for (const [vid, e] of dmg) { const v = r.ps.find(q => q.id === vid); if (v) hurt(r, v, p, e.a, e.head); }
}

function bot(r, b, dt, now) {
  const h = r.ps.find(p => !p.bot);
  if (!h || h.hp <= 0 || b.hp <= 0) return;
  const sol = solidsOf(r);
  const dx = h.x - b.x, dz = h.z - b.z, d = Math.hypot(dx, dz) || 1;
  b.yaw = Math.atan2(-dx, -dz);
  const eye = [b.x, b.y + 1.55, b.z], dir = [h.x - eye[0], h.y + 1.2 - eye[1], h.z - eye[2]], L = Math.hypot(...dir);
  for (let i = 0; i < 3; i++) dir[i] /= L;
  b.pitch = Math.asin(dir[1]);
  b.sdt -= dt; if (b.sdt <= 0) { b.sd = Math.random() < 0.5 ? 1 : -1; b.sdt = 1 + Math.random() * 1.5; }
  const f = d > 16 ? 1 : d < 9 ? -1 : 0, sp = [3.5, 4.5, 5.5][r.diff] * dt;
  const mx = (dx / d) * f + (dz / d) * b.sd * 0.8, mz = (dz / d) * f - (dx / d) * b.sd * 0.8;
  const ox = b.x, oz = b.z;
  G.step(b, sol, mx * sp, mz * sp);
  if (Math.hypot(b.x - ox, b.z - oz) < sp * 0.3) { b.sd *= -1; b.sdt = 1; }
  b.x = Math.max(-38.5, Math.min(38.5, b.x)); b.z = Math.max(-38.5, Math.min(38.5, b.z));
  b.y = G.groundAt(b, sol);
  const hit = G.castRay(eye, dir, sol, [{ id: h.id, x: h.x, y: h.y, z: h.z, h: h.cr ? 1.2 : 1.8 }], 60);
  if (hit.k === 'p' && now - b.bt > [700, 450, 280][r.diff]) { b.bt = now; fire(r, b, dir, now); }
}

setInterval(() => {
  const now = Date.now(), dt = 0.05;
  for (const r of rooms.values()) {
    if (r.state === 'countdown') { r.t -= dt; if (r.t <= 0) { r.state = 'live'; r.ps.forEach(p => p.lt = now); } }
    else if (r.state === 'roundEnd') {
      r.t -= dt;
      if (r.t <= 0) { const w = r.ps.find(p => p.score >= WIN); if (w) endMatch(r, w); else { r.round++; newRound(r); } }
    } else if (r.state === 'live') {
      for (const p of r.ps) {
        if (p.rl && now >= p.rl) { p.rl = 0; p.ammo[p.w] = G.WEAPONS[p.w].mag; sendAmmo(p); }
        if (p.bot) bot(r, p, dt, now);
      }
    }
    emit(r, 'snap', {
      st: r.state, t: +r.t.toFixed(1),
      p: r.ps.map(p => ({ id: p.id, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), yaw: +p.yaw.toFixed(3), pitch: +p.pitch.toFixed(2), hp: p.hp, w: p.w, cr: p.cr, ad: !!p.ad, rl: p.rl > 0 })),
    });
  }
}, 50);

function leave(s) {
  if (queue && queue.s.id === s.id) queue = null;
  const r = rooms.get(s.data.rid); s.data.rid = null;
  if (!r) return;
  s.leave(r.code);
  r.ps = r.ps.filter(p => p.id !== s.id);
  const humans = r.ps.filter(p => !p.bot);
  if (!humans.length) { rooms.delete(r.code); return; }
  if (r.mode === 'bots') { rooms.delete(r.code); return; }
  if (['countdown', 'live', 'roundEnd'].includes(r.state)) endMatch(r, humans[0], true);
  else { r.state = r.state === 'over' ? 'over' : 'waiting'; info(r); }
}

io.on('connection', s => {
  const R = () => rooms.get(s.data.rid), P = () => R()?.ps.find(p => p.id === s.id);
  s.on('create', d => { leave(s); join(s, newRoom('private'), d?.name, d?.skin); });
  s.on('join', d => {
    leave(s);
    const r = rooms.get(String(d?.code || '').toUpperCase().trim());
    if (!r) return s.emit('err', 'Sala no encontrada. Revisa el código.');
    if (r.mode !== 'private' || r.ps.length >= 2 || r.state !== 'waiting') return s.emit('err', 'La sala está llena o la partida ya empezó.');
    join(s, r, d.name, d.skin);
  });
  s.on('quick', d => {
    leave(s);
    if (queue && queue.s.connected && queue.s.id !== s.id) {
      const q = queue; queue = null;
      const r = newRoom('duel'); join(q.s, r, q.name, q.skin); join(s, r, d?.name, d?.skin);
    } else { queue = { s, name: d?.name, skin: d?.skin }; s.emit('queued'); }
  });
  s.on('practice', d => {
    leave(s);
    const r = newRoom('bots'); r.diff = Math.max(0, Math.min(2, d?.diff | 0));
    join(s, r, d?.name, d?.skin, false);
    r.ps.push(newP('bot', 'BOT Rex', Math.random() * 4 | 0, true));
    info(r); startMatch(r);
  });
  s.on('state', d => {
    const r = R(), p = P();
    if (!r || !p || r.state !== 'live' || p.hp <= 0 || !d) return;
    const now = Date.now(), dt = Math.min(0.5, Math.max(0.016, (now - p.lt) / 1000)); p.lt = now;
    const x = +d.x, y = +d.y, z = +d.z;
    if (![x, y, z].every(Number.isFinite)) return;
    if (Math.hypot(x - p.x, z - p.z) > 11 * dt + 0.8 || y < -1 || y > 40 || y - p.y > 12 * dt + 3) { s.emit('fix', { x: p.x, y: p.y, z: p.z }); return; }
    p.x = Math.max(-38.6, Math.min(38.6, x)); p.z = Math.max(-38.6, Math.min(38.6, z)); p.y = y;
    p.yaw = +d.yaw || 0; p.pitch = Math.max(-1.3, Math.min(1.3, +d.pitch || 0)); p.cr = !!d.cr; p.ad = !!d.ad;
  });
  s.on('shoot', d => {
    const r = R(), p = P();
    if (!r || !p || r.state !== 'live' || p.hp <= 0 || !Array.isArray(d?.d) || d.d.length !== 3) return;
    const v = d.d.map(Number); if (!v.every(Number.isFinite)) return;
    const l = Math.hypot(...v); if (!l) return;
    fire(r, p, v.map(c => c / l), Date.now(), !!d.ads);
  });
  s.on('reload', () => { const p = P(); if (p && R().state === 'live' && p.hp > 0) reload(p); });
  s.on('weapon', w => {
    const p = P(); w |= 0;
    if (!p || R().state !== 'live' || w < 0 || w >= G.WEAPONS.length || w === p.w) return;
    p.w = w; p.rl = 0; sendAmmo(p);
  });
  s.on('build', d => {
    const r = R(), p = P();
    if (!r || !p || !d) return;
    const rej = () => s.emit('brej', { c: d.c });
    if (r.state !== 'live' || p.hp <= 0) return rej();
    const now = Date.now(); if (now - p.nb < 30) return rej();
    if (!['wall', 'floor', 'ramp', 'cone'].includes(d.t)) return rej();
    const q = G.norm({ t: d.t, gx: d.gx | 0, gy: d.gy | 0, gz: d.gz | 0, r: d.r & 3, mask: 0 });
    const m = Math.max(0, Math.min(2, d.m | 0));
    if (Math.abs(q.gx) > 9 || Math.abs(q.gz) > 9 || q.gy < 0 || q.gy > 7 || r.builds.size >= 220) return rej();
    if (Math.hypot(q.gx * 4 - p.x, q.gz * 4 - p.z) > 12 || Math.abs(q.gy * 3 - p.y) > 10) return rej();
    const key = G.occKey(q);
    for (const o of r.builds.values()) if (o.key === key) return rej();
    const ss = G.pieceSolids(q); if (!G.placeOk(ss)) return rej();
    const pc = { ...q, id: r.bid++, m, hp: G.MAT[m].hp, key, ss }; ss.forEach(x => x.pid = pc.id);
    r.builds.set(pc.id, pc); r.sol = null; p.nb = now;
    emit(r, 'bnew', { id: pc.id, t: q.t, gx: q.gx, gy: q.gy, gz: q.gz, r: q.r, m, mask: 0, c: d.c, by: s.id });
  });
  s.on('edit', d => {
    const r = R(), p = P();
    if (!r || !p || !d || r.state !== 'live' || p.hp <= 0) return;
    const pc = r.builds.get(d.id | 0); if (!pc) return;
    const rej = () => s.emit('bfix', { id: pc.id, mask: pc.mask });
    const now = Date.now(), mask = d.mask | 0;
    if (now - p.ne < 30 || mask < 0 || mask >= G.fullMask(pc.t) || Math.hypot(pc.gx * 4 - p.x, pc.gz * 4 - p.z) > 16) return rej();
    p.ne = now; pc.mask = mask; pc.ss = G.pieceSolids(pc); pc.ss.forEach(x => x.pid = pc.id); r.sol = null;
    emit(r, 'bedit', { id: pc.id, mask });
  });
  s.on('rematch', () => {
    const r = R(), p = P();
    if (!r || !p || r.state !== 'over' || r.ps.length < 2) return;
    p.rm = true;
    if (r.ps.every(q => q.bot || q.rm)) startMatch(r); else s.to(r.code).emit('rmq');
  });
  s.on('leave', () => leave(s));
  s.on('disconnect', () => leave(s));
});

const PORT = process.env.PORT || 3000;
http.listen(PORT, () => console.log(`ARENA 1v1 en http://localhost:${PORT}`));
