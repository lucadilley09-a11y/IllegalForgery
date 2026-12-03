// The Citadel (from the map data pack): a tall ruined tower with floors you climb through. Here the crater wall is cut into 14 floors (terrain.js): flat rings with a steep wall between them, some of
// them broken away. This file dresses the floors (columns and braziers, one small mesh per floor shown only when you are near it) and sets the traps the pack lists: rotating spike rollers,
// swinging maces, buzzsaws sliding on a track and arrow traps. The traps' numbers (speeds, damage) are our own choices; the pack only names them.
import * as THREE from 'three';
import { toonMat } from './toon.js';
import { mulberry32 } from './rng.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SC, VOLC, zOfSu } from './layout.js';
import { col } from './caldera.js';
import { creatureGeometry } from './props.js';
import { slim, placed } from './gloom.js';

const FLOORS = 14, UP = new THREE.Vector3(0, 1, 0);
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3(), Z3 = new THREE.Vector3();
const KINDS = ['roller', 'saw', 'mace', 'arrow'], DMG = { roller: 10, saw: 11, mace: 14, arrow: 7 };

export function buildCitadel(world) {
  const T = world.terrain, rnd = mulberry32(world.seed ^ 0xc17ade1), cx = 0, cz = zOfSu(VOLC.s), step = (VOLC.rim - VOLC.floor) / FLOORS * SC, NA = 48;
  const lvl = (k) => VOLC.floor * SC + k * step, floors = [], traps = [];
  // find the ring of flat floor at every level and every angle (where the wall was cut into a floor and not left as a smooth slope)
  for (let k = 0; k < FLOORS; k++) {
    const hk = lvl(k), led = [];
    for (let i = 0; i < NA; i++) {
      const a = i / NA * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a); let r0 = null, r1 = null;
      for (let r = VOLC.rIn * SC + 2; r < VOLC.rRim * SC - 2; r += 1.5) { const x = cx + ca * r, z = cz + sa * r; if (Math.abs(T.heightAt(x, z) - hk) < 0.35) { if (r0 === null) r0 = r; r1 = r; } else if (r0 !== null && r - r1 > 3) break; }
      led.push(r0 !== null && r1 - r0 > 4.5 ? { a, r0, r1 } : null);
    }
    floors.push({ k, hk, led, mesh: null });
  }
  // ---- dressing: a column about every 15 degrees on the outer edge of each floor (some broken), a brazier now and then against the wall
  const colls = [];
  for (const f of floors) {
    const parts = [];
    f.led.forEach((l, i) => {
      if (!l) return;
      if (i % 3 === 0) { const r = l.r1 - 0.7, x = cx + Math.cos(l.a) * r, z = cz + Math.sin(l.a) * r, v = (i / 3 + f.k) % 3 === 1 ? 1 : 0, g = placed('column' + v, x, T.heightAt(x, z) - 0.1, z, rnd() * 6.28); if (g) { parts.push(g); colls.push({ type: 'cyl', x, z, y0: f.hk - 0.5, y1: f.hk + (v ? 3.8 : 6), r: 0.85 }); } }
      if (i % 8 === 4) { const r = l.r0 + 1.6, x = cx + Math.cos(l.a) * r, z = cz + Math.sin(l.a) * r, g = placed('brazier', x, T.heightAt(x, z) - 0.05, z, rnd() * 6.28); if (g) { parts.push(g); colls.push({ type: 'cyl', x, z, y0: f.hk - 0.3, y1: f.hk + 1.2, r: 0.5 }); } }
    });
    f.parts = parts;
  }
  // ---- traps: two on every floor above the first, on a stretch of floor that runs unbroken for a good way (they sit in the middle of the ring, never at the foot of the wall you climb)
  for (const f of floors) {
    if (f.k < 1) continue;
    const runs = []; let cur = []; for (let i = 0; i < NA * 2; i++) { const l = f.led[i % NA]; if (l) cur.push(i % NA); else { if (cur.length >= 4) runs.push(cur); cur = []; } } if (cur.length >= 4) runs.push(cur);
    const used = []; let n = 0;
    for (let tries = 0; tries < 12 && n < 2 && runs.length; tries++) {
      const run = runs[(rnd() * runs.length) | 0], mid = run[(run.length / 2) | 0], l = f.led[mid];
      if (used.some((u) => Math.min(Math.abs(u - mid), NA - Math.abs(u - mid)) < 8)) continue; used.push(mid);
      const kind = KINDS[(f.k * 3 + n + ((rnd() * 2) | 0)) % 4], span = Math.min(0.28, run.length * Math.PI * 2 / NA * 0.4);
      traps.push({ kind, k: f.k, y: f.hk, a: l.a, r0: l.r0, r1: l.r1, rm: (l.r0 + l.r1) / 2, span, ph: rnd() * 6.28, dir: rnd() < 0.5 ? -1 : 1, i: traps.filter((q) => q.kind === kind).length, cd: 0, arrowT: rnd() * 3 });
      n++;
    }
  }
  // gantries for the maces: two columns and a stone beam across the floor, and the dark track the saws slide in
  for (const q of traps) {
    const ca = Math.cos(q.a), sa = Math.sin(q.a), f = floors[q.k];
    if (q.kind === 'mace') {
      for (const r of [q.r0 + 0.9, q.r1 - 0.9]) { const x = cx + ca * r, z = cz + sa * r, g = placed('column0', x, q.y - 0.1, z, rnd() * 6.28, 1.6); if (g) { f.parts.push(g); colls.push({ type: 'cyl', x, z, y0: q.y - 0.5, y1: q.y + 9.6, r: 1.35 }); } }
      const bl = q.r1 - q.r0, g = new THREE.BoxGeometry(bl + 1.8, 0.9, 1.1); g.rotateY(-q.a); g.translate(cx + ca * q.rm, q.y + 10.1, cz + sa * q.rm); f.parts.push(col(g.toNonIndexed(), 0x6a665c, 0.2, rnd));
    }
    if (q.kind === 'saw') { const bl = q.r1 - q.r0 - 2.4, g = new THREE.BoxGeometry(bl, 0.06, 0.5); g.rotateY(-q.a); g.translate(cx + ca * q.rm, q.y + 0.04, cz + sa * q.rm); f.parts.push(col(g.toNonIndexed(), 0x17141a, 0.1, rnd)); }
    if (q.kind === 'arrow') { // a squat stone turret with a dark slit at one end of the run; the arrows fly along the floor from it
      const x = cx + ca * q.rm, z = cz + sa * q.rm, tx = -sa, tz = ca, bx = x - tx * q.span * q.rm * 1.0, bz = z - tz * q.span * q.rm * 1.0;
      q.sx = bx; q.sz = bz; q.tx = tx * q.dir; q.tz = tz * q.dir; if (q.dir > 0) { /* fires toward +angle */ } else { q.sx = x + tx * q.span * q.rm; q.sz = z + tz * q.span * q.rm; }
      const g = new THREE.BoxGeometry(1.5, 2.2, 1.5); g.rotateY(-q.a); g.translate(q.sx, q.y + 1.1, q.sz); f.parts.push(col(g.toNonIndexed(), 0x6a665c, 0.2, rnd));
      const s = new THREE.BoxGeometry(0.5, 0.35, 0.5); s.rotateY(Math.atan2(-q.tz, q.tx)); s.translate(q.sx + q.tx * 0.62, q.y + 1.3, q.sz + q.tz * 0.62); f.parts.push(col(s.toNonIndexed(), 0x0e0c12, 0.05, rnd));
      colls.push({ type: 'cyl', x: q.sx, z: q.sz, y0: q.y - 0.4, y1: q.y + 2.2, r: 1.0 });
    }
  }
  const mat = toonMat({ vertexColors: true, flatShading: true });
  for (const f of floors) { if (!f.parts.length) continue; for (const g of f.parts) g.deleteAttribute('uv'); f.mesh = new THREE.Mesh(mergeGeometries(f.parts, false), mat); f.mesh.matrixAutoUpdate = false; f.mesh.visible = false; world.scene.add(f.mesh); delete f.parts; }
  for (const c of colls) world.props.addCollider({ ...c, group: 'camp' });

  // ---- the traps themselves: one instanced mesh per kind (chains and arrows are plain shapes)
  const inst = (geo, n) => { if (!n) return null; const im = new THREE.InstancedMesh(geo, mat, n); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; world.scene.add(im); return im; };
  const by = (kind) => traps.filter((q) => q.kind === kind), plain = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
  const mk = (name) => { const g = creatureGeometry(name); return g ? slim(g) : plain(new THREE.IcosahedronGeometry(0.8, 1), 0x666666); };
  const arrowG = (() => { const sh = new THREE.CylinderGeometry(0.035, 0.035, 1.1, 5); sh.rotateZ(Math.PI / 2); const tip = new THREE.ConeGeometry(0.09, 0.28, 5); tip.rotateZ(-Math.PI / 2); tip.translate(0.68, 0, 0); return mergeGeometries([plain(sh.toNonIndexed(), 0x6a4a2e), plain(tip.toNonIndexed(), 0xb8bcc4)], false); })();
  const meshes = { roller: inst(mk('roller'), by('roller').length), saw: inst(mk('saw'), by('saw').length), mace: inst(mk('mace'), by('mace').length), chain: inst(plain(new THREE.CylinderGeometry(0.05, 0.05, 1, 5).toNonIndexed(), 0x3a3844), by('mace').length), arrow: inst(arrowG, by('arrow').length) };
  const put = (im, i, x, y, z, q, sx = 1, sy = 1, sz = 1) => { M.compose(P3.set(x, y, z), q, S3.set(sx, sy, sz)); im.setMatrixAt(i, M); };
  const hurt = (pl, q, fx, fz) => {
    if (pl.hitCd > 0 || pl.mode === 'down') return false; pl.hitCd = 1.0; pl.sv.add('injury', DMG[q.kind]); const l = Math.hypot(fx, fz) || 1; pl.vel.set(fx / l * 6, 5, fz / l * 6);
    if (pl.mode === 'rope') pl.rope = null; if (pl.mode !== 'air') { pl.mode = 'air'; pl.fallStartY = pl.pos.y; } pl.emit('hurt', { kind: 'trap' }); return true;
  };
  let time = 0;
  return {
    floors, traps,
    update(dt, game) {
      time += dt; const pl = game.player, p = pl.pos, run = !game.mode || game.mode === 'run';
      for (const f of floors) if (f.mesh) f.mesh.visible = Math.abs(p.y - f.hk) < 110;
      for (const q of traps) {
        const near = Math.abs(q.y - p.y) < 60 && Math.hypot(q.rm * Math.cos(q.a) + cx - p.x, q.rm * Math.sin(q.a) + cz - p.z) < 130; q.on = near; if (!near) continue;
        const ca = Math.cos(q.a), sa = Math.sin(q.a), py = p.y + 0.9;
        if (q.kind === 'roller') {
          const th = q.a + q.span * Math.sin(time * 0.55 + q.ph), x = cx + Math.cos(th) * q.rm, z = cz + Math.sin(th) * q.rm, y = q.y + 1.0;
          Q.setFromAxisAngle(UP, -th); Q2.setFromAxisAngle(Z3.set(1, 0, 0), time * 3.6 * q.dir); Q.multiply(Q2); put(meshes.roller, q.i, x, y, z, Q);
          if (run) { const dx = p.x - x, dz = p.z - z, rad = dx * Math.cos(th) + dz * Math.sin(th), tan = -dx * Math.sin(th) + dz * Math.cos(th); if (Math.abs(rad) < 1.7 + 0 && Math.abs(tan) < 1.0 && Math.abs(py - y) < 1.5) hurt(pl, q, -Math.sin(th) * Math.sign(tan || 1), Math.cos(th) * Math.sign(tan || 1)); }
        } else if (q.kind === 'saw') {
          const s = 0.5 + 0.5 * Math.sin(time * 0.8 + q.ph), r = q.r0 + 1.4 + (q.r1 - q.r0 - 2.8) * s, x = cx + ca * r, z = cz + sa * r, y = q.y + 0.42;
          Q.setFromAxisAngle(UP, time * 14); put(meshes.saw, q.i, x, y, z, Q);
          if (run && Math.hypot(p.x - x, p.z - z) < 1.3 && p.y - q.y < 1.1) hurt(pl, q, p.x - x, p.z - z);
        } else if (q.kind === 'mace') {
          const phi = 1.0 * Math.sin(time * 1.9 + q.ph), L = 8.3, px = cx + ca * q.rm, pz = cz + sa * q.rm, py0 = q.y + 9.9, tx = -sa, tz = ca;
          const hx = px + tx * Math.sin(phi) * L, hy = py0 - Math.cos(phi) * L, hz = pz + tz * Math.sin(phi) * L;
          Q.setFromAxisAngle(UP, time * 2); put(meshes.mace, q.i, hx, hy, hz, Q);
          const mx = (px + hx) / 2, my = (py0 + hy) / 2, mz = (pz + hz) / 2, dl = Math.hypot(hx - px, hy - py0, hz - pz); Z3.set(hx - px, hy - py0, hz - pz).normalize(); Q.setFromUnitVectors(UP, Z3); put(meshes.chain, q.i, mx, my, mz, Q, 1, dl, 1);
          if (run && Math.hypot(p.x - hx, py - hy, p.z - hz) < 1.45) hurt(pl, q, p.x - hx, p.z - hz);
        } else {
          q.arrowT += dt; const cyc = 3.2, tt = q.arrowT % cyc, fly = tt < 1.7, len = 27; let ax = q.sx, az = q.sz, ay = q.y - 50;
          if (fly) { const d = tt * 16; ax = q.sx + q.tx * (0.8 + d); az = q.sz + q.tz * (0.8 + d); ay = q.y + 1.3; if (d > len) ay = q.y - 50; }
          Q.setFromAxisAngle(UP, Math.atan2(-q.tz, q.tx)); put(meshes.arrow, q.i, ax, ay, az, Q);
          if (run && fly && ay > q.y && Math.hypot(p.x - ax, p.z - az) < 0.75 && Math.abs(py - ay) < 1.2) hurt(pl, q, q.tx, q.tz);
        }
      }
      for (const k in meshes) if (meshes[k]) meshes[k].instanceMatrix.needsUpdate = true;
    },
  };
}
