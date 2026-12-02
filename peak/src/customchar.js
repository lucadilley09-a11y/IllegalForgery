// Custom character models. A player picks a model file (GLB, glTF, FBX or OBJ, or a ZIP holding one with its textures); it is read in the browser only.
// The model is scaled to scout height, turned to face forward, and automatically cut into head, torso, upper arms, forearms, hands, thighs, shins and feet.
// Each piece is then driven by the scout's own animation (the same joints the default scout uses), so the model walks, climbs, reaches and tumbles. No rig is needed.
import * as THREE from 'three';
import { unzipSync } from 'fflate';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { toonMat } from './toon.js';

const Y = new THREE.Vector3(0, 1, 0), HEIGHT = 1.86;
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', bmp: 'image/bmp', tga: 'image/x-tga' };
export const MAX_BYTES = 40 * 1024 * 1024, MAX_SHARE = 3.5 * 1024 * 1024;

// ---- reading a file (or a zip) into a three.js object -------------------------------------------------------------------------------
const base = (p) => p.split(/[\\/]/).pop().toLowerCase();
const ext = (p) => (p.split('.').pop() || '').toLowerCase();
export async function parseModel(name, bytes) {
  let files = {}; if (ext(name) === 'zip') { const z = unzipSync(bytes); for (const k of Object.keys(z)) if (!k.endsWith('/') && !k.startsWith('__MACOSX')) files[k] = z[k]; } else files[name] = bytes;
  const keys = Object.keys(files), pick = ['glb', 'gltf', 'fbx', 'obj'].map((e) => keys.find((k) => ext(k) === e)).find(Boolean);
  if (!pick) throw new Error('No model found. Use a GLB, glTF, FBX or OBJ file (or a ZIP that contains one).');
  const urls = {}; for (const k of keys) { const e = ext(k); urls[base(k)] = URL.createObjectURL(new Blob([files[k]], { type: MIME[e] || 'application/octet-stream' })); }
  const mgr = new THREE.LoadingManager(); mgr.setURLModifier((u) => urls[base(decodeURIComponent(u.split('?')[0]))] || u);
  const data = files[pick], e = ext(pick); let obj;
  try {
    if (e === 'glb' || e === 'gltf') { const buf = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength); obj = await new Promise((res, rej) => new GLTFLoader(mgr).parse(e === 'gltf' ? new TextDecoder().decode(data) : buf, '', (g) => res(g.scene), rej)); }
    else if (e === 'fbx') obj = new FBXLoader(mgr).parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
    else { const mtlKey = keys.find((k) => ext(k) === 'mtl'); const ol = new OBJLoader(mgr); if (mtlKey) ol.setMaterials(new MTLLoader(mgr).parse(new TextDecoder().decode(files[mtlKey]), '')); obj = ol.parse(new TextDecoder().decode(data)); }
    // let the textures finish loading before the model is used
    await new Promise((res) => { let n = 0, done = false; const fin = () => { if (!done) { done = true; res(); } }; mgr.onLoad = fin; setTimeout(fin, 1500); obj.traverse((o) => { if (o.material) n++; }); if (!n) fin(); });
    const tl = new THREE.TextureLoader(), tex = {};
    await Promise.all(keys.filter((k) => MIME[ext(k)] && ext(k) !== 'tga').map(async (k) => { try { const t = await tl.loadAsync(urls[base(k)]); t.colorSpace = THREE.SRGBColorSpace; tex[base(k).replace(/\.[a-z]+$/, '')] = t; } catch { /* unreadable image */ } }));
    obj.userData.textures = tex;
  } finally { setTimeout(() => Object.values(urls).forEach((u) => URL.revokeObjectURL(u)), 4000); }
  return obj;
}

// ---- turning it into scout-sized pieces ----------------------------------------------------------------------------------------------
const key = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
// a texture for a material that has none: the image whose name matches the mesh or material name (BODY.png for a mesh called BODY.001)
function findTexture(tex, ...names) { const ks = names.map(key).filter(Boolean); for (const [n, t] of Object.entries(tex)) { const k = key(n.replace(/(male|female)$/, '')); if (k && ks.some((x) => x === k || x.includes(k) || k.includes(x))) return t; } return null; }
function toonOf(m, mesh, tex) {
  const found = !m.map && tex ? findTexture(tex, mesh && mesh.name, m.name) : null; const mp = m.map || found;
  const o = { color: found ? new THREE.Color(0xffffff) : m.color ? m.color.clone() : new THREE.Color(0xffffff), map: mp || null, side: THREE.DoubleSide, transparent: !!m.transparent, opacity: m.opacity ?? 1, alphaTest: m.alphaTest || 0 };
  if (o.map) o.map.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshLambertMaterial(o);        // the model's own colours and textures, lit normally (not restyled)
}
// The hand is left exactly as it is in the file: not one triangle is cut, moved or added. Fingers and thumb bend by moving the file's own vertices smoothly about
// their joints (a knuckle and a middle joint each). The finger shells are found from the shape itself: the height where the hand falls apart into three or more
// separate shells is where the fingers start; the thumb is the part that sticks out furthest to one side. Returns per-vertex weights, or null if the shape is not recognised.
function analyzeHand(g) {
  const pos = g.attributes.position, n = pos.count / 3, key = new Map(), q = 1 / 2e-4;
  let top = -1e9, ylo = 1e9, exMin = 1e9, exMax = -1e9; for (let i = 0; i < pos.count; i++) { top = Math.max(top, pos.getY(i)); ylo = Math.min(ylo, pos.getY(i)); exMin = Math.min(exMin, pos.getX(i)); exMax = Math.max(exMax, pos.getX(i)); } const len = top - ylo; if (!(len > 0)) return null;
  const vid = (i) => { const k = Math.round(pos.getX(i) * q) + ',' + Math.round(pos.getY(i) * q) + ',' + Math.round(pos.getZ(i) * q); let r = key.get(k); if (r === undefined) key.set(k, (r = key.size)); return r; };
  const vOf = new Int32Array(pos.count); for (let i = 0; i < pos.count; i++) vOf[i] = vid(i);
  const cy = [], cx = [], cz = []; for (let t = 0; t < n; t++) { cx.push((pos.getX(t * 3) + pos.getX(t * 3 + 1) + pos.getX(t * 3 + 2)) / 3); cy.push((pos.getY(t * 3) + pos.getY(t * 3 + 1) + pos.getY(t * 3 + 2)) / 3); cz.push((pos.getZ(t * 3) + pos.getZ(t * 3 + 1) + pos.getZ(t * 3 + 2)) / 3); }
  const shellsAbove = (thr) => { const par = new Map(), f = (a) => { while ((par.get(a) ?? a) !== a) { par.set(a, par.get(par.get(a))); a = par.get(a); } return a; }, use = [];
    for (let t = 0; t < n; t++) if (cy[t] > thr) { use.push(t); const a = vOf[t * 3], b = vOf[t * 3 + 1], c = vOf[t * 3 + 2]; for (const v of [a, b, c]) if (!par.has(v)) par.set(v, v); par.set(f(b), f(a)); par.set(f(c), f(a)); }
    const m = new Map(); for (const t of use) { const r = f(vOf[t * 3]); (m.get(r) || m.set(r, []).get(r)).push(t); } return [...m.values()].filter((a) => a.length >= 8); };
  let thr = 0, list = null; for (let f = 0.3; f <= 0.8; f += 0.025) { const c = shellsAbove(ylo + f * len); if (c.length >= 3 && c.length <= 6) { list = c; thr = ylo + f * len; break; } }
  if (!list) return null;
  let fx = 0, fn = 0; for (const c of list) for (const t of c) { fx += cx[t]; fn++; } const cx0 = fx / (fn || 1), sgn = Math.abs(exMin - cx0) > Math.abs(exMax - cx0) ? -1 : 1, ext = sgn < 0 ? exMin : exMax, xt = cx0 + sgn * 0.5 * Math.abs(ext - cx0);
  // which finger (or the thumb) each position belongs to: every vertex that any triangle of a finger shell touches
  const owner = new Int16Array(key.size).fill(-1), inShell = new Uint8Array(n);
  list.forEach((ts, i) => ts.forEach((t) => { inShell[t] = 1; for (let k = 0; k < 3; k++) if (owner[vOf[t * 3 + k]] < 0) owner[vOf[t * 3 + k]] = i; }));
  const TH = list.length; let nT = 0; for (let t = 0; t < n; t++) if (!inShell[t] && cy[t] <= thr && (cx[t] - xt) * sgn > 0) { nT++; for (let k = 0; k < 3; k++) if (owner[vOf[t * 3 + k]] < 0) owner[vOf[t * 3 + k]] = TH; }
  const hasThumb = nT >= 8, count = TH + (hasThumb ? 1 : 0);
  const along = (i, f) => (f === TH ? sgn * pos.getX(i) : pos.getY(i));
  const fingers = [], mean = (idx, f, lo, hi) => { let x = 0, y = 0, z = 0, k = 0; for (const i of idx) { const c = along(i, f); if (c >= lo && c <= hi) { x += pos.getX(i); y += pos.getY(i); z += pos.getZ(i); k++; } } return k ? [x / k, y / k, z / k] : null; };
  const mine = Array.from({ length: count }, () => []); for (let i = 0; i < pos.count; i++) { const o = owner[vOf[i]]; if (o >= 0) mine[o].push(i); }
  let zsum = 0, zn = 0;
  for (let f = 0; f < count; f++) {
    const idx = mine[f], thumb = f === TH; let lo = 1e9, hi = -1e9; for (const i of idx) { const c = along(i, f); lo = Math.min(lo, c); hi = Math.max(hi, c); }
    const b1 = thumb ? sgn * xt : thr, b2 = (b1 + hi) / 2, span = hi - b1, blend = Math.max(0.06 * len, 0.18 * span);
    const c1 = mean(idx, f, b1 - blend, b1 + blend) || mean(idx, f, lo, lo + 0.3 * (hi - lo)), c2 = mean(idx, f, b2 - blend, b2 + blend) || c1;
    const p1 = thumb ? [sgn * b1, c1[1], c1[2]] : [c1[0], b1, c1[2]], p2 = thumb ? [sgn * b2, c2[1], c2[2]] : [c2[0], b2, c2[2]];
    let zc = 0; for (const i of idx) zc += pos.getZ(i); zc /= idx.length || 1; fingers.push({ p1, p2, thumb, b1, b2, blend, z: zc }); if (!thumb) { zsum += zc; zn++; }
  }
  const mz = zsum / (zn || 1); for (const f of fingers) f.z -= mz;
  const w1 = new Float32Array(pos.count), w2 = new Float32Array(pos.count), fid = new Int16Array(pos.count).fill(-1), sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < pos.count; i++) { const f = owner[vOf[i]]; if (f < 0) continue; const F = fingers[f], c = along(i, f); fid[i] = f; w1[i] = sm(F.b1 - F.blend, F.b1 + F.blend, c); w2[i] = sm(F.b2 - F.blend, F.b2 + F.blend, c); }
  return { fingers, fid, w1, w2, palmSign: sgn, tz: Math.sign((fingers[TH] || { z: 0 }).z) || -1, hasThumb };
}
// quarter: how many 90 degree turns to add to the default (models normally face +Z, the game faces -Z)
export function buildSpec(obj, quarter = 0) {
  const textures = obj.userData.textures || {};
  obj.updateMatrixWorld(true);
  const meshes = []; obj.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.attributes.position) meshes.push(o); });
  if (!meshes.length) throw new Error('That file has no meshes in it.');
  const turn = new THREE.Matrix4().makeRotationY(Math.PI + quarter * Math.PI / 2), tris = [];       // each: { mesh, mat index, 3 vertex indices } after baking to world space
  const baked = meshes.map((m) => { const g = m.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(turn, m.matrixWorld)); if (!g.attributes.normal) g.computeVertexNormals(); return { m, g }; });
  const box = new THREE.Box3(); for (const b of baked) { b.g.computeBoundingBox(); box.union(b.g.boundingBox); }
  const size = box.getSize(new THREE.Vector3()), s = HEIGHT / Math.max(size.y, 1e-6), cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  const fit = new THREE.Matrix4().makeScale(s, s, s).multiply(new THREE.Matrix4().makeTranslation(-cx, -box.min.y, -cz)); for (const b of baked) b.g.applyMatrix4(fit);
  const H = HEIGHT, V = new THREE.Vector3();
  // vertex statistics in the fitted space
  const all = []; for (const b of baked) { const p = b.g.attributes.position; for (let i = 0; i < p.count; i++) all.push(p.getX(i), p.getY(i), p.getZ(i)); }
  const slab = (y0, y1, f) => { let mn = 1e9, mx = -1e9, n = 0; for (let i = 0; i < all.length; i += 3) { const y = all[i + 1]; if (y >= y0 && y < y1 && f(all[i])) { n++; mn = Math.min(mn, all[i]); mx = Math.max(mx, all[i]); } } return { n, mn, mx }; };
  // crotch: the lowest height (going up) at which there is geometry in the middle between the legs
  let crotch = 0.46 * H; for (let y = 0.1 * H; y < 0.6 * H; y += 0.01 * H) if (slab(y, y + 0.01 * H, (x) => Math.abs(x) < 0.012 * H).n > 0) { crotch = y; break; }
  // neck: the narrowest place under the widest part of the head (the head or its hat is the widest thing in the top part)
  const W = []; for (let y = 0.5 * H; y < H; y += 0.01 * H) { const q = slab(y, y + 0.01 * H, (x) => Math.abs(x) < 0.2 * H); W.push([y, q.n ? q.mx - q.mn : 0]); }
  let ni = -1; for (let i = 0; i < W.length; i++) if (W[i][0] >= 0.55 * H && W[i][0] <= 0.85 * H && W[i][1] > 0 && (ni < 0 || W[i][1] < W[ni][1])) ni = i; let neckY = ni < 0 ? 0.62 * H : W[ni][0];
  const headNamed = (m) => /(^|[^a-z])(head|hat|helmet|hair|face|cap|skull)/i.test(m.name || '') || /(head|hat|helmet|hair|skull)/i.test((Array.isArray(m.material) ? m.material[0] : m.material)?.name || '');
  const namedHeads = baked.filter((b) => headNamed(b.m)); if (namedHeads.length) { let lo = 1e9; for (const b of namedHeads) { b.g.computeBoundingBox(); lo = Math.min(lo, b.g.boundingBox.min.y); } if (lo > 0.45 * H && lo < 0.9 * H) neckY = lo + 0.01 * H; }
  // arms: wider than the body at chest height
  const waist = slab(0.32 * H, 0.4 * H, () => true), torsoHalf = Math.max(Math.abs(waist.mn), Math.abs(waist.mx)) * 0.9 || 0.12 * H, shoulderX = Math.max(torsoHalf * 1.05, 0.13 * H);
  const armTop = neckY + 0.03 * H, armBot = crotch + 0.12 * H;
  const hipPlane = crotch + 0.02 * H;       // where the legs join the body (the hip joint)
  const part = (c, isHead) => {      // classify a triangle centroid (a mesh named like a head part is all head)
    if (isHead || c.y > neckY) return 'head';
    if (Math.abs(c.x) > shoulderX && c.y > armBot && c.y < armTop) return c.x > 0 ? 'armR' : 'armL';
    if (c.y < hipPlane) return c.x > 0 ? 'legR' : 'legL';
    return 'torso';
  };
  // arm geometry: from the shoulder out to the farthest point
  const arm = {}; for (const side of ['armL', 'armR']) {
    let far = null, sy = 0, sn = 0, fd = -1; const sx = side === 'armR' ? 1 : -1;
    for (let i = 0; i < all.length; i += 3) { const x = all[i] * sx, y = all[i + 1]; if (x > shoulderX && y > armBot && y < armTop) { if (x < shoulderX + 0.04 * H) { sy += y; sn++; } if (x > fd) { fd = x; far = V.set(all[i], y, all[i + 2]).clone(); } } }
    if (!far || !sn) continue; const sh = new THREE.Vector3(sx * shoulderX, sy / sn, far.z); const dir = far.clone().sub(sh); dir.z *= 0.2; arm[side] = { sh, dir: dir.normalize(), L: far.clone().sub(sh).length(), f1: 0.42, f2: 0.78 };
    // put each cut exactly on a ring of the model's own vertices, so the edge between two pieces is straight and clean (no sawtooth)
    const A = arm[side], us = []; for (let i = 0; i < all.length; i += 3) { const x = all[i] * sx, y = all[i + 1]; if (x > shoulderX * 0.9 && y > armBot && y < armTop) us.push(V.set(all[i], y, all[i + 2]).sub(A.sh).dot(A.dir) / A.L); }
    const snap = (t) => { let best = t, bd = 0.09; for (const u of us) if (Math.abs(u - t) < bd) { bd = Math.abs(u - t); best = u; } return best; }; A.f1 = snap(0.42); A.f2 = snap(0.78);
  }
  const leg = {}; for (const side of ['legL', 'legR']) { const sx = side === 'legR' ? 1 : -1; const q = slab(0.04 * H, crotch, (x) => x * sx > 0); if (!q.n) continue; let sum = 0, n = 0; for (let i = 0; i < all.length; i += 3) if (all[i] * sx > 0 && all[i + 1] < crotch + 0.04 * H && all[i + 1] > crotch - 0.04 * H) { sum += all[i]; n++; } leg[side] = { hip: new THREE.Vector3(n ? sum / n : sx * 0.05 * H, crotch + 0.02 * H, 0) }; }
  // ================================================================================================================================================
  // RIGGING. The model is not cut, moved or changed in any way: every triangle and vertex of the file stays exactly as it is. A skeleton is placed inside it
  // (a bone for the torso, head, each upper arm, forearm, hand, every finger joint and thumb joint, thigh, shin and foot) and every vertex gets smooth weights
  // saying how much each nearby bone moves it. Where two bones meet the weights blend, so elbows, knees, shoulders and fingers bend smoothly.
  // ================================================================================================================================================
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const isSkin = (m, mt) => /body|skin|arm|hand|leg/i.test((m.name || '') + ' ' + ((mt && mt.name) || ''));
  const pivots = {}; pivots.head = new THREE.Vector3(0, neckY, 0); pivots.torso = new THREE.Vector3(0, (arm.armL?.sh.y ?? arm.armR?.sh.y ?? 0.8 * H), 0);
  const restLen = {};
  // a joint sits at the middle of the limb's cross-section at that place (not on a straight line through the limb)
  const armU = (A, x, y, z) => ((x - A.sh.x) * A.dir.x + (y - A.sh.y) * A.dir.y + (z - A.sh.z) * A.dir.z) / A.L;
  const centreAt = (A, sx, u0) => { let cx = 0, cy = 0, cz = 0, k = 0; for (let i = 0; i < all.length; i += 3) { const x = all[i], y = all[i + 1], z = all[i + 2]; if (x * sx < shoulderX * 0.9 || y < armBot - 0.1 * H || y > armTop + 0.1 * H) continue; if (Math.abs(armU(A, x, y, z) - u0) < 0.012) { cx += x; cy += y; cz += z; k++; } } return k >= 4 ? new THREE.Vector3(cx / k, cy / k, cz / k) : A.sh.clone().addScaledVector(A.dir, u0 * A.L); };
  const F1 = 0.42, F2 = 0.78;
  for (const side of ['armL', 'armR']) { const A = arm[side]; if (!A) continue; const sx = side === 'armR' ? 1 : -1;
    A.f1 = F1; A.f2 = F2; pivots[side + ':up'] = A.sh; pivots[side + ':lo'] = centreAt(A, sx, F1); pivots[side + ':hand'] = centreAt(A, sx, F2);
    restLen[side + ':up'] = pivots[side + ':lo'].distanceTo(A.sh); restLen[side + ':lo'] = pivots[side + ':hand'].distanceTo(pivots[side + ':lo']); restLen[side + ':hand'] = (1 - F2) * A.L; }
  const ankleY = 0.075 * H, kneeY = (crotch + ankleY) / 2;
  const legCentre = (sx, y0, fallbackX) => { let cx = 0, cz = 0, k = 0; for (let i = 0; i < all.length; i += 3) if (all[i] * sx > 0 && Math.abs(all[i + 1] - y0) < 0.012 * H) { cx += all[i]; cz += all[i + 2]; k++; } return k >= 4 ? [cx / k, cz / k] : [fallbackX, 0]; };
  for (const side of ['legL', 'legR']) { const Lg = leg[side]; if (!Lg) continue; const sx = side === 'legR' ? 1 : -1, kc = legCentre(sx, kneeY, Lg.hip.x), ac = legCentre(sx, ankleY, Lg.hip.x);
    pivots[side + ':thigh'] = Lg.hip; pivots[side + ':shin'] = new THREE.Vector3(kc[0], kneeY, kc[1]); pivots[side + ':foot'] = new THREE.Vector3(ac[0], ankleY, ac[1]);
    restLen[side + ':thigh'] = Lg.hip.y - kneeY; restLen[side + ':shin'] = kneeY - ankleY; restLen[side + ':foot'] = ankleY; }
  // ---- the skeleton
  const bones = [], B = {}, addBone = (name, p) => { B[name] = bones.length; bones.push({ name, rest: [p.x, p.y, p.z] }); };
  addBone('torso', pivots.torso); addBone('head', pivots.head);
  const ltInfo = {}; for (const side of ['armL', 'armR']) if (arm[side]) { for (const k of ['up', 'lo']) addBone(side + ':' + k, pivots[side + ':' + k]); const mid = pivots[side + ':lo'].clone().lerp(pivots[side + ':hand'], 0.5); addBone(side + ':lt', mid); addBone(side + ':hand', pivots[side + ':hand']); ltInfo[side] = { lo: pivots[side + ':lo'].toArray(), mid: mid.toArray() }; }
  for (const side of ['legL', 'legR']) if (leg[side]) for (const k of ['thigh', 'shin', 'foot']) addBone(side + ':' + k, pivots[side + ':' + k]);
  // working copies of the model's own geometry (never edited): one list of triangles' vertices per mesh
  const meshesIn = baked.map(({ m, g }) => { const ni = g.index ? g.toNonIndexed() : g; return { m, g: ni, head: headNamed(m), n: ni.attributes.position.count, skin: !headNamed(m) && isSkin(m, Array.isArray(m.material) ? m.material[0] : m.material) }; });
  // ---- hands: find the fingers and thumb of each hand from the shape itself, in a frame where the fingers point along +Y
  const bake = {}, handInfo = {}, tmpV = new THREE.Vector3();
  for (const side of ['armL', 'armR']) { const A = arm[side]; if (!A) continue; bake[side] = new THREE.Quaternion().setFromUnitVectors(A.dir, Y); }
  for (const side of ['armL', 'armR']) {
    const A = arm[side]; if (!A) continue; const qb = bake[side], wr = pivots[side + ':hand'], P = [], map = [];
    meshesIn.forEach((mi, k) => { if (mi.head || !isSkin(mi.m, Array.isArray(mi.m.material) ? mi.m.material[0] : mi.m.material) || mi.g.attributes.color) return; const pos = mi.g.attributes.position;
      for (let t = 0; t < mi.n; t += 3) { let u = 0, ok = true; for (let j = 0; j < 3; j++) { u += armU(A, pos.getX(t + j), pos.getY(t + j), pos.getZ(t + j)) / 3; } const x = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3; if (u < F2 || x * (side === 'armR' ? 1 : -1) < shoulderX * 0.9) ok = false;
        if (ok) for (let j = 0; j < 3; j++) { tmpV.set(pos.getX(t + j) - wr.x, pos.getY(t + j) - wr.y, pos.getZ(t + j) - wr.z).applyQuaternion(qb); P.push(tmpV.x, tmpV.y, tmpV.z); map.push(k, t + j); } } });
    if (P.length < 90) continue; const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); const an = analyzeHand(tg); if (!an) continue;
    // bones for every finger: a knuckle joint and a middle joint (pivots turned back into the model's own space)
    const inv = qb.clone().invert(), fin = []; an.fingers.forEach((F, i) => {
      const to = (p) => tmpV.set(p[0], p[1], p[2]).applyQuaternion(inv).add(wr).clone(); addBone(side + ':fa' + i, to(F.p1)); addBone(side + ':fb' + i, to(F.p2));
      fin.push({ p1: F.p1, p2: F.p2, thumb: F.thumb, z: F.z, a: B[side + ':fa' + i], b: B[side + ':fb' + i] }); });
    // finger weights are looked up by position, so every copy of a shared vertex gets the same weights (nothing can pull apart)
    const wmap = new Map(); for (let q = 0; q < map.length; q += 2) { const pp = meshesIn[map[q]].g.attributes.position, vi = map[q + 1]; wmap.set(Math.round(pp.getX(vi) * 4000) + ',' + Math.round(pp.getY(vi) * 4000) + ',' + Math.round(pp.getZ(vi) * 4000), q / 2); }
    handInfo[side] = { an, fin, wmap, palmSign: an.palmSign, tz: an.tz, wrist: [wr.x, wr.y, wr.z] };
  }
  // ---- weights for every vertex of every mesh
  const WI = [], WW = [];
  const out = [], push = (bi, w) => { if (bi !== undefined && w > 1e-4) out.push([bi, w]); };
  const vertWeights = (mi, k, vi, p, extra) => {
    out.length = 0;
    if (mi.head) { push(B.head, 1); return; }
    const wHd = sm(neckY - 0.01 * H, neckY + 0.02 * H, p.y) * (1 - sm(0.07 * H, 0.17 * H, Math.abs(p.x))) * (mi.skin ? 1 : 0); let rest = 1 - wHd;       // (the neck skin is inside the big head, so only the part above the neck line follows the head) let rest = 1 - wHd;       // the neck: only close to the middle (the top of the shoulders at the same height is not neck)
    push(B.head, wHd);
    let wArm = 0, wLeg = 0;
    // an arm?
    const side = p.x > 0 ? 'armR' : 'armL', A = arm[side];
    if (A) {
      const u = armU(A, p.x, p.y, p.z), yIn = sm(armBot - 0.1 * H, armBot + 0.04 * H, p.y) * (1 - sm(armTop - 0.06 * H, armTop + 0.08 * H, p.y));
      // only vertices close to the arm's own axis belong to the arm (the sides of the shorts at the hip, for example, sit at the same height but far from it)
      const dx = p.x - A.sh.x, dy = p.y - A.sh.y, dz = p.z - A.sh.z, al = dx * A.dir.x + dy * A.dir.y + dz * A.dir.z, px = dx - al * A.dir.x, py = dy - al * A.dir.y, pz = dz - al * A.dir.z, near = 1 - sm(0.1 * H, 0.15 * H, Math.hypot(px, py, pz));
      wArm = yIn * near * sm(-0.14 * H, 0.04 * H, al);        // the shoulder blend spans about 25 cm (so nothing is stretched thin when the arm swings down)
      if (wArm > 0) {
        const wFore = sm(F1 - 0.12, F1 + 0.12, u), s = Math.min(1, Math.max(0, (u - F1) / (F2 - F1))), r = rest * wArm;
        // past the elbow the weight is shared along the forearm between the forearm bone, a twist bone half way along it and the hand, so the hand's turn is spread over the whole forearm
        push(B[side + ':up'], r * (1 - wFore)); push(B[side + ':lo'], r * wFore * (1 - s) * (1 - s)); push(B[side + ':lt'], r * wFore * 2 * s * (1 - s));
        const hw = r * wFore * s * s, H0 = handInfo[side];
        if (hw > 0) { const hi = H0 && extra && H0.wmap.get(Math.round(p.x * 4000) + ',' + Math.round(p.y * 4000) + ',' + Math.round(p.z * 4000)); if (H0 && hi !== undefined && H0.an.fid[hi] >= 0) { const f = H0.fin[H0.an.fid[hi]], w1 = H0.an.w1[hi], w2 = H0.an.w2[hi]; push(B[side + ':hand'], hw * (1 - w1)); push(f.a, hw * (w1 - w2)); push(f.b, hw * w2); } else push(B[side + ':hand'], hw); }
      }
    }
    // a leg?
    if (wArm < 1) {
      wLeg = 1 - sm(crotch - 0.02 * H, crotch + 0.1 * H, p.y);
      if (wLeg > 0 && p.y < crotch + 0.12 * H) {
        const wr = sm(-0.04 * H, 0.04 * H, p.x), wShin = sm(kneeY - 0.05 * H, kneeY + 0.05 * H, p.y) , wFoot = sm(ankleY - 0.03 * H, ankleY + 0.03 * H, p.y), r = rest * (1 - wArm) * wLeg;
        // y grows upward: above the knee is the thigh, below it the shin, below the ankle the foot
        const tg = sm(kneeY - 0.05 * H, kneeY + 0.05 * H, p.y), ft = 1 - sm(ankleY - 0.03 * H, ankleY + 0.03 * H, p.y);
        for (const [sd, sw] of [['legL', 1 - wr], ['legR', wr]]) if (leg[sd] && sw > 0) { push(B[sd + ':thigh'], r * sw * tg); push(B[sd + ':shin'], r * sw * (1 - tg) * (1 - ft)); push(B[sd + ':foot'], r * sw * (1 - tg) * ft); }
        void wShin; void wFoot;
      } else wLeg = 0;
    }
    push(B.torso, rest * Math.max(0, 1 - wArm - wLeg * (1 - wArm)));
  };
  const outMeshes = [];
  const pv = new THREE.Vector3();
  meshesIn.forEach((mi, k) => {
    const g = mi.g, pos = g.attributes.position, n = mi.n, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), share = new Float32Array(n);
    for (let vi = 0; vi < n; vi++) {
      pv.fromBufferAttribute(pos, vi); vertWeights(mi, k, vi, pv, true);
      out.sort((a, b) => b[1] - a[1]); let tot = 0; const m4 = Math.min(4, out.length); for (let j = 0; j < m4; j++) tot += out[j][1];
      if (m4 === 0) { si[vi * 4] = B.torso; sw[vi * 4] = 1; continue; }
      for (let j = 0; j < m4; j++) { si[vi * 4 + j] = out[j][0]; sw[vi * 4 + j] = out[j][1] / tot; }
      let ash = 0; for (let j = 0; j < m4; j++) { const nm = bones[out[j][0]].name; if (/^arm[LR]:/.test(nm)) ash += sw[vi * 4 + j]; } share[vi] = ash;
    }
    const geo = new THREE.BufferGeometry(); for (const nm of ['position', 'normal', 'uv', 'color']) if (g.attributes[nm]) geo.setAttribute(nm, g.attributes[nm]);
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    for (const gr of g.groups) geo.addGroup(gr.start, gr.count, gr.materialIndex);
    const mats = Array.isArray(mi.m.material) ? mi.m.material.map((x) => toonOf(x, mi.m, textures)) : toonOf(mi.m.material, mi.m, textures);
    const skin = !mi.head && isSkin(mi.m, Array.isArray(mi.m.material) ? mi.m.material[0] : mi.m.material);
    outMeshes.push({ geometry: geo, material: mats, skin, head: mi.head, share, name: mi.m.name || '' });
  });
  // first person: only the arms (skin only, no sleeves). The triangles that are mostly arm; the cut at the top is closed with a skin-coloured, rounded cap.
  const anySkin = outMeshes.some((m) => m.skin); const fpCap = {};
  for (const m of outMeshes) { if (anySkin && !m.skin) continue; if (m.head) continue; const pos = m.geometry.attributes.position, idx = []; const n = pos.count;
    for (let t = 0; t < n; t += 3) if ((m.share[t] + m.share[t + 1] + m.share[t + 2]) / 3 >= 0.5) idx.push(t, t + 1, t + 2);
    if (idx.length < 30) continue; const fp = new THREE.BufferGeometry(); for (const nm of Object.keys(m.geometry.attributes)) if (nm !== 'skinIndex' && nm !== 'skinWeight') fp.setAttribute(nm, m.geometry.attributes[nm]);
    // in first person only the arm bones exist, so every vertex follows the arm bones alone (its other weights are dropped and the rest scaled up to 1)
    { const s0 = m.geometry.attributes.skinIndex.array, w0 = m.geometry.attributes.skinWeight.array, s2 = new Uint16Array(n * 4), w2 = new Float32Array(n * 4);
      for (let v = 0; v < n; v++) { let tot = 0, c = 0; for (let j = 0; j < 4; j++) { const w = w0[v * 4 + j]; if (w > 0 && /^arm[LR]:/.test(bones[s0[v * 4 + j]].name)) { s2[v * 4 + c] = s0[v * 4 + j]; w2[v * 4 + c] = w; tot += w; c++; } }
        if (tot <= 0) { s2[v * 4] = B[(pos.getX(v) > 0 ? 'armR' : 'armL') + ':up']; w2[v * 4] = 1; } else for (let j = 0; j < c; j++) w2[v * 4 + j] /= tot; }
      fp.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(s2, 4)); fp.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w2, 4)); }
    fp.setIndex(idx); fp.userData.fp = true; m.fp = fp;
    // the open ring at the shoulder end of each arm: the vertices whose arm share is about a half
    for (const side of ['armL', 'armR']) { const A = arm[side]; if (!A || fpCap[side]) continue; const ring = []; for (let v = 0; v < n; v++) if (m.share[v] > 0.35 && m.share[v] < 0.65 && (pos.getX(v) > 0) === (side === 'armR') && Math.abs(pos.getX(v)) > shoulderX * 0.7) ring.push(v);
      if (ring.length >= 6) { let cx = 0, cy = 0, cz = 0; for (const v of ring) { cx += pos.getX(v); cy += pos.getY(v); cz += pos.getZ(v); } cx /= ring.length; cy /= ring.length; cz /= ring.length; let r = 0; for (const v of ring) r += Math.hypot(pos.getY(v) - cy, pos.getZ(v) - cz); r /= ring.length; const uv = m.geometry.attributes.uv; fpCap[side] = { c: [cx, cy, cz], r, uv: uv ? [uv.getX(ring[0]), uv.getY(ring[0])] : null, mat: m.material }; } }
  }
  // the model's skin colour (the most common colour of the skin texture): first person shows reference-style arms in this colour
  const skinHex = (() => { try { const sm0 = outMeshes.find((m) => m.skin), mt = sm0 && (Array.isArray(sm0.material) ? sm0.material[0] : sm0.material), img = mt && mt.map && mt.map.image; if (!img) return mt && mt.color ? mt.color.getHex() : 0x2fa6a0;
    const c = document.createElement('canvas'); c.width = c.height = 32; const g2 = c.getContext('2d'); g2.drawImage(img, 0, 0, 32, 32); const d = g2.getImageData(0, 0, 32, 32).data, bins = new Map();
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 200) continue; const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4), e = bins.get(k) || [0, 0, 0, 0]; e[0]++; e[1] += d[i]; e[2] += d[i + 1]; e[3] += d[i + 2]; bins.set(k, e); }
    let best = null; for (const e of bins.values()) if (!best || e[0] > best[0]) best = e; return best ? (Math.round(best[1] / best[0]) << 16) | (Math.round(best[2] / best[0]) << 8) | Math.round(best[3] / best[0]) : 0x2fa6a0; } catch { return 0x2fa6a0; } })();
  const ok = !!(arm.armL && arm.armR && leg.legL && leg.legR && outMeshes.length && outMeshes.some((m) => m.skin || true) && bones.length >= 14);
  if (!ok) { const whole = []; for (const { m, g } of baked) { const mesh = new THREE.Mesh(g, Array.isArray(m.material) ? m.material.map((x) => toonOf(x, m, textures)) : toonOf(m.material, m, textures)); mesh.frustumCulled = false; whole.push(mesh); } return { ok: false, pieces: { whole }, restLen: {}, H }; }
  const rig = { shoulderY: pivots.torso.y, neckY, hipY: crotch + 0.02 * H, shoulderX, hipX: Math.abs(((leg.legL?.hip.x ?? -0.05) - (leg.legR?.hip.x ?? 0.05)) / 2), a1: restLen['armL:up'] || 0.29, a2: restLen['armL:lo'] || 0.29, l1: restLen['legL:thigh'] || 0.25, l2: restLen['legL:shin'] || 0.25 };
  // recognise the PEAK scout character by its mesh names, so the animation can be tuned for exactly this model
  const nm = baked.map((b) => String(b.m.name || '').toLowerCase().replace(/[^a-z]/g, '')), has = (r) => nm.some((n) => r.test(n));
  const profile = has(/head/) && has(/body/) && has(/cloth|shirt|jacket/) && has(/hat|cap/) ? 'peak-character' : 'generic';
  const pivArr = {}; for (const k of Object.keys(pivots)) pivArr[k] = [pivots[k].x, pivots[k].y, pivots[k].z];
  const axisArr = {}; for (const side of ['armL', 'armR']) if (arm[side]) axisArr[side] = [arm[side].dir.x, arm[side].dir.y, arm[side].dir.z];
  const bakeArr = {}; for (const k of Object.keys(bake)) bakeArr[k] = [bake[k].x, bake[k].y, bake[k].z, bake[k].w];
  const hands = {}; for (const side of Object.keys(handInfo)) hands[side] = { fin: handInfo[side].fin, palmSign: handInfo[side].palmSign, tz: handInfo[side].tz };
  const fingerCount = Object.values(hands).reduce((a, h) => a + h.fin.length, 0);
  return { ok: true, profile, skinHex, pieces: {}, meshes: outMeshes, bones, pivots: pivArr, bake: bakeArr, axis: axisArr, lt: ltInfo, hands, caps: fpCap, restLen, H, rig, info: { profile, crotch: +crotch.toFixed(2), neck: +neckY.toFixed(2), shoulderX: +shoulderX.toFixed(2), bones: bones.length, fingers: fingerCount, counts: { vertices: outMeshes.reduce((a, m) => a + m.geometry.attributes.position.count, 0) } } };
}

// ---- an instance of a spec on one scout (or one pair of first-person arms) ------------------------------------------------------------
// The skeleton is driven by the scout's own joints: each bone's world matrix is built from where the game puts that part of the body, and every vertex of the
// model follows its bones with the weights worked out above.
const _e2 = new THREE.Quaternion(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _m3 = new THREE.Matrix4(), _one = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();
export class CustomBody {
  // armsOnly: just the arms (first person), the model's own pieces at their true proportions, scaled evenly by k, floating free like the reference
  constructor(spec, armsOnly = false, k = 1) {
    this.spec = spec; this.root = new THREE.Group(); this.nodes = {}; this.k = k; this.detached = armsOnly; this.fingerPose = { armL: { ang: 0, spread: 0 }, armR: { ang: 0, spread: 0 } };
    if (!spec.ok) { const g = new THREE.Group(); for (const m of spec.pieces.whole || []) { const c = new THREE.Mesh(m.geometry, m.material); c.frustumCulled = false; g.add(c); } this.root.add(g); this.nodes.whole = g; return; }
    this.bones = spec.bones.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; return b; });
    this.skeleton = new THREE.Skeleton(this.bones, spec.bones.map((b) => new THREE.Matrix4().makeTranslation(-b.rest[0], -b.rest[1], -b.rest[2])));
    this.boneOf = {}; spec.bones.forEach((b, i) => { this.boneOf[b.name] = i; });
    const add = (geo, mat) => { const sk = new THREE.SkinnedMesh(geo, mat); sk.frustumCulled = false; sk.castShadow = true; sk.bindMode = 'detached'; sk.bind(this.skeleton, new THREE.Matrix4()); this.root.add(sk); };
    for (const m of spec.meshes) { if (armsOnly) { if (m.fp) add(m.fp, m.material); } else add(m.geometry, m.material); }
    if (armsOnly) for (const side of Object.keys(spec.caps)) {        // close the open top of each arm with a skin-coloured rounded cap
      const c = spec.caps[side], sg = new THREE.SphereGeometry(c.r * 0.97, 16, 10); sg.translate(c.c[0], c.c[1], c.c[2]);
      const n = sg.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) { si[i * 4] = this.boneOf[side + ':up']; sw[i * 4] = 1; }
      sg.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); sg.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      if (c.uv) { const uv = sg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, c.uv[0], c.uv[1]); }
      add(sg, Array.isArray(c.mat) ? c.mat[0] : c.mat);
    }
    for (const key of Object.keys(spec.pivots)) this.nodes[key] = new THREE.Object3D();
    // the rest-pose frame of each piece: turned so a limb runs along +Y, about its own joint
    this.qb = {}; for (const [sd, q] of Object.entries(spec.bake)) this.qb[sd] = new THREE.Quaternion(q[0], q[1], q[2], q[3]);
  }
  get ok() { return this.spec.ok; }
  // torso and head follow the scout's own torso and head
  setBody(body, head) {
    if (!this.spec.ok) { const w = this.nodes.whole; if (!w) return; w.position.set(0, body.position.y - 0.74, 0); w.quaternion.copy(body.quaternion); return; }
    _v.set(0, 0.24, 0).applyQuaternion(body.quaternion).add(body.position); this.nodes.torso.position.copy(_v); this.nodes.torso.quaternion.copy(body.quaternion);
    _v.set(0, -0.4, 0).applyQuaternion(head.quaternion).add(head.position); this.nodes.head.position.copy(_v); this.nodes.head.quaternion.copy(head.quaternion);
    this.flush();
  }
  place(key, P, Q, len, uni) { const n = this.nodes[key]; if (!n) return; n.position.copy(P); n.quaternion.copy(Q); if (len) n.scale.set(this.k, len / (this.spec.restLen[key] || len), this.k); else n.scale.setScalar((uni || 1) * this.k); }
  // turn the hand so its fingers point along `finger` and the thumb side faces `palm` (the same two directions the scout's own hand uses)
  orientHand(i, finger, palm) {
    const n = this.nodes[(i ? 'armR' : 'armL') + ':hand']; if (!n) return; _d.copy(finger).normalize(); _v.copy(palm).addScaledVector(_d, -palm.dot(_d)); if (_v.lengthSq() < 1e-5) return; _v.normalize();
    const xA = _v.multiplyScalar(i ? 1 : -1), zA = new THREE.Vector3().crossVectors(xA, _d); _q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xA, _d, zA)); n.quaternion.copy(_q);
  }
  setArm(i, sh, el, ha) {
    if (!this.spec.ok) return; const n = i ? 'armR' : 'armL';
    if (this.detached) {        // first person: a free-floating arm (like the reference): the model's own pieces at their true proportions, hand where the game wants it, the rest trailing behind it
      const rl = this.spec.restLen, k = this.k; _d.copy(ha).sub(sh).normalize(); _q.setFromUnitVectors(Y, _d);
      const start = _v.copy(ha).addScaledVector(_d, -(rl[n + ':lo'] || 0.17) * k), up = start.clone().addScaledVector(_d, -(rl[n + ':up'] || 0.22) * k);
      this.place(n + ':up', up, _q, 0, 1); this.place(n + ':lo', start, _q, 0, 1); this.place(n + ':hand', ha, _q, 0, 1); return;
    }
    _d.copy(el).sub(sh); const l1 = _d.length(); _q.setFromUnitVectors(Y, _d.normalize()); this.place(n + ':up', sh, _q, l1);
    _d.copy(ha).sub(el); const l2 = _d.length(); _q.setFromUnitVectors(Y, _d.normalize()); this.place(n + ':lo', el, _q, l2); this.place(n + ':hand', ha, _q, 0, 1);
  }
  setLeg(i, hip, knee, foot) {
    if (!this.spec.ok) return; const n = i ? 'legR' : 'legL', up = _v.set(0, -1, 0);
    _d.copy(knee).sub(hip); const l1 = _d.length(); _q.setFromUnitVectors(up, _d.normalize()); this.place(n + ':thigh', hip, _q, l1);
    _d.copy(foot).sub(knee); const l2 = _d.length(); _q.setFromUnitVectors(_v.set(0, -1, 0), _d.normalize()); this.place(n + ':shin', knee, _q, l2);
    _q.identity(); this.place(n + ':foot', foot, _q, 0);
  }
  // Fingers curl toward the palm and spread apart (bones rotate about the knuckle and the middle joint of each finger). curl 0 = exactly as in the file.
  curlHand(i, curl, spread = 0) {
    const side = i ? 'armR' : 'armL', P = this.fingerPose[side]; P.ang = Math.pow(Math.max(0, Math.min(1, curl)), 1.6) * 1.35; P.spread = spread;
  }
  // build every bone's world matrix from the nodes above
  flush() {
    const sp = this.spec; if (!sp.ok) return;
    // The forearm and the hand can end up turned differently about the arm's own length. Left alone, the skin between them would wring itself like a wrapped sweet, so
    // the forearm takes up part of the hand's turn (the upper arm none), and the wrist and elbow blends share it.
    const twist = {};
    for (const side of ['armL', 'armR']) { const ax = sp.axis[side], hn = this.nodes[side + ':hand'], ln = this.nodes[side + ':lo'], qb = this.qb[side]; if (!ax || !hn || !ln) continue;
      _q.copy(ln.quaternion).multiply(qb).invert().multiply(_e2.copy(hn.quaternion).multiply(qb));           // the hand's turn relative to the forearm, in the model's own space
      _v.set(ax[0], ax[1], ax[2]); const s = _q.w < 0 ? -1 : 1, tw = 2 * Math.atan2(s * (_q.x * _v.x + _q.y * _v.y + _q.z * _v.z), s * _q.w);
      twist[side] = Number.isFinite(tw) ? Math.max(-2.6, Math.min(2.6, tw)) : 0; }
    for (const key of Object.keys(sp.pivots)) { const bi = this.boneOf[key], nd = this.nodes[key]; if (bi === undefined) continue; const M = this.bones[bi].matrixWorld;
      _m.compose(nd.position, nd.quaternion, nd.scale);
      const qb = /^armL/.test(key) ? this.qb.armL : /^armR/.test(key) ? this.qb.armR : null;
      if (qb) { _m2.makeRotationFromQuaternion(qb); M.multiplyMatrices(_m, _m2); } else M.copy(_m); }
    for (const side of Object.keys(sp.lt)) { const li = this.boneOf[side + ':lt'], lo = this.boneOf[side + ':lo']; if (li === undefined) continue; const L = sp.lt[side], ax = sp.axis[side];
      _m2.makeTranslation(L.mid[0] - L.lo[0], L.mid[1] - L.lo[1], L.mid[2] - L.lo[2]); _m3.makeRotationAxis(_v.set(ax[0], ax[1], ax[2]), (twist[side] || 0) * 0.5);
      this.bones[li].matrixWorld.copy(this.bones[lo].matrixWorld).multiply(_m2).multiply(_m3); }
    // fingers: the hand's frame, then the curl of each finger joint about its own pivot (in the hand's turned frame)
    for (const side of Object.keys(sp.hands)) {
      const hn = this.nodes[side + ':hand'], qb = this.qb[side]; if (!hn || !qb) continue; const s = side === 'armR' ? -1 : 1, P = this.fingerPose[side], ang = P.ang;
      _m.compose(hn.position, hn.quaternion, hn.scale); const Ah = _m.clone(), Qb = new THREE.Matrix4().makeRotationFromQuaternion(qb);
      for (const F of sp.hands[side].fin) {
        const th = F.thumb, t1 = th ? -s * ang * 0.5 : s * ang * 0.95, t2 = th ? -s * ang * 0.6 : s * ang * 0.85, sa = th ? 0 : Math.sign(F.z) * P.spread * 0.22;
        const T = (p, sg) => new THREE.Matrix4().makeTranslation(sg * p[0], sg * p[1], sg * p[2]);
        const R1 = new THREE.Matrix4().makeRotationZ(t1).premultiply(new THREE.Matrix4().makeRotationX(sa)), R2 = new THREE.Matrix4().makeRotationZ(t2);
        const F1 = new THREE.Matrix4().multiplyMatrices(T(F.p1, 1), R1).multiply(T(F.p1, -1));
        const Fm = F1.clone().multiply(T(F.p2, 1)).multiply(R2).multiply(T(F.p2, -1));
        this.bones[F.a].matrixWorld.copy(Ah).multiply(F1).multiply(T(F.p1, 1)).multiply(Qb);
        this.bones[F.b].matrixWorld.copy(Ah).multiply(Fm).multiply(T(F.p2, 1)).multiply(Qb);
      }
    }
  }
}

// ---- remembering the model between visits (browser storage; the raw file only) --------------------------------------------------------
const DB = 'peak-custom', ST = 'char';
const open = () => new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
export async function saveCustom(rec) { try { const db = await open(); await new Promise((res, rej) => { const t = db.transaction(ST, 'readwrite'); rec ? t.objectStore(ST).put(rec, 'c') : t.objectStore(ST).delete('c'); t.oncomplete = res; t.onerror = () => rej(t.error); }); } catch { /* storage may be blocked */ } }
export async function loadSavedCustom() { try { const db = await open(); return await new Promise((res) => { const r = db.transaction(ST).objectStore(ST).get('c'); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); } catch { return null; } }
export const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
export const fromB64 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
