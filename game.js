// Lógica compartida (cliente y servidor): mapa, colisiones, armas y construcción.
export const CELL = 4, LVL = 3, PR = 0.4, PH = 1.8, STEP = 0.7, ARENA = 40;
export const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // 0:+z 1:+x 2:-z 3:-x

export const MAT = [
  { n: 'Madera', c: 0xc48a4d, hp: 150 },
  { n: 'Piedra', c: 0xb9bcc2, hp: 250 },
  { n: 'Metal', c: 0x8fb4d8, hp: 350 },
];

export const WEAPONS = [
  { id: 'rifle', n: 'Rifle de asalto', dmg: 14, mag: 30, rate: 0.11, reload: 1.7, pel: 1, spread: 0.018 },
  { id: 'shotgun', n: 'Escopeta', dmg: 10, mag: 6, rate: 0.9, reload: 2.3, pel: 8, spread: 0.075 },
  { id: 'sniper', n: 'Francotirador', dmg: 75, mag: 4, rate: 1.15, reload: 2.5, pel: 1, spread: 0.002 },
];

// ---------- Mapa ----------
const B = (x, z, w, d, b, h, m, c = 0xffffff) =>
  ({ t: 'box', x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, b, top: b + h, m, c });
const R = (x, z, len, wid, b, h, dir, m) => ({ t: 'ramp', x, z, len, wid, b, h, dir, m });

export const MAP = [
  // límites
  B(0, -ARENA - 1, 2 * ARENA + 4, 2, 0, 8, 'conc'), B(0, ARENA + 1, 2 * ARENA + 4, 2, 0, 8, 'conc'),
  B(-ARENA - 1, 0, 2, 2 * ARENA, 0, 8, 'conc'), B(ARENA + 1, 0, 2, 2 * ARENA, 0, 8, 'conc'),
  // torre central con rampas
  B(0, 0, 8, 8, 0, 4, 'metal', 0xffc44d), R(0, -6.5, 5, 4, 0, 4, 0, 'wood'), R(0, 6.5, 5, 4, 0, 4, 2, 'wood'),
  // edificios altos
  B(-22, -14, 10, 8, 0, 5, 'brick'), R(-14.5, -14, 5, 4, 0, 5, 3, 'wood'),
  B(22, 14, 10, 8, 0, 5, 'brick'), R(14.5, 14, 5, 4, 0, 5, 1, 'wood'),
  // edificios bajos
  B(22, -18, 8, 8, 0, 3, 'conc'), R(22, -11.5, 5, 4, 0, 3, 2, 'wood'),
  B(-22, 18, 8, 8, 0, 3, 'conc'), R(-22, 11.5, 5, 4, 0, 3, 0, 'wood'),
  // contenedores y cobertura
  B(-8, -23, 6, 2.4, 0, 2.6, 'metal', 0x3b82f6), B(9, 24, 6, 2.4, 0, 2.6, 'metal', 0xef4444),
  B(-10, 8, 1, 6, 0, 1.6, 'conc'), B(10, -8, 1, 6, 0, 1.6, 'conc'),
  B(-30, 0, 6, 1, 0, 1.6, 'conc'), B(30, 0, 6, 1, 0, 1.6, 'conc'),
  B(0, -18, 5, 1, 0, 1.6, 'brick'), B(0, 18, 5, 1, 0, 1.6, 'brick'),
  B(-12, -3, 2, 2, 0, 2, 'wood'), B(12, 3, 2, 2, 0, 2, 'wood'), B(-14, 4, 2, 2, 0, 2, 'wood'), B(14, -4, 2, 2, 0, 2, 'wood'),
  B(-29, -29, 2, 2, 0, 2, 'wood'), B(29, 29, 2, 2, 0, 2, 'wood'), B(29, -29, 2, 2, 0, 2, 'wood'), B(-29, 29, 2, 2, 0, 2, 'wood'),
];
export const TREES = [[-34, -8], [34, 8], [-6, 27], [6, -27], [-33, 25], [33, -25], [17, -31], [-17, 31]];
export const MAPSOLIDS = MAP.concat(TREES.map(([x, z]) => B(x, z, 0.8, 0.8, 0, 5, 'tree')));

// ---------- Piezas construibles (rejilla 4x4x3) ----------
// Tipos: wall, floor, ramp, cone. Cada pieza tiene una máscara de casillas eliminadas (bit=1 -> hueco).
export const CONE_H = 2, TH = 0.2, CW = CELL / 3;
export const CELLS = { wall: [3, 3], floor: [3, 3], ramp: [2, 2], cone: [2, 2] };
export const fullMask = t => (1 << (CELLS[t][0] * CELLS[t][1])) - 1;
// forma canónica: una pared entre dos casillas siempre se guarda igual (evita duplicados/desplazamientos)
export function norm(p) {
  const q = { ...p, mask: p.mask | 0 };
  if (q.t === 'wall') { if (q.r === 3) { q.r = 1; q.gx -= 1; } else if (q.r === 2) { q.r = 0; q.gz -= 1; } }
  else if (q.t !== 'ramp') q.r = 0;
  return q;
}
export const occKey = p => p.t === 'wall' ? `w${p.r}|${p.gx},${p.gy},${p.gz}` : `${p.t === 'floor' ? 'f' : 'u'}|${p.gx},${p.gy},${p.gz}`;

// casillas de edición (AABB de cada una, índice = fila*columnas+columna)
export function cellBoxes(p) {
  const cx = p.gx * CELL, cz = p.gz * CELL, b = p.gy * LVL, out = [];
  if (p.t === 'wall') {
    for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
      const a0 = -2 + col * CW, y0 = b + row * (LVL / 3), y1 = y0 + LVL / 3;
      out.push(p.r === 0 ? { x0: cx + a0, x1: cx + a0 + CW, z0: cz + 2 - TH, z1: cz + 2 + TH, y0, y1 }
        : { x0: cx + 2 - TH, x1: cx + 2 + TH, z0: cz + a0, z1: cz + a0 + CW, y0, y1 });
    }
  } else if (p.t === 'floor') {
    for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++)
      out.push({ x0: cx - 2 + col * CW, x1: cx - 2 + (col + 1) * CW, z0: cz - 2 + row * CW, z1: cz - 2 + (row + 1) * CW, y0: b - 0.3, y1: b });
  } else if (p.t === 'ramp') {
    const d = DIRS[p.r], pp = [-d[1], d[0]];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const xs = [], zs = [];
      for (const al of [-2 + 2 * i, 2 * i]) for (const ac of [-2 + 2 * j, 2 * j]) { xs.push(cx + d[0] * al + pp[0] * ac); zs.push(cz + d[1] * al + pp[1] * ac); }
      out.push({ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y0: b + LVL * i / 2, y1: b + LVL * (i + 1) / 2 });
    }
  } else {
    for (let row = 0; row < 2; row++) for (let col = 0; col < 2; col++)
      out.push({ x0: cx - 2 + 2 * col, x1: cx + 2 * col, z0: cz - 2 + 2 * row, z1: cz + 2 * row, y0: b, y1: b + CONE_H });
  }
  return out;
}
// sólidos de colisión de una pieza (los huecos no colisionan)
export function pieceSolids(p) {
  const cx = p.gx * CELL, cz = p.gz * CELL, b = p.gy * LVL, m = p.mask | 0;
  if (p.t === 'ramp') return [{ t: 'ramp', x: cx, z: cz, len: CELL, wid: CELL, b, h: LVL, dir: p.r, mask: m }];
  if (p.t === 'cone') return [{ t: 'cone', x: cx, z: cz, b, h: CONE_H, half: CELL / 2, mask: m }];
  if (!m) {
    if (p.t === 'floor') return [{ t: 'box', x0: cx - 2, x1: cx + 2, z0: cz - 2, z1: cz + 2, b: b - 0.3, top: b }];
    return [p.r === 0 ? { t: 'box', x0: cx - 2, x1: cx + 2, z0: cz + 2 - TH, z1: cz + 2 + TH, b, top: b + LVL }
      : { t: 'box', x0: cx + 2 - TH, x1: cx + 2 + TH, z0: cz - 2, z1: cz + 2, b, top: b + LVL }];
  }
  return cellBoxes(p).flatMap((c, i) => (m >> i) & 1 ? [] : [{ t: 'box', x0: c.x0, x1: c.x1, z0: c.z0, z1: c.z1, b: c.y0, top: c.y1 }]);
}
// ¿la pieza choca con el mapa fijo?
export function placeOk(ss) {
  return !ss.some(s => {
    const c = s.t === 'box' ? [(s.x0 + s.x1) / 2, (s.b + s.top) / 2, (s.z0 + s.z1) / 2] : [s.x, s.b + 0.4, s.z];
    return MAPSOLIDS.some(m => inside(m, c[0], c[1], c[2]));
  });
}

// ---------- Colisiones ----------
const rampCellOf = (s, al, ac) => (al < 0 ? 0 : 1) * 2 + (ac < 0 ? 0 : 1);
const coneCellOf = (dx, dz) => (dz < 0 ? 0 : 1) * 2 + (dx < 0 ? 0 : 1);
export function inside(s, x, y, z) {
  if (s.t === 'box') return x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 && y >= s.b && y <= s.top;
  if (s.t === 'cone') {
    const dx = x - s.x, dz = z - s.z, m = Math.max(Math.abs(dx), Math.abs(dz));
    if (m > s.half || (s.mask >> coneCellOf(dx, dz)) & 1) return false;
    return y >= s.b && y <= s.b + s.h * (1 - m / s.half);
  }
  const d = DIRS[s.dir], rx = x - s.x, rz = z - s.z, al = rx * d[0] + rz * d[1], ac = -rx * d[1] + rz * d[0];
  if (Math.abs(ac) > s.wid / 2 || Math.abs(al) > s.len / 2) return false;
  if ((s.mask >> rampCellOf(s, al, ac)) & 1) return false;
  return y >= s.b && y <= s.b + s.h * (al + s.len / 2) / s.len;
}
// altura de la superficie caminable en (x,z), o -Infinity si no hay
function top(s, x, z) {
  if (s.t === 'box') {
    const cx = Math.max(s.x0, Math.min(x, s.x1)), cz = Math.max(s.z0, Math.min(z, s.z1));
    return (x - cx) ** 2 + (z - cz) ** 2 < PR * PR ? s.top : -Infinity;
  }
  if (s.t === 'cone') {
    const dx = x - s.x, dz = z - s.z, m = Math.max(Math.abs(dx), Math.abs(dz));
    if (m > s.half + PR * 0.5 || (s.mask >> coneCellOf(dx, dz)) & 1) return -Infinity;
    return s.b + s.h * Math.max(0, 1 - m / s.half);
  }
  const d = DIRS[s.dir], rx = x - s.x, rz = z - s.z, al = rx * d[0] + rz * d[1], ac = -rx * d[1] + rz * d[0];
  if (Math.abs(ac) > s.wid / 2 + PR * 0.5 || Math.abs(al) > s.len / 2) return -Infinity;
  if ((s.mask >> rampCellOf(s, al, ac)) & 1) return -Infinity;
  return s.b + s.h * Math.min(1, Math.max(0, (al + s.len / 2) / s.len));
}
// mueve p (x,y,z) en horizontal, un eje cada vez, respetando obstáculos
export function step(p, solids, dx, dz) {
  for (let ax = 0; ax < 2; ax++) {
    const nx = p.x + (ax ? 0 : dx), nz = p.z + (ax ? dz : 0);
    let ok = true;
    for (const s of solids) {
      const t = top(s, nx, nz);
      if (t > -1e8 && p.y < t - STEP && p.y + PH > s.b) { ok = false; break; }
    }
    if (ok) { p.x = nx; p.z = nz; }
  }
}
export function groundAt(p, solids) {
  let g = 0;
  for (const s of solids) { const t = top(s, p.x, p.z); if (t > -1e8 && t <= p.y + STEP && t > g) g = t; }
  return g;
}
// rayo por muestreo: devuelve {k:'p'|'s'|'g'|'n', t, p:[x,y,z], id?, s?, head?}
export function castRay(o, d, solids, targets, range = 150) {
  for (let t = 0.3; t <= range; t += 0.25) {
    const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t;
    if (y < 0) return { k: 'g', t, p: [x, 0, z] };
    for (const q of targets) {
      const dx = x - q.x, dz = z - q.z;
      if (dx * dx + dz * dz < 0.3 && y >= q.y && y <= q.y + q.h) return { k: 'p', id: q.id, t, p: [x, y, z], head: y > q.y + q.h - 0.4 };
    }
    for (const s of solids) if (inside(s, x, y, z)) return { k: 's', s, t, p: [x, y, z] };
    if (Math.abs(x) > ARENA + 2 || Math.abs(z) > ARENA + 2 || y > 80) return { k: 'g', t, p: [x, y, z] };
  }
  return { k: 'n', t: range, p: [o[0] + d[0] * range, o[1] + d[1] * range, o[2] + d[2] * range] };
}
