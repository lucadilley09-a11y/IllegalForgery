// The Gloom (from the map data pack): a flooded, haunted swamp. The purple fog lies on the low ground (Sleepy Gloom: it makes you drowsy), stone belltowers clear it around them,
// giant trees and rock pillars climb out of it, and the way on ends at the ruins of a hall in front of the Citadel. Everything is built from the finished height grid.
import * as THREE from 'three';
import { toonMat } from './toon.js';
import { mulberry32, smoothstep } from './rng.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SC, suOfZ, zOfSu, profile } from './layout.js';
import { col } from './caldera.js';
import { creatureGeometry } from './props.js';

export const slim = (g) => { const n = g.index ? g.toNonIndexed() : g.clone(), o = new THREE.BufferGeometry(); o.setAttribute('position', n.attributes.position); if (!n.attributes.normal) n.computeVertexNormals(); o.setAttribute('normal', n.attributes.normal); const c = n.attributes.color, k = c ? c.itemSize : 0, a = new Float32Array(n.attributes.position.count * 3); for (let i = 0; i < n.attributes.position.count; i++) { a[i * 3] = k ? c.getX(i) : 0.6; a[i * 3 + 1] = k ? c.getY(i) : 0.6; a[i * 3 + 2] = k ? c.getZ(i) : 0.6; } o.setAttribute('color', new THREE.BufferAttribute(a, 3)); return o; };
export const placed = (name, x, y, z, rot, sc = 1) => { const src = creatureGeometry(name); if (!src) return null; const g = slim(src); g.rotateY(rot); if (sc !== 1) g.scale(sc, sc, sc); g.translate(x, y, z); return g; };
const prism = (r, h, y, sides, hex, jit, rnd, rot = 0) => { const g = new THREE.CylinderGeometry(r * 0.985, r, h, sides, 1); g.rotateY(rot); g.translate(0, y + h / 2, 0); return col(g.toNonIndexed(), hex, jit, rnd); };

// numbers from the pack (file 02: Gloom dynamic data); the fog's height and the belltower radius are our own choices
export const GLOOM = { drowsyPerTick: 2.5, tickSeconds: 2.75, fogDepth: 16, bellClear: 36, bellFull: 18 };

export function buildGloom(world) {
  const T = world.terrain, rnd = mulberry32(world.seed ^ 0x910e0), parts = [], bells = [];
  const base = (z) => profile(suOfZ(z)) * SC;
  const fogTop = (x, z) => base(z) + GLOOM.fogDepth;
  const clearAt = (x, z) => { let k = 0; for (const b of bells) { const d = Math.hypot(b.x - x, b.z - z); k = Math.max(k, 1 - smoothstep(GLOOM.bellFull, GLOOM.bellClear, d)); } return k; };
  const inFog = (p) => p.y < fogTop(p.x, p.z) && clearAt(p.x, p.z) < 0.5;

  // ---- belltowers: evenly spread along the stage, on firm dry ground a little off the way through
  const free = (x, z, r) => Math.abs(x) < T.limitX(z) - r - 24 && !world.camps.some((c) => Math.hypot(c.x - x, c.z - z) < r + 24) && !T.pools.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + r + 3) && Math.hypot(T.temple.x - x, T.temple.z - z) > r + 36 && !T.towers.some((q) => Math.hypot(q.x - x, q.z - z) < q.r * 1.9 + r);
  for (let k = 0; k < 6; k++) {
    for (let tries = 0; tries < 160; tries++) {
      const su = 1790 + (k + 0.15 + rnd() * 0.7) * 85, z = zOfSu(su), x = T.lane(z) + (rnd() < 0.5 ? -1 : 1) * (22 + rnd() * 34);
      if (!free(x, z, 3.2)) continue;
      let lo = 1e9, hi = -1e9; for (let a = 0; a < 8; a++) { const h = T.heightAt(x + Math.cos(a * 0.785) * 3, z + Math.sin(a * 0.785) * 3); lo = Math.min(lo, h); hi = Math.max(hi, h); } if (hi - lo > 2.6) continue;
      const y = hi - 0.3, g = placed('belltower', x, y, z, rnd() * 6.28); if (!g) break; parts.push(g);
      world.props.addBigCollider({ type: 'cyl', x, z, y0: y - 3, y1: y + 14, r: 2.7, group: 'camp' }); world.props.reserve(x, z, 6); bells.push({ x, y, z }); break;
    }
  }

  // ---- the ruined hall at the far end: three low round steps, a ring of columns (some broken) and a gate of two tall columns with a fallen lintel, toward the Citadel
  const tp = T.temple, y0 = tp.y, tiers = [], colls = [];
  [[19, 0.9], [15.5, 0.9], [12, 0.9]].forEach(([r, h], i) => { parts.push(prism(r, h + (i ? 0 : 1.5), y0 - (i ? 0 : 1.5) + i * 0.9, 12, i % 2 ? 0x5a566a : 0x4d495c, 0.2, rnd, rnd() * 0.3)); colls.push({ x: tp.x, z: tp.z, y0: y0 - 1.5 + i * 0.9, y1: y0 + (i + 1) * 0.9, r }); });
  const topY = y0 + 1.8 - 0.9 + 0.9 * 0; const ringY = y0 + 0.9;
  for (let k = 0; k < 9; k++) { const a = k * 0.698 + 0.2, r = 16.8, x = tp.x + Math.cos(a) * r, z = tp.z + Math.sin(a) * r, v = k % 3 === 1 ? 1 : 0, g = placed('column' + v, x, ringY, z, rnd() * 6.28); if (g) { parts.push(g); colls.push({ x, z, y0: ringY - 0.2, y1: ringY + (v ? 3.8 : 6), r: 0.85 }); } }
  for (const sd of [-1, 1]) { const x = tp.x + sd * 5.4, z = tp.z - 7, g = placed('column0', x, y0 + 1.8, z, rnd() * 6.28, 1.35); if (g) { parts.push(g); colls.push({ x, z, y0: y0 + 1.6, y1: y0 + 1.8 + 8.1, r: 1.2 }); } }
  { const lg = new THREE.BoxGeometry(11.5, 1.1, 1.8); lg.rotateZ(0.12); lg.translate(tp.x + 1.5, y0 + 1.8 + 9.3, tp.z - 7); parts.push(col(lg.toNonIndexed(), 0x4d495c, 0.25, rnd)); }
  for (const g of parts) { g.deleteAttribute('uv'); if (g.index) { /* all parts are merged as plain triangle lists */ } }
  if (parts.length) {
    const mesh = new THREE.Mesh(mergeGeometries(parts, false), toonMat({ vertexColors: true, flatShading: true })); mesh.matrixAutoUpdate = false; world.scene.add(mesh); world.gloomMesh = mesh;
  }
  for (const c of colls) world.props[c.r > 3 ? 'addBigCollider' : 'addCollider']({ type: 'cyl', ...c, group: 'camp' });
  world.props.reserve(tp.x, tp.z, 24);

  // ---- lilypads: a few leaves and flowers drifting on every pool (one small mesh per pool, only shown close by)
  const pads = [], padG = creatureGeometry('lilypad'), mat = toonMat({ vertexColors: true, flatShading: true });
  if (padG) for (const q of T.pools) {
    if (!q.water) continue; const ps = [], n = Math.max(5, Math.min(38, Math.round(q.r * q.r * 0.028)));
    for (let i = 0; i < n; i++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * (q.r - 1.4), sc = 0.9 + rnd() * 0.8, g = slim(padG); g.rotateY(rnd() * 6.28); g.scale(sc, sc, sc); g.translate(q.x + Math.cos(a) * d, 0, q.z + Math.sin(a) * d); ps.push(g); }
    const pool = world.swamp.find((s) => s.x === q.x && s.z === q.z); const y = pool ? pool.y : q.y;
    const m = new THREE.Mesh(mergeGeometries(ps, false), mat); m.position.y = y + 0.04; m.visible = false; world.scene.add(m); pads.push({ m, x: q.x, z: q.z });
  }
  return {
    bells, fogTop, clearAt, inFog,
    update(p) { for (const q of pads) q.m.visible = Math.hypot(p.x - q.x, p.z - q.z) < 110; },
  };
}
