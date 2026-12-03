// Trees, rocks, spires and plants. Each kind is a small hand-built template; every chunk of mountain merges its props into
// one mesh (one draw call), and trunks and boulders get colliders so they can be walked around and climbed.
import * as THREE from 'three';
import { toonMat } from './toon.js';
import { CFG } from './config.js';
import { propMul } from './variants.js';
import { BIOMES, biomeIndex } from './biomes.js';
import { mulberry32, smoothstep, clamp } from './rng.js';
import { CHUNK_M, tOfZ } from './terrain.js';
import { addGrain, makeDetailTexture } from './detail.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);
const col = (hex) => new THREE.Color().setRGB(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, THREE.SRGBColorSpace);

// ---- template building ---------------------------------------------------------------------------------------------
class Tpl {
  constructor() { this.pos = []; this.col = []; this.sway = []; this.nrm = []; }
  add(geo, color, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, sway = 0, jitter = 0, seed = 1, shade = 0.18, moss = 0, mossColor = null } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone(); if (!g.attributes.normal) g.computeVertexNormals();
    E.set(rx, ry, rz); Q.setFromEuler(E); M4.compose(V.set(x, y, z), Q, S.set(sx, sy, sz)); g.applyMatrix4(M4);
    const p = g.attributes.position, nm = g.attributes.normal, rnd = mulberry32(seed * 7919 + 3); jitter *= 0.45;
    const c = color.clone();
    let minY = 1e9, maxY = -1e9; for (let i = 0; i < p.count; i++) { minY = Math.min(minY, p.getY(i)); maxY = Math.max(maxY, p.getY(i)); }
    for (let i = 0; i < p.count; i += 3) { // per-triangle shade variation gives the faceted, hand-painted look
      const s = 1 + (rnd() - 0.5) * jitter;
      for (let k = 0; k < 3; k++) {
        const idx = i + k, y = p.getY(idx), f = (y - minY) / Math.max(0.001, maxY - minY);
        const v = s * (1 - shade + shade * 2 * f * 0.5 + shade * 0.5);
        const mk = moss ? Math.min(1, Math.max(0, (nm.getY(idx) - 0.45) / 0.3)) * moss : 0, mc = mossColor || c; // moss (or snow) settles on the tops
        this.pos.push(p.getX(idx), y, p.getZ(idx)); this.col.push(c.r * v * (1 - mk) + mc.r * mk * (0.9 + 0.1 * v), c.g * v * (1 - mk) + mc.g * mk * (0.9 + 0.1 * v), c.b * v * (1 - mk) + mc.b * mk * (0.9 + 0.1 * v)); this.sway.push(sway * (0.4 + 0.6 * f)); this.nrm.push(nm.getX(idx), nm.getY(idx), nm.getZ(idx));
      }
    }
    return this;
  }
  done() { return { pos: new Float32Array(this.pos), col: new Float32Array(this.col), sway: new Float32Array(this.sway), nrm: new Float32Array(this.nrm), n: this.pos.length / 3 }; }
}
// DQ is the detail level the templates are built at: 1 = full, 0.5 = the cheap far-away version (fewer sides, one subdivision less)
let DQ = 1;
const cyl = (r0, r1, h, seg = 9) => new THREE.CylinderGeometry(r1, r0, h, Math.max(3, Math.round(seg * DQ)), 1).translate(0, h / 2, 0);
const cone = (r, h, seg = 8) => new THREE.ConeGeometry(r, h, Math.max(3, Math.round(seg * DQ)), 1, true).translate(0, h / 2, 0);
const ico = (r, d = 1) => new THREE.IcosahedronGeometry(r, DQ < 1 ? Math.max(0, d - 1) : d);
const sph = (r, w, h) => new THREE.SphereGeometry(r, Math.max(4, Math.round(w * DQ)), Math.max(3, Math.round(h * DQ)));
function lump(geo, amt, seed) { const p = geo.attributes.position, rnd = mulberry32(seed); const seen = new Map();
  for (let i = 0; i < p.count; i++) { const k = p.getX(i).toFixed(3) + p.getY(i).toFixed(3) + p.getZ(i).toFixed(3); if (!seen.has(k)) seen.set(k, 1 + (rnd() - 0.5) * amt); const f = seen.get(k); p.setXYZ(i, p.getX(i) * f, p.getY(i) * (1 + (f - 1) * 0.6), p.getZ(i) * f); } return geo; }

const T = {}, TF = {};
function build(T) {
  const BARK = col(0x6b4a32), BARK2 = col(0x5a4630), LEAF = col(0x4f9a3a), LEAF2 = col(0x2f7a38), PALM = col(0x5fae45);
  // palm: bent trunk, a crown of fronds
  for (let v = 0; v < 3; v++) {
    const t = new Tpl(); let x = 0, y = 0; const bend = 0.12 + v * 0.05, h = 1.7 + v * 0.25;
    for (let s = 0; s < 4; s++) { t.add(cyl(0.26 - s * 0.03, 0.23 - s * 0.03, h, 5), BARK, { x, y, rz: -bend * (s + 1) * 0.35, shade: 0.12, seed: v + s }); const ang = bend * (s + 1) * 0.35; x += Math.sin(ang) * h * 0.97; y += Math.cos(ang) * h * 0.97; }      // each trunk piece starts exactly where the last one ends
    for (let f = 0; f < 11; f++) { const a = (f / 11) * Math.PI * 2, up = f % 3 === 0 ? 0.55 : 1.15; t.add(sph(0.5, 9, 5), f % 2 ? PALM : LEAF, { x: x + Math.cos(a) * 1.0, y: y - (up - 0.55) * 0.35, z: Math.sin(a) * 1.0, sx: 0.5, sy: 0.07, sz: 1.9, ry: -a + Math.PI / 2, rx: -up * 0.5, sway: 1.2, jitter: 0.12, seed: f, shade: 0.28 }); }
    t.add(ico(0.28, 0), BARK2, { x, y, shade: 0.1 });
    T['palm' + v] = { tpl: t.done(), coll: { type: 'cyl', r: 0.3, h: y } };
  }
  // jungle tree: buttress roots, tall trunk, layered canopy
  for (let v = 0; v < 3; v++) {
    const t = new Tpl(), H = 10 + v * 2.5;
    t.add(cyl(0.62, 0.42, H, 7), BARK, { jitter: 0.1, seed: v });
    for (let r = 0; r < 4; r++) { const a = r * 1.57 + v; t.add(cone(0.4, 2.4, 3), BARK2, { x: Math.cos(a) * 0.42, z: Math.sin(a) * 0.42, rx: Math.sin(a) * 0.5, rz: -Math.cos(a) * 0.5, y: -0.1 }); }
    for (let c = 0; c < 4; c++) { const a = c * 1.9 + v; t.add(lump(ico(3.1 - c * 0.2, 1), 0.22, v * 9 + c), c % 2 ? LEAF2 : LEAF, { x: Math.cos(a) * 1.9, z: Math.sin(a) * 1.9, y: H - 0.5 + c * 0.7, sy: 0.75, sway: 1, jitter: 0.25, seed: c + v }); }
    T['jungle' + v] = { tpl: t.done(), coll: { type: 'cyl', r: 0.55, h: H } };
  }
  // pines (snow on the boughs)
  for (let v = 0; v < 3; v++) {
    const t = new Tpl(), H = 9 + v * 2.2, SN = col(0xeef4fa), PI = col(0x2a5a46);
    t.add(cyl(0.3, 0.2, H * 0.55, 6), BARK2, { seed: v });
    for (let k = 0; k < 5; k++) { const r = 2.0 - k * 0.32, y = H * 0.2 + k * H * 0.15; t.add(cone(r, 2.6, 7), PI, { y, sway: 1, jitter: 0.2, seed: k + v }); t.add(cone(r * 0.82, 1.2, 7), SN, { y: y + 1.45, sway: 1, seed: k }); }
    T['pine' + v] = { tpl: t.done(), coll: { type: 'cyl', r: 0.28, h: H * 0.6 } };
  }
  // burnt trees
  for (let v = 0; v < 2; v++) {
    const t = new Tpl(), CH = col(0x2a2322), CH2 = col(0x3a2c28), H = 5 + v * 2;
    t.add(cyl(0.34, 0.14, H, 5), CH, { jitter: 0.15, seed: v });
    for (let b = 0; b < 3; b++) { const a = b * 2.1 + v; t.add(cyl(0.14, 0.05, 2.4, 4), CH2, { x: 0, y: H * (0.45 + b * 0.18), rx: Math.sin(a) * 0.9, rz: -Math.cos(a) * 0.9, ry: a }); }
    T['dead' + v] = { tpl: t.done(), coll: { type: 'cyl', r: 0.3, h: H } };
  }
  // rocks: faceted lumps; big ones are climbing practice
  const rockCols = { shore: [0x8f877b, 0x6f685e], canopy: [0x6c7560, 0x4d5646], frost: [0x7d8794, 0x5a6472], ember: [0x4d3830, 0x2c211e], crown: [0x7b7682, 0x58535f], mesa: [0xb35f3c, 0x7e3f2c], roots: [0x5c5246, 0x3c352e], gloom: [0x5a566a, 0x3b384a], citadel: [0x8a8478, 0x5c564e] };
  for (const [id, [a, b]] of Object.entries(rockCols)) for (let v = 0; v < 3; v++) {
    const t = new Tpl(); const R = 1 + v * 0.55;
    t.add(lump(ico(R, 1), 0.5, v * 31 + id.length), col(v % 2 ? a : b), { sy: 0.78, y: R * 0.35, jitter: 0.22, seed: v + 5, shade: 0.22 });
    if (id === 'frost') t.add(lump(ico(R * 0.8, 1), 0.4, v), col(0xeef4fa), { sy: 0.4, y: R * 0.95, jitter: 0.1 });
    T['rock_' + id + v] = { tpl: t.done(), coll: { type: 'sph', r: R * 0.82, yo: R * 0.4 } };
  }
  // spires (ember, crown): tall stone fingers
  for (const [id, a] of [['ember', 0x3a2a26], ['crown', 0x6f6a78]]) for (let v = 0; v < 2; v++) {
    const t = new Tpl(), H = 7 + v * 5, C = col(a);
    t.add(lump(cyl(1.25 + v * 0.3, 0.45, H, 5), 0.3, v + 3), C, { jitter: 0.25, seed: v, shade: 0.25 });
    t.add(lump(cyl(0.9, 0.3, H * 0.6, 5), 0.3, v + 8), C.clone().multiplyScalar(0.85), { x: 1.3, z: 0.4, jitter: 0.25, seed: v + 2, shade: 0.25 });
    T['spire_' + id + v] = { tpl: t.done(), coll: { type: 'cyl', r: 1.0 + v * 0.25, h: H } };
  }
  // boulder stacks: big rounded stones piled into climbable towers, moss or snow on top (the shapes in the reference shots)
  const STACK = { shore: [0x74705f, 0x58554a, 0xd0a468, 0.62], canopy: [0x7a6e5e, 0x544a3f, 0x56a850, 0.55], frost: [0x6a7a8c, 0x52627a, 0xeef4fa, 0.9], ember: [0x5a3d34, 0x33251f, 0x3a2a26, 0], crown: [0x857f94, 0x635d75, 0xdcd6e6, 0.35], mesa: [0xb86a44, 0x84452e, 0xd09060, 0.3], roots: [0x5a5046, 0x3c352e, 0x4e8a46, 0.7], gloom: [0x5c5870, 0x3d3a4e, 0x5a8a5a, 0.55], citadel: [0x8f897b, 0x615b52, 0xa8843a, 0.12] };
  for (const [id, [a, b, mc, ma]] of Object.entries(STACK)) for (let v = 0; v < 3; v++) {
    const t = new Tpl(), rnd = mulberry32(v * 97 + id.length * 13), parts = [], C1 = col(a), C2 = col(b), M = col(mc);
    const put = (r, x, y, z, sy) => { parts.push({ r, x, y, z }); t.add(lump(ico(r, 1), 0.32, (rnd() * 1e5) | 0), rnd() < 0.5 ? C1 : C2, { x, y, z, sy, ry: rnd() * 6, jitter: 0.2, seed: parts.length + v, shade: 0.3, moss: ma, mossColor: M }); };
    put(3.0 + rnd() * 0.6, 0, 1.5, 0, 0.78);
    const n = 3 + ((rnd() * 2) | 0); for (let i = 0; i < n; i++) { const a2 = i / n * 6.283 + rnd(), d = 2.3 + rnd() * 0.9; put(1.6 + rnd() * 1.0, Math.cos(a2) * d, 0.9 + rnd() * 0.8, Math.sin(a2) * d, 0.85); }
    for (let i = 0; i < 2; i++) put(1.6 + rnd() * 0.7, (rnd() - 0.5) * 2.2, 3.6 + i * 1.4, (rnd() - 0.5) * 2.2, 0.85);
    put(1.2 + rnd() * 0.4, (rnd() - 0.5) * 1.2, 5.9, (rnd() - 0.5) * 1.2, 0.8);
    T['stack_' + id + v] = { tpl: t.done(), colls: parts.map((q) => ({ r: q.r * 0.86, x: q.x, y: q.y, z: q.z })), rad: 4.2 };
  }
  // tall grass: dry gold on the shore, green in the forest
  for (const [nm, c1, c2] of [['tuftDry', 0xd2ac5e, 0xb28a43], ['tuftGreen', 0x6aa846, 0x4f8a36]]) { const t = new Tpl(); for (let i = 0; i < 16; i++) { const a = i * 0.71; t.add(cone(0.05, 1.1 + (i % 5) * 0.27, 3), col(i % 2 ? c1 : c2), { x: Math.cos(a) * 0.2, z: Math.sin(a) * 0.2, rx: Math.sin(a) * 0.42, rz: -Math.cos(a) * 0.42, sway: 1.4, seed: i }); } T[nm] = { tpl: t.done() }; }
  // broad-leaf jungle plant
  { const t = new Tpl(); for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.3; t.add(sph(0.5, 10, 6), col(i % 2 ? 0x3f9a4a : 0x2f7f3c), { x: Math.cos(a) * 0.55, y: 0.45 + (i % 2) * 0.15, z: Math.sin(a) * 0.55, sx: 1.5, sy: 0.07, sz: 0.55, ry: -a, rz: 0.35, sway: 1, seed: i, shade: 0.3 }); } t.add(cyl(0.05, 0.04, 0.5, 5), col(0x3a6a2e), {}); T.bigleaf = { tpl: t.done() }; }
  // small plants
  { const t = new Tpl(); for (let i = 0; i < 4; i++) t.add(cone(0.12, 0.8, 3), i % 2 ? LEAF : PALM, { x: (i - 1.5) * 0.12, rx: (i - 1.5) * 0.25, rz: (i % 2 - 0.5) * 0.5, sway: 1, seed: i }); T.grass = { tpl: t.done() }; }
  { const t = new Tpl(); for (let i = 0; i < 6; i++) { const a = i * 1.05; t.add(cone(0.22, 1.7, 3), i % 2 ? LEAF2 : LEAF, { rx: Math.cos(a) * 1.0, rz: -Math.sin(a) * 1.0, ry: a, sway: 1, seed: i }); } T.fern = { tpl: t.done() }; }
  { const t = new Tpl(); t.add(lump(ico(0.9, 1), 0.3, 4), LEAF2, { sy: 0.8, y: 0.5, sway: 0.5, jitter: 0.3 }); t.add(lump(ico(0.6, 1), 0.3, 5), LEAF, { x: 0.7, y: 0.35, sway: 0.5 }); T.bush = { tpl: t.done() }; }
  { const t = new Tpl(), TH = col(0x6a3a5a); t.add(lump(ico(0.8, 0), 0.2, 9), col(0x3f2f3a), { sy: 0.7, y: 0.5 });
    for (let i = 0; i < 9; i++) { const a = i * 0.7; t.add(cone(0.07, 0.9, 3), TH, { y: 0.4, rx: Math.cos(a) * 1.0, rz: -Math.sin(a) * 1.0, ry: a * 1.7 }); }
    T.thorn = { tpl: t.done(), coll: { type: 'sph', r: 0.85, yo: 0.5 }, hazard: 'thorn' }; }
  { const t = new Tpl(); t.add(cyl(0.2, 0.17, 4.2, 9), col(0x9a8f7c), { rz: Math.PI / 2, y: 0.32, jitter: 0.2, seed: 2 }); t.add(cyl(0.1, 0.08, 1.4, 6), col(0x8a7f6c), { rz: Math.PI / 2 + 0.5, x: 0.6, y: 0.2, z: 0.2, jitter: 0.2, seed: 3 }); T.driftwood = { tpl: t.done() }; }
  { const t = new Tpl(), IC = col(0xbfe7f5); for (let i = 0; i < 4; i++) t.add(cone(0.35, 1.8 + i * 0.5, 5), IC, { x: Math.cos(i * 1.6) * 0.5, z: Math.sin(i * 1.6) * 0.5, rx: Math.sin(i) * 0.25, rz: Math.cos(i) * 0.25, jitter: 0.3, seed: i }); T.ice = { tpl: t.done() }; }
}
build(T); DQ = 0.5; build(TF); DQ = 1;
// The Kiln has the Caldera's black stone, so it shares its shapes (the shapes are looked up by name, so give it the same ones)
for (const tab of [T, TF]) for (const k of Object.keys(tab)) if (/^(rock|stack|spire)_ember/.test(k)) tab[k.replace('_ember', '_kiln')] = tab[k];     // full-detail templates, then the cheap far versions of the same shapes

// The Blender-made trees, rocks and plants (assets/props.glb) replace the built-in shapes one by one: every shape in the file (name, and name_lo for the cheap
// far version) swaps in its mesh, with the colours and the wind-sway weights painted into it. Colliders stay as they are. If the file fails to load, nothing changes.
const BIOMES_ROCK = { shore: 1, canopy: 1, frost: 1, ember: 1, crown: 1, mesa: 1, roots: 1, gloom: 1, citadel: 1 };
function tplFrom(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = p.count, c = g.attributes.color, sw = g.attributes._sway || g.attributes._SWAY, nm = g.attributes.normal;
  const col = new Float32Array(n * 3), sway = new Float32Array(n), nrm = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { if (c) { col[i * 3] = c.getX(i); col[i * 3 + 1] = c.getY(i); col[i * 3 + 2] = c.getZ(i); } else col.fill(0.6, i * 3, i * 3 + 3); if (sw) sway[i] = sw.getX(i); nrm[i * 3] = nm.getX(i); nrm[i * 3 + 1] = nm.getY(i); nrm[i * 3 + 2] = nm.getZ(i); }
  return { pos: new Float32Array(p.array.slice(0, n * 3)), col, sway, nrm, n };
}
export async function loadPropModels() {
  if (new URLSearchParams(location.search).has('noprops')) return;       // ?noprops=1 shows the built-in shapes (for comparing)
  try {
    const gl = await new GLTFLoader().loadAsync(new URL('./assets/props.glb', import.meta.url).href); let n = 0;
    for (const name of Object.keys(T)) for (const [tab, nm] of [[T, name], [TF, name]]) { const o = gl.scene.getObjectByName(tab === TF ? name + '_lo' : name); const mesh = o && (o.isMesh ? o : o.children.find((k) => k.isMesh)); if (mesh && tab[nm]) { tab[nm].tpl = tplFrom(mesh.geometry); n++; } }
    if (!n) console.warn('props.glb had no matching shapes');
    for (const nm of ['urchin', 'boombush', 'hive', 'bee', 'scorpion', 'mesa_arch0', 'mesa_arch1', 'capybara', 'palm0', 'palm1', 'palm2', 'belltower', 'lilypad', 'flytrap_a', 'flytrap_b', 'frog', 'ghost', 'mace', 'saw', 'roller']) { const o = gl.scene.getObjectByName(nm); const mesh = o && (o.isMesh ? o : o.children.find((k) => k.isMesh)); if (mesh) CREATURE_GEO[nm] = mesh.geometry; }
    for (const [name, def] of Object.entries(NEWCOLL)) { const o = gl.scene.getObjectByName(name), lo = gl.scene.getObjectByName(name + '_lo'), mesh = (x) => x && (x.isMesh ? x : x.children.find((k) => k.isMesh)); if (!mesh(o)) continue; T[name] = { tpl: tplFrom(mesh(o).geometry), ...def }; TF[name] = { tpl: tplFrom((mesh(lo) || mesh(o)).geometry), ...def }; }
    // extra variants of the same kind (so no two trees or rocks in a row look alike): they share the collider of a similar-sized original and join the same spawn tables
    const EXTRA = { palm3: 'palm0', palm4: 'palm1', jungle3: 'jungle0', jungle4: 'jungle1', pine3: 'pine0', pine4: 'pine1', dead2: 'dead0', palm5: 'palm2', palm6: 'palm0', palm7: 'palm1', jungle5: 'jungle2', jungle6: 'jungle0', jungle7: 'jungle1', pine5: 'pine2', pine6: 'pine0', pine7: 'pine1', dead3: 'dead1', dead4: 'dead0' };
    for (const b of Object.keys(BIOMES_ROCK)) { EXTRA['rock_' + b + '3'] = 'rock_' + b + '1'; EXTRA['rock_' + b + '4'] = 'rock_' + b + '1'; }
    for (const [ex, base] of Object.entries(EXTRA)) { const o = gl.scene.getObjectByName(ex), lo = gl.scene.getObjectByName(ex + '_lo'); const mesh = (x) => x && (x.isMesh ? x : x.children.find((k) => k.isMesh)); if (!mesh(o) || !T[base]) continue;
      T[ex] = { ...T[base], tpl: tplFrom(mesh(o).geometry) }; TF[ex] = { ...(TF[base] || T[base]), tpl: tplFrom((mesh(lo) || mesh(o)).geometry) };
      for (const tab of Object.values(TABLES)) { const e = tab.find((r) => r[0] === base); if (e) { const w = e[1] * 0.4; e[1] -= w; tab.push([ex, w]); } } }       // the new variants take a share of the original's weight, so the mix of trees, rocks and plants stays the same
  } catch (e) { console.warn('prop models failed to load, using the built-in shapes', e); }
  finally { for (const tab of Object.values(TABLES)) for (let i = tab.length - 1; i >= 0; i--) if (!T[tab[i][0]]) tab.splice(i, 1); }       // a shape that could not be loaded is simply not planted
}

export const TABLES = {
  shore: [['palm0', 3], ['palm1', 3], ['palm2', 2], ['stack_shore0', 2], ['stack_shore1', 2], ['stack_shore2', 1], ['rock_shore0', 2], ['rock_shore1', 2], ['driftwood', 2], ['seagrape0', 2], ['seagrape1', 2], ['tuftShore', 22], ['grass', 3], ['bush', 2], ['shell', 3]],
  canopy: [['jungle0', 6], ['jungle1', 5], ['jungle2', 3], ['bigleaf', 7], ['fern', 6], ['bush', 3], ['tuftGreen', 6], ['thorn', 3], ['stack_canopy0', 2], ['stack_canopy1', 1], ['rock_canopy1', 2], ['willow0', 2], ['willow1', 2], ['willow2', 1], ['monstera0', 3], ['monstera1', 3], ['flower0', 4], ['flower1', 4], ['log0', 1.5]],
  frost: [['pine0', 6], ['pine1', 5], ['pine2', 3], ['stack_frost0', 2], ['stack_frost1', 2], ['rock_frost0', 3], ['rock_frost1', 2], ['ice', 3], ['winterberry0', 2], ['winterberry1', 2], ['deadpine0', 1.5], ['deadpine1', 1.5], ['deadpine2', 1.5], ['tuftFrost', 10], ['log1', 1.5]],
  ember: [['dead0', 4], ['dead1', 3], ['stack_ember0', 3], ['stack_ember1', 2], ['stack_ember2', 2], ['rock_ember0', 4], ['rock_ember1', 3], ['spire_ember0', 2], ['charstump0', 2], ['charstump1', 2], ['obsidian0', 1.5], ['obsidian1', 1.5]],
  crown: [['stack_crown0', 3], ['stack_crown1', 2], ['stack_crown2', 2], ['rock_crown0', 3], ['rock_crown1', 2], ['spire_crown0', 2], ['tuftPale', 4]],
  // the biomes a day can pick instead of the Tropics and the Alpine (their shapes are made in Blender; the colliders are set here)
  kiln: [['dead0', 3], ['dead1', 2], ['stack_kiln0', 3], ['stack_kiln1', 2], ['stack_kiln2', 2], ['rock_kiln0', 4], ['rock_kiln1', 3], ['spire_kiln0', 3], ['spire_kiln1', 1], ['charstump0', 1], ['obsidian0', 2], ['obsidian1', 2]],
  mesa: [['cactus0', 5], ['cactus1', 4], ['cactus2', 3], ['cactusRound', 4], ['butte0', 2], ['butte1', 1], ['rock_mesa0', 3], ['rock_mesa1', 3], ['stack_mesa0', 2], ['stack_mesa1', 2], ['dryBush', 9], ['tuftDry', 10], ['spire_mesa0', 2], ['spire_mesa1', 1], ['joshua0', 2], ['joshua1', 2], ['joshua2', 1], ['acacia0', 1.5], ['acacia1', 1.5], ['agave', 3], ['bones', 0.8]],
  // the Gloom (a flooded, haunted swamp) and the Citadel (a ruined stone tower): the last two stages of the other route; the day picks Caldera + Kiln or Gloom + Citadel
  gloom: [['cypress0', 5], ['cypress1', 4], ['cypress2', 3], ['giant0', 0.9], ['giant1', 0.7], ['stack_gloom0', 1.5], ['stack_gloom1', 1], ['rock_gloom0', 3], ['rock_gloom1', 3], ['cattail', 14], ['ravennest', 1.2], ['petrified', 0.8], ['fence', 1.6], ['fern', 3], ['bush', 2], ['thorn', 2]],
  citadel: [['column0', 3], ['column1', 3], ['stack_citadel0', 2], ['stack_citadel1', 2], ['rock_citadel0', 4], ['rock_citadel1', 4], ['brazier', 0.8], ['tuftPale', 2]],
  roots: [['twisted0', 5], ['twisted1', 4], ['twisted2', 3], ['rootArch0', 2], ['rootArch1', 2], ['mushroom0', 5], ['mushroom1', 4], ['rootMound', 4], ['redwood0', 3], ['redwood1', 3], ['redwood2', 2], ['stump0', 1], ['stump1', 1], ['rock_roots0', 3], ['rock_roots1', 3], ['stack_roots0', 2], ['fern', 8], ['bush', 3], ['tuftGreen', 6], ['thorn', 3], ['toadstool', 7], ['log0', 1.5]],
};
const NEWCOLL = {
  cactus0: { coll: { type: 'cyl', r: 0.5, h: 3.6 } }, cactus1: { coll: { type: 'cyl', r: 0.5, h: 4.6 } }, cactus2: { coll: { type: 'cyl', r: 0.5, h: 5.4 } }, cactusRound: { coll: { type: 'sph', r: 0.62, yo: 0.5 } },
  butte0: { coll: { type: 'cyl', r: 3.3, h: 9 } }, butte1: { coll: { type: 'cyl', r: 4.1, h: 13.5 } }, spire_mesa0: { coll: { type: 'cyl', r: 1.1, h: 7 } }, spire_mesa1: { coll: { type: 'cyl', r: 1.35, h: 12 } },
  twisted0: { coll: { type: 'cyl', r: 0.55, h: 6 } }, twisted1: { coll: { type: 'cyl', r: 0.55, h: 7.4 } }, twisted2: { coll: { type: 'cyl', r: 0.55, h: 8.8 } },
  rootArch0: { colls: [{ r: 0.8, x: -2.6, y: 0.9, z: 0 }, { r: 0.8, x: 2.6, y: 0.9, z: 0 }, { r: 0.7, x: -2.1, y: 2.0, z: 0 }, { r: 0.7, x: 2.1, y: 2.0, z: 0 }], rad: 3.2 },
  rootArch1: { colls: [{ r: 0.85, x: -3.2, y: 1.0, z: 0 }, { r: 0.85, x: 3.2, y: 1.0, z: 0 }, { r: 0.75, x: -2.6, y: 2.3, z: 0 }, { r: 0.75, x: 2.6, y: 2.3, z: 0 }], rad: 3.8 },
  willow0: { coll: { type: 'cyl', r: 0.45, h: 5 } }, willow1: { coll: { type: 'cyl', r: 0.45, h: 5.5 } }, willow2: { coll: { type: 'cyl', r: 0.45, h: 6 } },
  redwood0: { coll: { type: 'cyl', r: 1.5, h: 12 } }, redwood1: { coll: { type: 'cyl', r: 1.65, h: 14 } }, redwood2: { coll: { type: 'cyl', r: 1.8, h: 16 } },
  stump0: { coll: { type: 'cyl', r: 1.7, h: 2.5 } }, stump1: { coll: { type: 'cyl', r: 2.05, h: 3.6 } },
  winterberry0: { coll: { type: 'cyl', r: 0.25, h: 1.4 } }, winterberry1: { coll: { type: 'cyl', r: 0.25, h: 1.8 } },
  deadpine0: { coll: { type: 'cyl', r: 0.4, h: 5.5 } }, deadpine1: { coll: { type: 'cyl', r: 0.4, h: 6.5 } }, deadpine2: { coll: { type: 'cyl', r: 0.42, h: 7.5 } },
  joshua0: { coll: { type: 'cyl', r: 0.3, h: 2 } }, joshua1: { coll: { type: 'cyl', r: 0.3, h: 2.4 } }, joshua2: { coll: { type: 'cyl', r: 0.32, h: 2.8 } },
  acacia0: { coll: { type: 'cyl', r: 0.24, h: 3.2 } }, acacia1: { coll: { type: 'cyl', r: 0.26, h: 3.8 } },
  monstera0: {}, monstera1: {}, seagrape0: {}, seagrape1: {},
  cypress0: { coll: { type: 'cyl', r: 0.85, h: 9 } }, cypress1: { coll: { type: 'cyl', r: 0.9, h: 11 } }, cypress2: { coll: { type: 'cyl', r: 0.95, h: 13 } },
  giant0: { coll: { type: 'cyl', r: 2.3, h: 38 } }, giant1: { coll: { type: 'cyl', r: 2.6, h: 46 } },
  cattail: {}, ravennest: {}, petrified: { coll: { type: 'cyl', r: 0.5, h: 2 } }, fence: { colls: [{ r: 0.55, x: -1.1, y: 0.7, z: 0 }, { r: 0.55, x: 0, y: 0.7, z: 0 }, { r: 0.55, x: 1.1, y: 0.7, z: 0 }], rad: 1.8 },
  column0: { coll: { type: 'cyl', r: 0.85, h: 6 } }, column1: { coll: { type: 'cyl', r: 0.8, h: 3.8 } }, brazier: { coll: { type: 'cyl', r: 0.5, h: 1.2 } },
  flower0: {}, flower1: {}, shell: {}, toadstool: {}, agave: {}, tuftFrost: {}, tuftPale: {}, tuftShore: {}, obsidian0: {}, obsidian1: {},
  log0: { coll: { type: 'cyl', r: 0.4, h: 0.8 } }, log1: { coll: { type: 'cyl', r: 0.4, h: 0.8 } }, bones: {}, charstump0: { coll: { type: 'cyl', r: 0.6, h: 1.1 } }, charstump1: { coll: { type: 'cyl', r: 0.7, h: 1.7 } },
  rootMound: { coll: { type: 'sph', r: 1.1, yo: 0.5 } }, mushroom0: { coll: { type: 'cyl', r: 0.55, h: 2.6 } }, mushroom1: { coll: { type: 'cyl', r: 0.6, h: 3.9 } },
};
const MISSING = new Set();
const CREATURE_GEO = {};
// geometry of one of the living hazards (urchin, boombush, hive, bee, scorpion) as made in Blender, or null if the file did not load
export function creatureGeometry(name) { return CREATURE_GEO[name] || null; }
// true when a sphere is completely inside the ground (such a collider could never be touched, and the shape would be invisible)
const _bo = {}; function buriedAt(tr, x, y, z, r) { return tr.closest(x, y, z, 0.05, _bo) && _bo.dist < -(r + 1.0); }
const SMALL = new Set(['cattail', 'ravennest', 'dryBush', 'grass', 'fern', 'bush', 'thorn', 'driftwood', 'ice', 'tuftDry', 'tuftGreen', 'bigleaf', 'monstera0', 'monstera1', 'seagrape0', 'seagrape1', 'winterberry0', 'winterberry1', 'flower0', 'flower1', 'shell', 'toadstool', 'agave', 'tuftFrost', 'tuftPale', 'tuftShore', 'obsidian0', 'obsidian1', 'log0', 'log1', 'bones', 'charstump0', 'charstump1']);
const DENSITY = { shore: 39, canopy: 81, frost: 51, ember: 54, kiln: 33, crown: 21, mesa: 39, roots: 84, gloom: 60, citadel: 30 };       // 60 times the field guide's multipliers (shore 0.65, tropics 1.35, roots 1.4, alpine 0.85, mesa 0.65, caldera 0.9, kiln 0.55, peak 0.35)
const MATERIAL_TINT = { frost: 1 };

let _detail = null;
// Reuses the terrain grain on props too (the flat-shaded rocks gain a stone-like grit); trunks and leaves get a lighter touch.
function addGrainHook(mat) {
  const tmp = { onBeforeCompile: null }; addGrain(tmp, _detail || (_detail = makeDetailTexture()), 0.7, false); const f = tmp.onBeforeCompile;
  return (sh) => { f(sh); };
}

export class Props {
  constructor(terrain, seed) {
    this.terrain = terrain; this.seed = seed;
    this.grid = new Map();      // spatial hash of colliders, 8 m cells
    this.hazards = [];          // thorn bushes (hurt on touch)
    this.meshes = []; this.lodD = 100; this.lodS = 1;
    this.uniforms = { uTime: { value: 0 }, uWind: { value: 0.3 } };
    this.material = toonMat({ vertexColors: true });
    const grainCompile = addGrainHook(this.material);
    this.material.onBeforeCompile = (sh) => {
      grainCompile(sh);
      sh.uniforms.uTime = this.uniforms.uTime; sh.uniforms.uWind = this.uniforms.uWind;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float sway;\nuniform float uTime;\nuniform float uWind;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = position.x * 0.31 + position.z * 0.27;
        transformed.x += sway * uWind * 0.11 * sin(uTime * 1.7 + ph);
        transformed.z += sway * uWind * 0.08 * sin(uTime * 1.3 + ph * 1.3);`);
    };
  }

  _cell(x, z) { return Math.floor(x / 8) * 4096 + Math.floor(z / 8); }
  addCollider(c) { const k = this._cell(c.x, c.z); let a = this.grid.get(k); if (!a) this.grid.set(k, (a = [])); a.push(c); if (this._cur && c.group !== 'wreck' && c.group !== 'camp') this._cur.push(c); }
  // A wide collider (a temple tier, 20 m across) has to be found from anywhere near it, so it is filed under every grid cell its footprint touches, not only its centre's.
  addBigCollider(c) { for (let i = Math.floor((c.x - c.r) / 8); i <= Math.floor((c.x + c.r) / 8); i++) for (let j = Math.floor((c.z - c.r) / 8); j <= Math.floor((c.z + c.r) / 8); j++) { const k = i * 4096 + j; let a = this.grid.get(k); if (!a) this.grid.set(k, (a = [])); a.push(c); } }
  // Calls fn for every collider within r of (x,z).
  near(x, z, r, fn) {
    const x0 = Math.floor((x - r) / 8), x1 = Math.floor((x + r) / 8), z0 = Math.floor((z - r) / 8), z1 = Math.floor((z + r) / 8);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const a = this.grid.get(i * 4096 + j); if (a) for (const c of a) fn(c); }
  }

  setup(scene) { this.scene = scene; this.byChunk = new Map(); this.count = 0; this.reserved = []; this._cur = null; }
  // keep trees and rocks off a spot (an item, a creature, a rope) that was placed before the ground around it was built
  reserve(x, z, r) { this.reserved.push({ x, z, r }); }
  dropChunk(cx, cz) {
    const k = cx * 8192 + cz, rec = this.byChunk.get(k); if (!rec) return; this.byChunk.delete(k);
    for (const m of rec.meshes) { this.scene.remove(m); m.geometry.dispose(); } this.meshes = this.meshes.filter((m) => !rec.meshes.includes(m));
    for (const c of rec.colliders) { const a = this.grid.get(this._cell(c.x, c.z)); if (a) { const i = a.indexOf(c); if (i >= 0) a.splice(i, 1); } if (c.hazard) { const i = this.hazards.indexOf(c); if (i >= 0) this.hazards.splice(i, 1); } }
    this.count -= rec.count;
  }
  buildChunk(cx, cz) {
    const scene = this.scene, tr = this.terrain, { X0, Z0 } = CFG.grid, key = cx * 8192 + cz; if (this.byChunk.has(key)) return;
    const rec0 = { meshes: [], colliders: [], count: 0 }; this.byChunk.set(key, rec0); this._cur = rec0.colliders;
    const nrm = new THREE.Vector3(); let count = 0;
    {
      {
        const rnd = mulberry32(this.seed * 31 + cz * 977 + cx * 131 + 7), x0 = X0 + cx * CHUNK_M, z0 = Z0 + cz * CHUNK_M;
        const t = tOfZ(z0 + CHUNK_M / 2), bi = biomeIndex(Math.min(0.999, Math.max(0, t))), id = BIOMES[bi].id, table0 = TABLES[id];
        // the day's variant of this biome (Deep Woods, Cactus Hell, Snake Beach...) reweights the props: a multiplier of 0 removes a kind, above 1 adds more of it (from variants.js)
        const vr = tr.day?.variants?.[bi], fr = (t - BIOMES[bi].t0) / (BIOMES[bi].t1 - BIOMES[bi].t0), table = vr?.mul ? table0.map(([n, w]) => [n, w * propMul(vr, n, fr)]).filter((e) => e[1] > 0) : table0;
        const tot = table0.reduce((s, e) => s + e[1], 0), placed = [];
        const dens = DENSITY[id] * (vr?.dens && !(vr.half === 'a' && fr > 0.5) ? vr.dens : 1) * (0.6 + 0.8 * rnd()) * (CHUNK_M / 40) * (CHUNK_M / 40);
        const reg = (name, x, y, z, sc, rot = 0) => { // collider record for a prop, registered immediately
          if (T[name].colls) { const cs = Math.cos(rot), sn = Math.sin(rot); for (const k of T[name].colls) { const rc = { type: 'sph', x: x + (k.x * cs + k.z * sn) * sc, y: y + k.y * sc, z: z + (-k.x * sn + k.z * cs) * sc, r: k.r * sc, group: name + x }; if (!buriedAt(this.terrain, rc.x, rc.y, rc.z, rc.r + 2.5)) this.addCollider(rc); } return true; }
          const c = T[name].coll; if (!c) return null;
          const rec = c.type === 'cyl' ? { type: 'cyl', x, z, y0: y - 0.2, y1: y + c.h * sc, r: c.r * sc } : { type: 'sph', x, y: y + c.yo * sc, z, r: c.r * sc };
          if (T[name].hazard) { rec.hazard = T[name].hazard; this.hazards.push(rec); } this.addCollider(rec); return rec;
        };
        const clear = (x, z, r) => { let ok = !this.reserved.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + r); this.near(x, z, r + 4, (c) => { if (Math.hypot(c.x - x, c.z - z) < c.r + r + 0.25) ok = false; }); return ok; };
        // The placement passes run in the real game's order, each with its own seed stream (so changing the trees never moves a rock): 1 big landforms (stacks, spires, buttes), 2 rocks (medium and small),
        // 3 the plants and objects that give the biome its look, 4 small clutter. The things placed first claim their room first.
        const cat = (n) => (/^(stack_|spire_|butte)/.test(n) ? 0 : n.startsWith('rock') ? 1 : SMALL.has(n) ? 3 : 2);
        const catTot = [0, 0, 0, 0]; for (const [n, w] of table) catTot[cat(n)] += w;
        const passRnd = (ci) => mulberry32((this.seed ^ Math.imul((cx * 73856093) ^ (cz * 19349663), 2654435761) ^ Math.imul(ci + 1, 0x9e3779b1)) >>> 0);
        for (let ci = 0; ci < 4; ci++) {
          const ptable = table.filter((e) => cat(e[0]) === ci); if (!ptable.length) continue;
          const ptot = catTot[ci], rnd = passRnd(ci), attempts = dens * ptot / tot * (0.8 + 0.4 * rnd());
          const cl = [0, 1, 2, 3].map(() => [x0 + rnd() * CHUNK_M, z0 + rnd() * CHUNK_M, 9 + rnd() * 16]);
        for (let a = 0; a < attempts; a++) {
          let x = x0 + rnd() * CHUNK_M, z = z0 + rnd() * CHUNK_M;
          if (rnd() < 0.5) { const c = cl[(rnd() * 4) | 0], ang = rnd() * 6.283, d = Math.abs(rnd() + rnd() - 1) * c[2]; x = c[0] + Math.cos(ang) * d; z = c[1] + Math.sin(ang) * d; }
          if (Math.abs(x) > tr.limitX(z) - 6) continue;
          if (tr.pools?.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + 3)) continue;
          let nearCamp = false; for (const c of tr.camps) if (Math.hypot(x - c.x, z - c.z) < 14) nearCamp = true;
          for (const c of tr.camps) if (c.wallZ !== null && Math.abs(z - c.wallZ) < 14 && Math.abs(x - c.x) < 6) nearCamp = true;      // keep the way through each fog wall clear
          if (nearCamp) continue;
          const y = tr.heightAt(x, z); if (y < 0.7 && id === 'shore') continue;
          tr.normalAt(x, z, nrm);
          let r = rnd() * ptot, name = ptable[0][0]; for (const [n, w] of ptable) { if ((r -= w) <= 0) { name = n; break; } }
          if (!T[name]) { if (!MISSING.has(name)) { MISSING.add(name); console.warn('prop shape missing, skipped:', name); } continue; }       // never plant a shape that was not made
          const isRock = name.startsWith('rock') || name.startsWith('spire') || name.startsWith('stack');
          if (nrm.y < (isRock ? 0.5 : 0.82)) continue;
          if (Math.abs(x) > tr.limitX(z) - 16 && !isRock) continue;
          const sc = 0.8 + rnd() * 0.55, co = T[name].coll, rr = T[name].rad ? T[name].rad * sc : co ? co.r * sc : 0.4 * sc;
          if (!clear(x, z, rr) || tr.camps.some((c) => Math.hypot(x - c.x, z - c.z) < 13 + rr)) continue; // big stacks need more room round a camp          // never grow into another tree or rock
          const q = { name, x, y: y - (isRock ? 0.15 : 0.05), z, rot: rnd() * 6.283, sc, tint: 0.88 + rnd() * 0.22 };
          if (co && co.type === 'sph' && buriedAt(tr, x, q.y + co.yo * sc, z, co.r * sc)) continue;
          placed.push(q); reg(name, q.x, q.y, q.z, q.sc, q.rot); q.reg = true;
        }
        // rock outcrops studding the steep faces: they break up the cliff silhouette and give the hands something to hold
        }
        // How much of this chunk is steep decides how many rocks it gets: the real island's steep faces are smooth and covered in big rocks (about one per 100 m^2), and those rocks are what you climb.
        const orn = passRnd(9); let steep = 0; for (let k = 0; k < 24; k++) { const sx = x0 + orn() * CHUNK_M, sz = z0 + orn() * CHUNK_M; tr.normalAt(sx, sz, nrm); if (nrm.y < 0.6) steep++; }
        const rid = 'rock_' + id, outs = Math.round(steep / 24 * 170) + (id === 'shore' ? 2 : 6); let outN = 0;
        for (let a = 0; a < outs * 6 && outN < outs; a++) {
          const x = x0 + orn() * CHUNK_M, z = z0 + orn() * CHUNK_M; if (Math.abs(x) > tr.limitX(z) - 8) continue;
          tr.normalAt(x, z, nrm); if (nrm.y > 0.6) continue;
          const v = [1, 2, 3, 4][(orn() * 4) | 0], sc = (1.1 + orn() * 1.6) * (orn() < 0.22 ? 1.7 : 1), R = [1, 1.55, 2.1, 1.35, 1.75][v] * sc, y = tr.heightAt(x, z);
          const ox = x + nrm.x * R * 0.4, oz = z + nrm.z * R * 0.4; if (buriedAt(tr, ox, y + nrm.y * R * 0.4 - R * 0.3 + R * 0.4, oz, R * 0.8) || !clear(ox, oz, R * 0.8) || tr.camps.some((c) => Math.hypot(ox - c.x, oz - c.z) < 14 || (c.wallZ !== null && Math.abs(oz - c.wallZ) < 12 && Math.abs(ox - c.x) < 6))) continue;
          const q = { name: T[rid + v] ? rid + v : rid + (1 + (v & 1)), x: ox, y: y + nrm.y * R * 0.4 - R * 0.3, z: oz, rot: orn() * 6.283, sc, tint: 0.85 + orn() * 0.25, out: true }; placed.push(q); outN++; reg(q.name, q.x, q.y, q.z, q.sc); q.reg = true;
        }
        { const tl = (this.tally || (this.tally = {}))[id] || (this.tally[id] = {}); for (const q of placed) tl[q.name] = (tl[q.name] || 0) + 1; } // what each biome really got (for the biome check)
        if (!placed.length) { this._cur = null; return; }
        for (const small of [false, true]) {
          const list = placed.filter((q) => SMALL.has(q.name) === small); if (!list.length) continue;
          const makeGeo = (TT, cnt) => {
            let total = 0; for (const q of list) total += TT[q.name].tpl.n;
            const pos = new Float32Array(total * 3), cl = new Float32Array(total * 3), sw = new Float32Array(total), nr = new Float32Array(total * 3); let o = 0;
            for (const q of list) {
              const tp = TT[q.name].tpl, cr = Math.cos(q.rot), sr = Math.sin(q.rot), cs = cr * q.sc, sn = sr * q.sc, st = 0.9 + ((q.rot * 13.37) % 1) * 0.24, sy = q.sc * (SMALL.has(q.name) ? 1 : st), hs = (((q.tint * 91.7) % 1) - 0.5) * 0.14, wide = 0.92 + ((q.rot * 7.11) % 1) * 0.2;
              for (let i = 0; i < tp.n; i++) {
                const x = tp.pos[i * 3], y = tp.pos[i * 3 + 1], z = tp.pos[i * 3 + 2], nx = tp.nrm[i * 3], nz = tp.nrm[i * 3 + 2];
                pos[(o + i) * 3] = q.x + (x * cs + z * sn) * wide; pos[(o + i) * 3 + 1] = q.y + y * sy; pos[(o + i) * 3 + 2] = q.z + (-x * sn + z * cs) * (2 - wide);
                nr[(o + i) * 3] = nx * cr + nz * sr; nr[(o + i) * 3 + 1] = tp.nrm[i * 3 + 1]; nr[(o + i) * 3 + 2] = -nx * sr + nz * cr;
                cl[(o + i) * 3] = tp.col[i * 3] * q.tint * (1 + hs); cl[(o + i) * 3 + 1] = tp.col[i * 3 + 1] * q.tint; cl[(o + i) * 3 + 2] = tp.col[i * 3 + 2] * q.tint * (1 - hs); sw[o + i] = tp.sway[i];
              }
              o += tp.n; if (cnt) count++;
            }
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); g.setAttribute('color', new THREE.BufferAttribute(cl, 3)); g.setAttribute('sway', new THREE.BufferAttribute(sw, 1));
            g.computeBoundingSphere(); return g;
          };
          const mk = (g, far) => { const m = new THREE.Mesh(g, this.material); m.castShadow = !small && !far; m.receiveShadow = true; m.matrixAutoUpdate = false; m.userData.small = small; m.userData.far = far; m.userData.c = new THREE.Vector3(x0 + CHUNK_M / 2, 0, z0 + CHUNK_M / 2); scene.add(m); this.meshes.push(m); rec0.meshes.push(m); return m; };
          const near = mk(makeGeo(T, true), false);
          if (!small) { const f = mk(makeGeo(TF, false), true); f.visible = false; f.userData.near = near; }
        }
      }
    }
    this._cur = null; rec0.count = count; this.count += count;
  }

  update(time, wind) { this.uniforms.uTime.value = time; this.uniforms.uWind.value = wind; }
  // Hide props beyond the fog; clutter only close up; shadows only for what is near enough to matter.
  // Big props switch to the cheap version beyond lodD (with a little hysteresis); clutter is only drawn close up.
  updateLOD(cam, far) {
    for (const m of this.meshes) {
      const u = m.userData, c = u.c, d = Math.hypot(c.x - cam.x, c.z - cam.z) - CHUNK_M * 0.7;
      if (u.far) { m.visible = d < far && !u.near.userData.nearOn; continue; }
      if (u.small) { m.visible = d < Math.min(70 * this.lodS, far); continue; }
      u.nearOn = d < (u.nearOn ? this.lodD + 8 : this.lodD); m.visible = u.nearOn; m.castShadow = d < 75 * this.lodS;
    }
  }
  // counts for tests: visible chunk meshes near and far, and how many triangles they hold
  lodStats() { let nearN = 0, farN = 0, tris = 0; for (const m of this.meshes) if (m.visible) { if (m.userData.far) farN++; else nearN++; tris += m.geometry.attributes.position.count / 3; } return { near: nearN, far: farN, tris }; }
}

// Sphere vs the props' colliders. Pushes `p` out and reports the contact. Returns true if touched.
const _c = new THREE.Vector3();
export function collideProps(props, cx, cy, cz, r, out) {
  let hit = false, best = 1e9;
  props.near(cx, cz, r + 3, (c) => {
    let ax, ay, az, R;
    if (c.type === 'cyl') { ax = c.x; az = c.z; ay = clamp(cy, c.y0, c.y1); R = c.r; } else { ax = c.x; ay = c.y; az = c.z; R = c.r; }
    const dx = cx - ax, dy = cy - ay, dz = cz - az, d = Math.hypot(dx, dy, dz) || 1e-6, pen = r + R - d;
    if (pen > 0 && d - R < best) { best = d - R; hit = true; out.nx = dx / d; out.ny = dy / d; out.nz = dz / d; out.pen = pen; out.x = ax + out.nx * R; out.y = ay + out.ny * R; out.z = az + out.nz * R; out.hazard = c.hazard || null; }
  });
  return hit;
}
// Nearest prop surface within maxD of a point (for grabbing). Fills out like Terrain.closest.
export function nearestProp(props, px, py, pz, maxD, out) {
  let best = maxD + 1, found = false;
  props.near(px, pz, maxD + 3, (c) => {
    let ax, ay, az, R;
    if (c.type === 'cyl') { ax = c.x; az = c.z; ay = clamp(py, c.y0, c.y1); R = c.r; } else { ax = c.x; ay = c.y; az = c.z; R = c.r; }
    const dx = px - ax, dy = py - ay, dz = pz - az, d = Math.hypot(dx, dy, dz) || 1e-6, sd = d - R;
    if (sd < best) { best = sd; found = true; out.dist = sd; out.nx = dx / d; out.ny = dy / d; out.nz = dz / d; out.x = ax + out.nx * R; out.y = ay + out.ny * R; out.z = az + out.nz * R; }
  });
  return found && best <= maxD;
}
