import * as THREE from 'three';

export const SKINS = [
  { n: 'Comando', shirt: 0xd8363d, pants: 0x2a3550, hair: 0x3a2618, skin: 0xf0c08a, acc: 0xffd23f },
  { n: 'Hielo', shirt: 0x2f9bff, pants: 0x20304a, hair: 0xe9eef5, skin: 0xf6d3b3, acc: 0xffffff },
  { n: 'Selva', shirt: 0x3aa655, pants: 0x4a3f2a, hair: 0x1c1c1c, skin: 0xb97b4f, acc: 0xf2e04a },
  { n: 'Neón', shirt: 0x9b4dff, pants: 0x1b1b2b, hair: 0xff4fa3, skin: 0xe3ad82, acc: 0x39ffb0 },
];

const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, ...o });

function weaponModel(i) {
  const g = new THREE.Group();
  const P = (w, h, d, x, y, z, c) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, { roughness: 0.5, metalness: 0.3 }));
    m.position.set(x, y, z); m.castShadow = true; g.add(m);
  };
  const C = (r, l, x, y, z, c) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 8), mat(c, { roughness: 0.4, metalness: 0.5 }));
    m.rotation.x = Math.PI / 2; m.position.set(x, y, z); m.castShadow = true; g.add(m);
  };
  if (i === 0) { // rifle de asalto
    P(0.07, 0.11, 0.5, 0, 0, -0.1, 0x2d3139); C(0.022, 0.35, 0, 0.02, -0.55, 0x15171b);
    P(0.06, 0.17, 0.09, 0, -0.13, -0.05, 0x1d2026); P(0.06, 0.12, 0.22, 0, -0.02, 0.25, 0x3b4252); P(0.075, 0.03, 0.3, 0, 0.075, -0.1, 0xffc83d);
  } else if (i === 1) { // escopeta
    P(0.07, 0.09, 0.45, 0, 0, 0, 0x6b4a2f); C(0.03, 0.75, 0, 0.02, -0.55, 0x30343b);
    C(0.042, 0.28, 0, -0.045, -0.42, 0x8a5a2b); P(0.06, 0.12, 0.3, 0, -0.03, 0.32, 0x6b4a2f);
  } else { // francotirador
    P(0.06, 0.1, 0.6, 0, 0, 0, 0x3d4a3a); C(0.018, 0.9, 0, 0.02, -0.75, 0x15171b);
    C(0.035, 0.3, 0, 0.12, -0.1, 0x111418); P(0.06, 0.14, 0.3, 0, -0.02, 0.42, 0x3d4a3a);
  }
  g.visible = false; g.userData.len = [0.8, 1.0, 1.25][i];
  return g;
}

export function makeCharacter(si = 0) {
  const S = SKINS[si % SKINS.length], root = new THREE.Group(), mats = [];
  const mk = (geo, c, p, parent) => {
    const m = new THREE.Mesh(geo, mat(c)); m.position.set(...p); m.castShadow = true; parent.add(m); mats.push(m.material); return m;
  };
  const hip = new THREE.Group(); hip.position.y = 0.92; root.add(hip);
  const upper = new THREE.Group(); hip.add(upper);
  mk(new THREE.CapsuleGeometry(0.27, 0.36, 4, 10), S.shirt, [0, 0.32, 0], upper);
  mk(new THREE.CylinderGeometry(0.285, 0.285, 0.1, 12), S.acc, [0, 0.03, 0], upper); // cinturón
  mk(new THREE.BoxGeometry(0.38, 0.5, 0.2), 0x3b3f4a, [0, 0.38, 0.26], upper); // mochila
  const head = new THREE.Group(); head.position.set(0, 0.88, 0); upper.add(head);
  mk(new THREE.SphereGeometry(0.25, 16, 12), S.skin, [0, 0, 0], head);
  mk(new THREE.SphereGeometry(0.265, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), S.hair, [0, 0.03, 0.02], head);
  mk(new THREE.BoxGeometry(0.34, 0.05, 0.1), S.acc, [0, 0.07, -0.23], head); // cinta
  mk(new THREE.SphereGeometry(0.035, 6, 6), 0x111111, [-0.09, 0.0, -0.225], head);
  mk(new THREE.SphereGeometry(0.035, 6, 6), 0x111111, [0.09, 0.0, -0.225], head);
  const arm = (x) => {
    const g = new THREE.Group(); g.position.set(x, 0.58, 0); g.rotation.order = 'YXZ'; upper.add(g);
    mk(new THREE.CapsuleGeometry(0.085, 0.42, 4, 8), S.shirt, [0, -0.3, 0], g);
    mk(new THREE.SphereGeometry(0.09, 8, 8), S.skin, [0, -0.62, 0], g);
    return g;
  };
  const armL = arm(-0.33), armR = arm(0.33);
  const leg = (x) => {
    const g = new THREE.Group(); g.position.set(x, 0, 0); hip.add(g);
    mk(new THREE.CapsuleGeometry(0.115, 0.5, 4, 8), S.pants, [0, -0.38, 0], g);
    mk(new THREE.BoxGeometry(0.2, 0.14, 0.3), 0x2b2b33, [0, -0.85, -0.04], g);
    return g;
  };
  const legL = leg(-0.14), legR = leg(0.14);
  const gun = new THREE.Group(); gun.position.set(0.17, 0.5, -0.45); upper.add(gun);
  for (let i = 0; i < 3; i++) gun.add(weaponModel(i));
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe28a }));
  flash.visible = false; gun.add(flash);
  let wi = 0, crouchK = 0, deadK = 0, sprintK = 0, aimC = 0;
  const api = {
    root, muzzle: flash, a: { t: 0, speed: 0, air: false, crouch: false, pitch: 0, kick: 0, hit: 0, build: 0, dead: false, aim: false },
    setWeapon(i) { wi = i; gun.children.forEach((c, k) => { if (k < 3) c.visible = k === i; }); flash.position.set(0, 0.02, -gun.children[i].userData.len); },
    update(dt) {
      const a = api.a, k = Math.min(1, dt * 12);
      a.t += dt * (1.5 + a.speed * 0.9);
      const ph = a.t * 2, s = Math.sin(ph), c = Math.cos(ph);
      const mv = Math.min(1, a.speed / 4), sp = Math.min(1, Math.max(0, (a.speed - 5) / 4));
      crouchK += ((a.crouch ? 1 : 0) - crouchK) * k;
      deadK += ((a.dead ? 1 : 0) - deadK) * Math.min(1, dt * 6);
      sprintK += ((a.speed > 7.2 && !a.aim && !a.air ? 1 : 0) - sprintK) * Math.min(1, dt * 10);
      aimC += ((a.aim ? 1 : 0) - aimC) * Math.min(1, dt * 14);
      const amp = (0.65 + 0.5 * sp) * mv, lift = a.air ? 0 : 0.2 * mv;
      legL.rotation.x = a.air ? -0.5 : s * amp; legR.rotation.x = a.air ? 0.6 : -s * amp;
      legL.scale.y = (1 - 0.3 * crouchK) * (1 - lift * Math.max(0, c));
      legR.scale.y = (1 - 0.3 * crouchK) * (1 - lift * Math.max(0, -c));
      hip.position.y = 0.92 - 0.28 * crouchK + (a.air ? 0 : Math.abs(s) * (0.04 + 0.05 * sp) * mv);
      upper.rotation.set(-(0.05 + 0.14 * sprintK) * mv - 0.15 * crouchK, s * 0.16 * mv * (1 - aimC), c * 0.03 * mv);
      head.rotation.set(a.pitch * 0.6, -s * 0.1 * mv * (1 - aimC), 0);
      const base = 1.45 - 0.6 * sprintK + a.pitch * 0.8 * (1 - 0.5 * sprintK) - a.kick * 0.25;
      armR.rotation.set(base - s * 0.45 * sprintK, 0.2 - 0.1 * aimC, 0);
      armL.rotation.set(base - 0.05 + s * 0.45 * sprintK, -0.55 + 0.1 * aimC, 0);
      if (a.build > 0) { const kk = 1.0 - 1.2 * Math.sin((1 - a.build) * Math.PI); armR.rotation.x = armL.rotation.x = kk; }
      gun.rotation.x = a.pitch * 0.8 - a.kick * 0.1 - 0.5 * sprintK;
      gun.position.set(0.17 - 0.07 * aimC, 0.5 - 0.1 * sprintK + Math.abs(s) * 0.02 * mv, -0.45 + a.kick * 0.08);
      flash.visible = a.kick > 0.75;
      a.kick = Math.max(0, a.kick - dt * 8); a.build = Math.max(0, a.build - dt * 4); a.hit = Math.max(0, a.hit - dt * 5);
      for (const m of mats) { m.emissive.setRGB(a.hit * 0.9, a.hit * 0.1, a.hit * 0.1); }
      root.rotation.x = -1.45 * deadK; hip.position.y += 0.25 * deadK;
    },
    dispose() { root.traverse(o => { if (o.geometry) o.geometry.dispose(); }); },
  };
  api.setWeapon(0);
  return api;
}
