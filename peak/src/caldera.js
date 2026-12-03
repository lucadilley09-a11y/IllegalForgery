// The Caldera's own landmarks (from the map data pack): chains slung between neighbouring rock towers over the lava, and the stepped temple at the far end of the plateau
// that you climb before the tunnel into the volcano. Everything is built from the finished height grid, so it works on every day's map.
import * as THREE from 'three';
import { toonMat } from './toon.js';
import { mulberry32 } from './rng.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { suOfZ } from './layout.js';

export const col = (g, hex, jit, rnd) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const k = 1 + (rnd() - 0.5) * jit; a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const prism = (r0, r1, h, y, sides, hex, jit, rnd, rot = 0) => { const g = new THREE.CylinderGeometry(r1, r0, h, sides, 1); g.rotateY(rot); g.translate(0, y + h / 2, 0); return col(g.toNonIndexed(), hex, jit, rnd); };

// ---- the temple ----------------------------------------------------------------------------------------------------------------------------------
// Four tiers of dark carved stone, each a little smaller than the one below, with a worn gold band on every step edge, doorway recesses on the side the climber arrives from,
// and a small open shrine on top (four pillars and a lintel). Tier walls are 6 m high: too tall to step, so you climb them.
export function buildTemple(world, tp) {
  const T = world.terrain, rnd = mulberry32(world.seed ^ 0x7e3b1e), parts = [], tiers = [], steps = [[22, 5.6], [17.5, 5.6], [13, 5.6], [8.6, 5.2]];
  // sit the base on the highest ground under it, sunk a little, so no side floats
  let base = -1e9; for (let k = 0; k < 16; k++) base = Math.max(base, T.heightAt(tp.x + Math.cos(k * 0.3927) * 22, tp.z + Math.sin(k * 0.3927) * 22)); base = Math.max(base, T.heightAt(tp.x, tp.z)); base -= 0.4;
  let y = base - 3; // the ground is levelled under the temple; the first tier still reaches 3 m down so no edge floats
  steps.forEach(([r, h], i) => {
    const bottom = i === 0 ? y : y, hh = i === 0 ? h + 3 : h;
    parts.push(prism(r, r * 0.985, hh, bottom, 10, i % 2 ? 0x3d3433 : 0x463b38, 0.18, rnd, rnd() * 0.3));
    { const g = new THREE.CylinderGeometry(r * 0.985 + 0.14, r * 0.985 + 0.14, 0.55, 10, 1, true); g.translate(0, bottom + hh - 0.5, 0); parts.push(col(g.toNonIndexed(), 0xa8843a, 0.3, rnd)); }     // the gold band on the step edge (a ring around the wall, so the step's top stays stone)
    // doorway recesses: dark slots in the wall on the side facing the start of the climb (+z), so each tier has a readable face
    for (let d = -1; d <= 1; d++) { const a = Math.PI / 2 + d * 0.5, g = new THREE.BoxGeometry(1.7, 2.6, 0.5); g.translate(0, 1.5 + bottom + (i === 0 ? 3 : 0), 0); g.rotateY(-a + Math.PI / 2); g.translate(Math.cos(a) * (r * 0.985 - 0.05), 0, Math.sin(a) * (r * 0.985 - 0.05)); parts.push(col(g.toNonIndexed(), 0x1c1716, 0.1, rnd)); }
    tiers.push({ r, y0: bottom - 1, y1: bottom + hh });
    y = bottom + hh;
  });
  // the shrine: four pillars and a slab
  const topR = 8.6, topY = y;
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4, g = new THREE.CylinderGeometry(0.55, 0.7, 5, 6); g.translate(Math.cos(a) * 4.2, topY + 2.5, Math.sin(a) * 4.2); parts.push(col(g.toNonIndexed(), 0x4d423e, 0.2, rnd)); tiers.push({ r: 0.8, x: Math.cos(a) * 4.2, z: Math.sin(a) * 4.2, y0: topY, y1: topY + 5 }); }
  const slab = new THREE.BoxGeometry(11.5, 0.9, 11.5); slab.translate(0, topY + 5.45, 0); slab.rotateY(Math.PI / 4); parts.push(col(slab.toNonIndexed(), 0x3a312f, 0.2, rnd));
  const geo = mergeGeometries(parts, false), mesh = new THREE.Mesh(geo, toonMat({ vertexColors: true, flatShading: true }));
  mesh.position.set(tp.x, 0, tp.z); mesh.matrixAutoUpdate = false; mesh.updateMatrix(); world.scene.add(mesh); world.templeMesh = mesh;
  for (const t of tiers) world.props[t.r > 6 ? 'addBigCollider' : 'addCollider']({ type: 'cyl', x: tp.x + (t.x || 0), z: tp.z + (t.z || 0), y0: t.y0, y1: t.y1, r: t.r, group: 'camp' });
  world.props.reserve(tp.x, tp.z, 28);
  world.temple = { x: tp.x, z: tp.z, y: base, top: topY };
  return world.temple;
}

// ---- the chains ----------------------------------------------------------------------------------------------------------------------------------
// Pairs of towers whose tops are at about the same height and a jump apart get a chain. A chain is a sagging line of links you can hold and shimmy along; the collision is a row of small
// spheres along it (the same kind the rocks use), so the existing climbing code treats it like a rail.
export function buildChains(world) {
  const T = world.terrain, rnd = mulberry32(world.seed ^ 0xc4a14), cand = T.towers.filter((q) => !q.peak && suOfZ(q.z) > 2040 && suOfZ(q.z) < 2320);
  const top = (q) => { let m = -1e9; for (let k = 0; k < 8; k++) m = Math.max(m, T.heightAt(q.x + Math.cos(k * 0.785) * q.r * 0.5, q.z + Math.sin(k * 0.785) * q.r * 0.5)); return Math.max(m, T.heightAt(q.x, q.z)); };
  const info = cand.map((q) => ({ q, y: top(q), deg: 0 })), pairs = [];
  const lane = (z) => T.lane(z);
  for (let i = 0; i < info.length; i++) for (let j = i + 1; j < info.length; j++) {
    const a = info[i], b = info[j], d = Math.hypot(a.q.x - b.q.x, a.q.z - b.q.z), gap = d - a.q.r - b.q.r;
    if (gap < 8 || gap > 34 || Math.abs(a.y - b.y) > 10 || Math.min(a.y, b.y) < 14) continue;
    const mx = (a.q.x + b.q.x) / 2, mz = (a.q.z + b.q.z) / 2; pairs.push({ a, b, gap, score: Math.abs(mx - lane(mz)) + rnd() * 40 });       // chains nearest the route first, with a little shuffle
  }
  pairs.sort((p, q) => p.score - q.score);
  const chains = [], used = new Map();
  for (const p of pairs) { if (chains.length >= 14) break; if ((used.get(p.a) || 0) >= 2 || (used.get(p.b) || 0) >= 2) continue;
    // a chain must hang over lava or a drop, not over flat ground you could just walk across
    const mx = (p.a.q.x + p.b.q.x) / 2, mz = (p.a.q.z + p.b.q.z) / 2; if (T.heightAt(mx, mz) > Math.min(p.a.y, p.b.y) - 6) continue;
    used.set(p.a, (used.get(p.a) || 0) + 1); used.set(p.b, (used.get(p.b) || 0) + 1); chains.push(p); }
  const links = []; const dummy = new THREE.Object3D(), pts = [];
  for (const p of chains) {
    const A = p.a.q, B = p.b.q, dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d;
    const ax = A.x + ux * (A.r * 0.8), az = A.z + uz * (A.r * 0.8), bx = B.x - ux * (B.r * 0.8), bz = B.z - uz * (B.r * 0.8);
    const ay = T.heightAt(ax, az) + 0.9, by = T.heightAt(bx, bz) + 0.9, len = Math.hypot(bx - ax, bz - az), sag = Math.max(1.2, len * 0.07), n = Math.max(8, Math.round(len / 0.62));
    const at = (t) => [ax + (bx - ax) * t, ay + (by - ay) * t - sag * 4 * t * (1 - t), az + (bz - az) * t];
    for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, p0 = at(t0), p1 = at(t1), tm = at((t0 + t1) / 2);
      dummy.position.set(tm[0], tm[1], tm[2]); dummy.lookAt(p1[0], p1[1], p1[2]); dummy.rotateZ(k % 2 ? Math.PI / 2 : 0); dummy.updateMatrix(); links.push(dummy.matrix.clone());
      if (k % 2 === 0) world.props.addCollider({ type: 'sph', x: tm[0], y: tm[1], z: tm[2], r: 0.42, group: 'camp' }); }
    // an anchor block on each tower top
    pts.push([ax, ay, az], [bx, by, bz]);
  }
  if (!links.length) { world.chains = []; return chains; }
  const link = new THREE.TorusGeometry(0.34, 0.095, 3, 6); link.rotateY(Math.PI / 2); link.scale(1, 1, 1.45);       // an oval ring lying along the chain (z); every second link is turned a quarter turn
  const mesh = new THREE.InstancedMesh(link, toonMat({ color: 0x9a8f86, flatShading: true }), links.length); links.forEach((m, i) => mesh.setMatrixAt(i, m)); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
  const anchor = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), toonMat({ color: 0xa88a45, flatShading: true }), pts.length); pts.forEach((p, i) => { dummy.position.set(p[0], p[1] - 0.2, p[2]); dummy.rotation.set(0, i * 1.3, 0); dummy.updateMatrix(); anchor.setMatrixAt(i, dummy.matrix); }); anchor.frustumCulled = false;
  world.scene.add(mesh, anchor); world.chainMesh = [mesh, anchor]; world.chains = chains.map((p) => ({ ax: p.a.q.x, az: p.a.q.z, bx: p.b.q.x, bz: p.b.q.z }));
  return chains;
}
