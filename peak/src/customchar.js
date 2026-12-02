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
// Cut a mesh exactly along flat planes: a triangle that crosses a plane is split in two, so two pieces meet in a straight, clean edge.
// rules: [{ test(centroid) -> bool, planes: [{ n: Vector3, d }] }]  (a plane is n . p = d). Returns a new, non-indexed geometry.
function clipGeometry(g, rules) {
  const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, col = g.attributes.color, idx = g.index, n = idx ? idx.count : pos.count;
  const P = [], N = [], U = [], C = [], mk = (i) => ({ p: new THREE.Vector3().fromBufferAttribute(pos, i), n: new THREE.Vector3().fromBufferAttribute(nor, i), u: uv ? [uv.getX(i), uv.getY(i)] : null, c: col ? [col.getX(i), col.getY(i), col.getZ(i)] : null });
  const lerp = (a, b, t) => ({ p: a.p.clone().lerp(b.p, t), n: a.n.clone().lerp(b.n, t).normalize(), u: a.u ? [a.u[0] + (b.u[0] - a.u[0]) * t, a.u[1] + (b.u[1] - a.u[1]) * t] : null, c: a.c ? a.c.map((x, k) => x + (b.c[k] - x) * t) : null });
  const split = (poly, pl) => {
    const lo = [], hi = [], dv = poly.map((v) => pl.n.dot(v.p) - pl.d);
    for (let i = 0; i < poly.length; i++) {
      const j = (i + 1) % poly.length, a = poly[i], b = poly[j], da = dv[i], db = dv[j];
      if (da <= 0) lo.push(a); if (da >= 0) hi.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const m = lerp(a, b, da / (da - db)); lo.push(m); hi.push(m); }
    }
    return [lo, hi].filter((q) => q.length >= 3);
  };
  const ctr = new THREE.Vector3(), out = [], srcT = [];
  for (let t = 0; t < n; t += 3) {
    const v = [0, 1, 2].map((k) => mk(idx ? idx.getX(t + k) : t + k)); ctr.copy(v[0].p).add(v[1].p).add(v[2].p).multiplyScalar(1 / 3);
    let polys = [v]; for (const r of rules) if (r.test(ctr, t / 3)) for (const pl of r.planes) polys = polys.flatMap((q) => split(q, pl));
    for (const q of polys) for (let k = 1; k + 1 < q.length; k++) { out.push(q[0], q[k], q[k + 1]); srcT.push(t / 3); }
  }
  const mkG = new THREE.BufferGeometry(); for (const v of out) { P.push(v.p.x, v.p.y, v.p.z); N.push(v.n.x, v.n.y, v.n.z); if (v.u) U.push(v.u[0], v.u[1]); if (v.c) C.push(...v.c); }
  mkG.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); mkG.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); if (U.length) mkG.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); if (C.length) mkG.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  if (g.groups.length) { const gi = g.groups[0].materialIndex; mkG.addGroup(0, out.length, gi); } mkG.userData.src = srcT; return mkG;
}
// Split a hand piece (fingers along +Y) into a palm and separately bending fingers: each finger and the thumb gets a knuckle joint and a second joint.
// Everything is found from the shape itself, and every cut is a clean flat plane (a triangle that crosses it is split), so the pieces meet in straight edges.
function splitHand(g, mat) {
  const Xn = new THREE.Vector3(1, 0, 0), len0 = (() => { let t = 0, l = 1e9; const p = g.attributes.position; for (let i = 0; i < p.count; i++) { t = Math.max(t, p.getY(i)); l = Math.min(l, p.getY(i)); } return [t, l]; })(), top = len0[0], ylo = len0[1], len = top - ylo; if (!(len > 0)) return null;
  const tc = (geo, t) => { const p = geo.attributes.position; return [(p.getX(t * 3) + p.getX(t * 3 + 1) + p.getX(t * 3 + 2)) / 3, (p.getY(t * 3) + p.getY(t * 3 + 1) + p.getY(t * 3 + 2)) / 3, (p.getZ(t * 3) + p.getZ(t * 3 + 1) + p.getZ(t * 3 + 2)) / 3]; };
  // loose shells made of the triangles above a height
  const shellsAbove = (geo, thr) => {
    const p = geo.attributes.position, n = p.count / 3, key = new Map(), q = 1 / 2e-4, par = []; let nv = 0;
    const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    const vid = (i) => { const k = Math.round(p.getX(i) * q) + ',' + Math.round(p.getY(i) * q) + ',' + Math.round(p.getZ(i) * q); let r = key.get(k); if (r === undefined) { r = nv++; par.push(r); key.set(k, r); } return r; };
    const use = [], tv = []; for (let t = 0; t < n; t++) { const v = [vid(t * 3), vid(t * 3 + 1), vid(t * 3 + 2)]; tv.push(v); if (tc(geo, t)[1] > thr) { use.push(t); par[find(v[1])] = find(v[0]); par[find(v[2])] = find(v[0]); } }
    const m = new Map(); for (const t of use) { const r = find(tv[t][0]); (m.get(r) || m.set(r, []).get(r)).push(t); } return [...m.values()].filter((a) => a.length >= 8);
  };
  // 1. where the hand forks: the lowest height at which it falls apart into three or more separate shells
  let thr = 0, list = null; for (let f = 0.3; f <= 0.8; f += 0.025) { const c = shellsAbove(g, ylo + f * len); if (c.length >= 3 && c.length <= 6) { list = c; thr = ylo + f * len; break; } }
  if (!list) return null;
  // 2. the palm side: the side the hand sticks out furthest from the middle of its fingers (that is where the thumb is)
  const p0 = g.attributes.position; let exMin = 1e9, exMax = -1e9; for (let i = 0; i < p0.count; i++) { exMin = Math.min(exMin, p0.getX(i)); exMax = Math.max(exMax, p0.getX(i)); }
  let fx = 0, fn = 0; for (const c of list) for (const t of c) { fx += tc(g, t)[0]; fn++; } const cx0 = fx / (fn || 1), sgn = Math.abs(exMin - cx0) > Math.abs(exMax - cx0) ? -1 : 1, ext = sgn < 0 ? exMin : exMax, xt = cx0 + sgn * 0.5 * Math.abs(ext - cx0);
  // 3. cut cleanly at the fork, and between the thumb and the palm
  const g2 = clipGeometry(g, [{ test: () => true, planes: [{ n: Y, d: thr }] }, { test: (c) => c.y <= thr, planes: [{ n: Xn, d: xt }] }]);
  const n2 = g2.attributes.position.count / 3, shells = shellsAbove(g2, thr + 1e-6), isF = new Int16Array(n2).fill(-1); shells.forEach((ts, i) => ts.forEach((t) => { isF[t] = i; }));
  const isT = new Uint8Array(n2); let nT = 0; for (let t = 0; t < n2; t++) { const c = tc(g2, t); if (isF[t] < 0 && c[1] <= thr && (c[0] - xt) * sgn > 0) { isT[t] = 1; nT++; } }
  // 4. cut each finger across the middle, and the thumb across its middle
  const rng = shells.map((ts) => { let lo = 1e9, hi = -1e9; for (const t of ts) { const y = tc(g2, t)[1]; lo = Math.min(lo, y); hi = Math.max(hi, y); } return [lo, hi]; });
  let tlo = 1e9, thi = -1e9; for (let t = 0; t < n2; t++) if (isT[t]) { const x = tc(g2, t)[0] * sgn; tlo = Math.min(tlo, x); thi = Math.max(thi, x); } const hasThumb = nT >= 8, tmid = (tlo + thi) / 2;
  const rules = shells.map((ts, i) => ({ test: (c, ti) => isF[ti] === i, planes: [{ n: Y, d: (rng[i][0] + rng[i][1]) / 2 }] })); if (hasThumb) rules.push({ test: (c, ti) => isT[ti] === 1, planes: [{ n: Xn, d: sgn * tmid }] });
  const g3 = clipGeometry(g2, rules), src = g3.userData.src, n3 = g3.attributes.position.count / 3;
  // 5. sort every triangle into: palm, or the near / far half of a finger or the thumb
  const parts = shells.map(() => ({ prox: [], dist: [] })), th = { prox: [], dist: [] }, palm = [];
  for (let t = 0; t < n3; t++) { const s = src[t], c = tc(g3, t);
    if (isF[s] >= 0) (c[1] <= (rng[isF[s]][0] + rng[isF[s]][1]) / 2 ? parts[isF[s]].prox : parts[isF[s]].dist).push(t);
    else if (hasThumb && isT[s]) ((c[0] * sgn) <= tmid ? th.prox : th.dist).push(t);
    else palm.push(t); }
  const pos = g3.attributes.position, nor = g3.attributes.normal, uv = g3.attributes.uv;
  const mk = (tris, org) => { const P = [], N = [], U = []; for (const t of tris) for (let k = 0; k < 3; k++) { const i = t * 3 + k; P.push(pos.getX(i) - org.x, pos.getY(i) - org.y, pos.getZ(i) - org.z); N.push(nor.getX(i), nor.getY(i), nor.getZ(i)); if (uv) U.push(uv.getX(i), uv.getY(i)); }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); gg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); if (uv) gg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); return gg; };
  // the middle of a ring of triangles, measured on the two axes across the finger
  const ringAt = (tris, axis, value, sg) => { const pts = []; for (const t of tris) for (let k = 0; k < 3; k++) { const i = t * 3 + k; if (Math.abs(sg * pos.getComponent(i, axis) - value) < 6e-4 * 1) pts.push(i); }
    if (pts.length < 4) return null; const o = [0, 1, 2].filter((a) => a !== axis), c = o.map((a) => pts.reduce((s2, i) => s2 + pos.getComponent(i, a), 0) / pts.length), r = pts.reduce((s2, i) => s2 + Math.hypot(pos.getComponent(i, o[0]) - c[0], pos.getComponent(i, o[1]) - c[1]), 0) / pts.length; const v = [0, 0, 0]; v[o[0]] = c[0]; v[o[1]] = c[1]; v[axis] = sg * value; return { c: new THREE.Vector3(v[0], v[1], v[2]), r }; };
  const sphere = (ring, ref) => { if (!ring) return null; const sp = new THREE.SphereGeometry(ring.r * 0.99, 12, 8); sp.translate(ring.c.x, ring.c.y, ring.c.z); if (uv && ref) { const a = sp.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, ref[0], ref[1]); } return sp; };
  const fingers = [];
  const add = (prox, dist, axis, sg, lo, mid, hi, z, thumb) => {
    if (prox.length < 4 || dist.length < 4) return;
    const bRing = ringAt(prox, axis, lo, sg) , mRing = ringAt(dist, axis, mid, sg), base = (bRing ? bRing.c.clone() : new THREE.Vector3()), midP = (mRing ? mRing.c.clone() : new THREE.Vector3());
    const t0 = prox[0] * 3, ref = uv ? [uv.getX(t0), uv.getY(t0)] : null;
    // balls in the skin colour fill the joints so a bent finger never shows a hollow tube: at the knuckle (put in the near piece) and at the middle joint (put in the far piece)
    const capP = sphere(bRing && { c: bRing.c.clone().sub(base), r: bRing.r }, ref), capD = sphere(mRing && { c: new THREE.Vector3(), r: mRing.r }, ref);
    fingers.push({ base, mid: midP, prox: mk(prox, base), dist: mk(dist, midP), capP, capD, capT: null, thumb, z, mat });
  };
  shells.forEach((ts, i) => { let sz = 0; for (const t of ts) sz += tc(g2, t)[2]; add(parts[i].prox, parts[i].dist, 1, 1, thr, (rng[i][0] + rng[i][1]) / 2, rng[i][1], sz / ts.length, false); });
  if (hasThumb) { let sz = 0, k = 0; for (let t = 0; t < n3; t++) if (isT[src[t]]) { sz += tc(g3, t)[2]; k++; } add(th.prox, th.dist, 0, sgn, sgn * xt, tmid, thi, sz / (k || 1), true); }
  if (fingers.length < 3) return null;
  { const fs = fingers.filter((f) => !f.thumb), mz = fs.reduce((a, f) => a + f.z, 0) / fs.length; for (const f of fingers) f.z -= mz; }
  return { palm: mk(palm, new THREE.Vector3()), fingers, thr, len, palmSign: sgn };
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
  // bucket every triangle into (part, sub-part, material)
  const buckets = new Map(), cen = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const subOf = (p, ctr) => {
    if (p === 'armL' || p === 'armR') { const A = arm[p]; if (!A) return p + ':up'; const u = ctr.clone().sub(A.sh).dot(A.dir) / A.L; return p + (u < A.f1 ? ':up' : u < A.f2 ? ':lo' : ':hand'); }
    if (p === 'legL' || p === 'legR') { const ankle = 0.075 * H, knee = (crotch + ankle) / 2; return p + (ctr.y > knee ? ':thigh' : ctr.y > ankle ? ':shin' : ':foot'); }
    return p;
  };
  // a mesh made of separate loose shells (sleeves, shorts legs, a collar...) is moved shell by shell, never cut through the middle of a shell: no ragged edges
  const shells = (g) => {
    const pos = g.attributes.position, idx = g.index, n = idx ? idx.count : pos.count, key = new Map(), par = [], q = 1 / (H * 2e-4); let nv = 0;
    const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    const vid = (i) => { const k = Math.round(pos.getX(i) * q) + ',' + Math.round(pos.getY(i) * q) + ',' + Math.round(pos.getZ(i) * q); let v = key.get(k); if (v === undefined) { v = nv++; par.push(v); key.set(k, v); } return v; };
    const tv = []; for (let t = 0; t < n; t += 3) { const x = [0, 1, 2].map((k) => vid(idx ? idx.getX(t + k) : t + k)); tv.push(x); for (const y of x) par[find(y)] = find(x[0]); }
    const sum = new Map(), cnt = new Map(), tri = []; const e = new THREE.Vector3();
    tv.forEach((x, k) => { const r = find(x[0]); tri.push(r); let s = sum.get(r); if (!s) { sum.set(r, (s = new THREE.Vector3())); cnt.set(r, 0); } for (let j = 0; j < 3; j++) s.add(e.fromBufferAttribute(pos, idx ? idx.getX(k * 3 + j) : k * 3 + j)); cnt.set(r, cnt.get(r) + 3); });
    if (sum.size < 2 || sum.size > 16) return null;
    const ylo = new Map(), yhi = new Map(); for (let t = 0; t < n; t++) { const r = tri[(t / 3) | 0], y = pos.getY(idx ? idx.getX(t) : t); ylo.set(r, Math.min(ylo.get(r) ?? 1e9, y)); yhi.set(r, Math.max(yhi.get(r) ?? -1e9, y)); }
    for (const [r, s] of sum) s.multiplyScalar(1 / cnt.get(r));
    return { tri, ctr: sum };
  };
  // cut the skin cleanly at the elbows, wrists, knees and ankles
  const kneeY = (crotch + 0.075 * H) / 2, ankleY = 0.075 * H, rules = [];
  for (const side of ['armL', 'armR']) { const A = arm[side]; if (!A) continue; const sx = side === 'armR' ? 1 : -1; rules.push({ test: (c) => c.x * sx > shoulderX && c.y > armBot && c.y < armTop, planes: [0, A.f1, A.f2].map((f) => ({ n: A.dir, d: A.dir.dot(A.sh) + f * A.L })) }); }
  rules.push({ test: (c) => c.y < hipPlane, planes: [{ n: new THREE.Vector3(1, 0, 0), d: 0 }, ...[hipPlane, kneeY, ankleY].map((y) => ({ n: Y, d: y }))] });
  for (const bb of baked) { if (headNamed(bb.m) || (Array.isArray(bb.m.material) && bb.m.material.length > 1)) continue; bb.g = clipGeometry(bb.g, rules); }
  for (const { m, g } of baked) {
    const pos = g.attributes.position, idx = g.index, n = idx ? idx.count : pos.count, mats = Array.isArray(m.material) ? m.material : [m.material], sh = headNamed(m) ? null : shells(g);
    for (let t = 0; t < n; t += 3) {
      const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
      a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2); cen.copy(a).add(b).add(c).multiplyScalar(1 / 3); if (sh) cen.copy(sh.ctr.get(sh.tri[t / 3]));
      let mi = 0; if (g.groups.length) for (const gr of g.groups) if (t >= gr.start && t < gr.start + gr.count) { mi = gr.materialIndex; break; }
      const pt = part(cen, headNamed(m)), bkey = subOf(pt, cen) + '|' + m.id + '|' + mi; let bk = buckets.get(bkey); if (!bk) buckets.set(bkey, (bk = { sub: bkey.split('|')[0], g, m, mat: mats[mi] || mats[0], tri: [] })); bk.tri.push(i0, i1, i2);
    }
  }
  // joints (pivots) and build each piece: geometry moved so its pivot is at the origin, and a limb piece turned so its length runs along +Y
  const pivots = {}; pivots.head = new THREE.Vector3(0, neckY, 0); pivots.torso = new THREE.Vector3(0, (arm.armL?.sh.y ?? arm.armR?.sh.y ?? 0.8 * H), 0);
  const restLen = {}, axes = {};
  // each joint sits at the exact middle of the cut ring (not on a straight line through the arm), so the forearm and the hand always meet centred, whichever way the hand rolls
  const ringCentre = (n, d, fallback, sx, ys) => { const c = new THREE.Vector3(); let k = 0; for (const bb of baked) { const pp = bb.g.attributes.position; for (let i = 0; i < pp.count; i++) { v3.fromBufferAttribute(pp, i); if (sx && (v3.x * sx < shoulderX * 0.9 || v3.y < armBot || v3.y > armTop)) continue; if (!sx && (v3.y < ys[0] || v3.y > ys[1])) continue; if (Math.abs(n.dot(v3) - d) < 3e-4 * H) { c.add(v3); k++; } } } return k >= 6 ? c.multiplyScalar(1 / k) : fallback; };
  const v3 = new THREE.Vector3();
  for (const side of ['armL', 'armR']) { const A = arm[side]; if (!A) continue; const sx = side === 'armR' ? 1 : -1;
    pivots[side + ':up'] = A.sh; pivots[side + ':lo'] = ringCentre(A.dir, A.dir.dot(A.sh) + A.f1 * A.L, A.sh.clone().addScaledVector(A.dir, A.f1 * A.L), sx); pivots[side + ':hand'] = ringCentre(A.dir, A.dir.dot(A.sh) + A.f2 * A.L, A.sh.clone().addScaledVector(A.dir, A.f2 * A.L), sx);
    restLen[side + ':up'] = pivots[side + ':lo'].distanceTo(A.sh); restLen[side + ':lo'] = pivots[side + ':hand'].distanceTo(pivots[side + ':lo']); restLen[side + ':hand'] = (1 - A.f2) * A.L;
    for (const k of ['up', 'lo', 'hand']) axes[side + ':' + k] = A.dir; }
  for (const side of ['legL', 'legR']) { const Lg = leg[side]; if (!Lg) continue; const ankle = 0.075 * H, knee = (crotch + ankle) / 2, x = Lg.hip.x; pivots[side + ':thigh'] = Lg.hip; pivots[side + ':shin'] = new THREE.Vector3(x, knee, 0); pivots[side + ':foot'] = new THREE.Vector3(x, ankle, 0); restLen[side + ':thigh'] = Lg.hip.y - knee; restLen[side + ':shin'] = knee - ankle; restLen[side + ':foot'] = ankle; for (const k of ['thigh', 'shin', 'foot']) axes[side + ':' + k] = new THREE.Vector3(0, -1, 0); }
  const pieces = {}, count = {}, joints = {}, handSplit = {}, handInfo = {}, isSkin = (m, mt) => /body|skin|arm|hand|leg/i.test((m.name || '') + ' ' + ((mt && mt.name) || ''));
  for (const bk of buckets.values()) {
    const piv = pivots[bk.sub] || pivots.torso, ax = axes[bk.sub], limb = !!ax && bk.sub.startsWith('arm');
    const q = limb ? new THREE.Quaternion().setFromUnitVectors(ax, Y) : new THREE.Quaternion(), mtx = new THREE.Matrix4().compose(new THREE.Vector3(), q, new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z));
    const g = new THREE.BufferGeometry(), src = bk.g, P = [], N = [], U = [], Cc = [], hasUV = !!src.attributes.uv, hasC = !!src.attributes.color; const v = new THREE.Vector3();
    for (const i of bk.tri) { v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(mtx); P.push(v.x, v.y, v.z); v.fromBufferAttribute(src.attributes.normal, i).transformDirection(mtx); N.push(v.x, v.y, v.z); if (hasUV) U.push(src.attributes.uv.getX(i), src.attributes.uv.getY(i)); if (hasC) Cc.push(src.attributes.color.getX(i), src.attributes.color.getY(i), src.attributes.color.getZ(i)); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); if (hasUV) g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); if (hasC) g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
    const mat = toonOf(bk.mat, bk.m, textures); if (hasC) mat.vertexColors = true; const mesh = new THREE.Mesh(g, mat);
    // the open ring where this piece was cut (at a joint): remembered so a ball can fill the joint when the limb bends
    if (/:(up|lo|hand|thigh|shin|foot)$/.test(bk.sub)) { const pp = g.attributes.position, ring = [], e = 0.012 * H; let mn = 1e9, mxy = -1e9; for (let i = 0; i < pp.count; i++) { mn = Math.min(mn, pp.getY(i)); mxy = Math.max(mxy, pp.getY(i)); }
      const ry = /:up$/.test(bk.sub) ? mn : /:thigh$/.test(bk.sub) ? mxy : 0;        // the open end of the piece: the shoulder end of an arm, the hip end of a leg, or the cut at a joint
      for (let i = 0; i < pp.count; i++) if (Math.abs(pp.getY(i) - ry) < (ry === 0 ? 2e-4 * H : e)) ring.push(i);
      if (ring.length >= 6) { const cx = ring.reduce((a, i) => a + pp.getX(i), 0) / ring.length, cz = ring.reduce((a, i) => a + pp.getZ(i), 0) / ring.length, r = ring.reduce((a, i) => a + Math.hypot(pp.getX(i) - cx, pp.getZ(i) - cz), 0) / ring.length, jk = bk.sub + '|' + (bk.mat.name || bk.mat.uuid);
        if (!joints[jk] || ring.length > joints[jk].n) joints[jk] = { sub: bk.sub, endR: /:lo$/.test(bk.sub) ? (() => { const e2 = []; for (let i = 0; i < pp.count; i++) if (Math.abs(pp.getY(i) - mxy) < 2e-4 * H) e2.push(i); if (e2.length < 6) return 0; const ex = e2.reduce((a, i) => a + pp.getX(i), 0) / e2.length, ez = e2.reduce((a, i) => a + pp.getZ(i), 0) / e2.length; return e2.reduce((a, i) => a + Math.hypot(pp.getX(i) - ex, pp.getZ(i) - ez), 0) / e2.length; })() : 0, skin: isSkin(bk.m, bk.mat), n: ring.length, cx, cy: ry, cz, r, mat, u: hasUV ? [g.attributes.uv.getX(ring[0]), g.attributes.uv.getY(ring[0])] : null }; } } mesh.userData.skin = isSkin(bk.m, bk.mat); mesh.castShadow = true; mesh.frustumCulled = false;
    const sp = /:hand$/.test(bk.sub) && !handSplit[bk.sub] && !hasC ? splitHand(g, mat) : null;
    if (sp) { handSplit[bk.sub] = sp.fingers; const pm = new THREE.Mesh(sp.palm, mat); pm.userData.skin = true; handInfo[bk.sub] = { palmSign: sp.palmSign, tz: Math.sign((sp.fingers.find((f) => f.thumb) || { z: 0 }).z) || -1 }; pm.castShadow = true; pm.frustumCulled = false; (pieces[bk.sub] ||= []).push(pm); } else (pieces[bk.sub] ||= []).push(mesh); count[bk.sub] = (count[bk.sub] || 0) + bk.tri.length / 3;
  }
  for (const J of Object.values(joints)) { const sub = J.sub;          // a ball in the skin colour at every elbow, wrist, knee and ankle: bending never shows a hollow tube
    const sg = new THREE.SphereGeometry(J.r * 0.98, 14, 10); sg.translate(J.cx, J.cy, J.cz);
    if (J.u) { const uv = sg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, J.u[0], J.u[1]); }
    const ball = new THREE.Mesh(sg, J.mat); ball.userData.skin = J.skin; ball.frustumCulled = false; (pieces[sub] ||= []).push(ball);
  }
  // first person: the hand is a smooth rounded mitten with a small thumb (like the real game's first-person hands), in the model's own skin colour
  const wristR = {}; for (const J of Object.values(joints)) { const m = /^(arm[LR]):lo$/.exec(J.sub); if (m && J.skin && J.endR) wristR[m[1]] = Math.max(wristR[m[1]] || 0, J.endR); }
  const mitten = {}; for (const J of Object.values(joints)) { const m = /^(arm[LR]):hand$/.exec(J.sub); if (m && J.skin && handInfo[J.sub]) mitten[m[1]] = { r: Math.max(J.r, wristR[m[1]] || 0), mat: J.mat, u: J.u, len: restLen[J.sub], ...handInfo[J.sub] }; }
  const needed = ['head', 'torso', 'armL:up', 'armR:up', 'armL:lo', 'armR:lo', 'armL:hand', 'armR:hand', 'legL:thigh', 'legR:thigh', 'legL:shin', 'legR:shin'];
  const ok = needed.every((k) => (count[k] || 0) >= 12);
  // a model that could not be cut up sensibly is shown as one piece that moves, leans and bobs with the player
  if (!ok) { const whole = []; const piv = new THREE.Vector3(0, 0, 0); for (const { m, g } of baked) { const mesh = new THREE.Mesh(g, Array.isArray(m.material) ? m.material.map((x) => toonOf(x, m, textures)) : toonOf(m.material, m, textures)); mesh.frustumCulled = false; whole.push(mesh); } void piv; return { ok: false, pieces: { whole }, restLen: {}, H }; }
  const rig = { shoulderY: pivots.torso.y, neckY, hipY: crotch + 0.02 * H, shoulderX, hipX: Math.abs(((leg.legL?.hip.x ?? -0.05) - (leg.legR?.hip.x ?? 0.05)) / 2), a1: restLen['armL:up'] || 0.29, a2: restLen['armL:lo'] || 0.29, l1: restLen['legL:thigh'] || 0.25, l2: restLen['legL:shin'] || 0.25 };
  // recognise the PEAK scout character by its mesh names, so the animation can be tuned for exactly this model
  const nm = baked.map((b) => String(b.m.name || '').toLowerCase().replace(/[^a-z]/g, '')), has = (r) => nm.some((n) => r.test(n));
  const profile = has(/head/) && has(/body/) && has(/cloth|shirt|jacket/) && has(/hat|cap/) ? 'peak-character' : 'generic';
  return { ok: true, profile, pieces, fingers: handSplit, mitten, restLen, H, rig, info: { profile, crotch: +crotch.toFixed(2), neck: +neckY.toFixed(2), shoulderX: +shoulderX.toFixed(2), counts: count } };
}

// ---- an instance of a spec on one scout (or one pair of first-person arms) ------------------------------------------------------------
// First person shows the model's own hand, exactly as in the file (fingers curl from its open shape). Switch this on for the plain rounded mitten instead.
const FP_MITTEN = false;
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _d = new THREE.Vector3();
// A smooth rounded mitten that continues the forearm (swelling a little at the knuckles, a round tip) with a small thumb on the palm side.
function makeMitten({ r, mat, u, len, palmSign, tz }) {
  const g = new THREE.Group(), L = Math.max(len * 1.15, r * 2.5), pts = new THREE.SplineCurve([[1.0, -0.08], [1.04, 0.05], [1.2, 0.3], [1.3, 0.58], [1.14, 0.8], [0.7, 0.95], [0.0, 1.02]].map(([x, y]) => new THREE.Vector2(r * x, L * y))).getPoints(28);
  pts[pts.length - 1].x = 0; const body = new THREE.LatheGeometry(pts, 22), flat = (geo, sx, sz) => { geo.scale(sx, 1, sz); return geo; };
  const setUV = (geo) => { if (!u) return geo; const a = geo.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, u[0], u[1]); return geo; };
  const m1 = new THREE.Mesh(setUV(flat(body, 0.9, 1.12)), mat); m1.frustumCulled = false; g.add(m1);
  // the thumb: a short rounded nub on the palm side, leaning toward the fingers
  const th = new THREE.Mesh(setUV(new THREE.CapsuleGeometry(r * 0.42, L * 0.34, 4, 10)), mat); th.position.set(palmSign * r * 1.0, L * 0.38, tz * r * 0.6); th.rotation.set(0, 0, -palmSign * 0.7); th.frustumCulled = false; g.add(th);
  return g;
}
export class CustomBody {
  // armsOnly: just the arm pieces (first person), all scaled evenly by k so the arms are your model's arms at a first-person size, not stretched
  constructor(spec, armsOnly = false, k = 1) {
    this.spec = spec; this.root = new THREE.Group(); this.nodes = {}; this.k = k;
    this.fing = {};
    this.mit = {}; const skinOnly = armsOnly && Object.entries(spec.pieces).some(([k, ms]) => k.startsWith('arm') && ms.some((m) => m.userData && m.userData.skin));
    for (const [k, meshes] of Object.entries(spec.pieces)) { if (armsOnly && !k.startsWith('arm')) continue; const g = new THREE.Group(); const mit = FP_MITTEN && armsOnly && /:hand$/.test(k) ? spec.mitten && spec.mitten[k.split(':')[0]] : null;
      if (mit) { const mg = makeMitten(mit); g.add(mg); this.mit[k] = mg; this.root.add(g); this.nodes[k] = g; continue; }
      for (const m of meshes) { if (skinOnly && !(m.userData && m.userData.skin)) continue; const c = new THREE.Mesh(m.geometry, m.material); c.castShadow = true; c.frustumCulled = false; g.add(c); } this.root.add(g); this.nodes[k] = g;
      for (const f of (spec.fingers && spec.fingers[k]) || []) {        // fingers: a knuckle joint and a second joint each
        const a = new THREE.Group(); a.position.copy(f.base); const m1 = new THREE.Mesh(f.prox, f.mat); m1.frustumCulled = false; a.add(m1);
        const b = new THREE.Group(); b.position.copy(f.mid).sub(f.base); const m2 = new THREE.Mesh(f.dist, f.mat); m2.frustumCulled = false; b.add(m2); for (const cg of [f.capD]) if (cg) { const cm = new THREE.Mesh(cg, f.mat); cm.frustumCulled = false; b.add(cm); } if (f.capP) { const cm = new THREE.Mesh(f.capP, f.mat); cm.frustumCulled = false; a.add(cm); } if (f.capT) { const cm = new THREE.Mesh(f.capT, f.mat); cm.frustumCulled = false; b.add(cm); } a.add(b); g.add(a); (this.fing[k] ||= []).push({ a, b, f });
      } }
  }
  // fingers curl toward the palm: curl 0 = open, 1 = a fist; spread fans the fingers apart. (the palm side of the hand is the side the thumb is on)
  curlHand(i, curl, spread = 0) {
    const key = (i ? 'armR' : 'armL') + ':hand', list = this.fing[key], s = i ? -1 : 1; if (this.mit[key]) { this.mit[key].rotation.z = s * curl * 0.4; this.mit[key].scale.set(1 - curl * 0.06, 1 - curl * 0.1, 1); return; } if (!list) return;
    for (const { a, b, f } of list) {
      if (f.thumb) { a.rotation.set(0, 0, -s * curl * 0.6); b.rotation.set(0, 0, -s * curl * 0.7); continue; }
      const z = Math.sign(f.z) || 0; a.rotation.set(z * spread * 0.22, 0, s * curl * 1.15); b.rotation.set(0, 0, s * curl * 1.05);
    }
  }
  get ok() { return this.spec.ok; }
  // torso and head follow the scout's own torso and head
  setBody(body, head) {
    if (!this.spec.ok) { const w = this.nodes.whole; if (!w) return; w.position.set(0, body.position.y - 0.74, 0); w.quaternion.copy(body.quaternion); return; }
    _v.set(0, 0.24, 0).applyQuaternion(body.quaternion).add(body.position); this.nodes.torso.position.copy(_v); this.nodes.torso.quaternion.copy(body.quaternion);
    _v.set(0, -0.4, 0).applyQuaternion(head.quaternion).add(head.position); this.nodes.head.position.copy(_v); this.nodes.head.quaternion.copy(head.quaternion);
  }
  place(key, P, Q, len, uni) { const n = this.nodes[key]; if (!n) return; n.position.copy(P); n.quaternion.copy(Q); if (len) n.scale.set(this.k, len / (this.spec.restLen[key] || len), this.k); else n.scale.setScalar((uni || 1) * this.k); }
  // turn the hand so its fingers point along `finger` and the thumb side faces `palm` (the same two directions the scout's own hand uses)
  orientHand(i, finger, palm) {
    const n = this.nodes[(i ? 'armR' : 'armL') + ':hand']; if (!n) return; _d.copy(finger).normalize(); _v.copy(palm).addScaledVector(_d, -palm.dot(_d)); if (_v.lengthSq() < 1e-5) return; _v.normalize();
    const xA = _v.multiplyScalar(i ? 1 : -1), zA = new THREE.Vector3().crossVectors(xA, _d); _q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xA, _d, zA)); n.quaternion.copy(_q);
  }
  setArm(i, sh, el, ha) {
    if (!this.spec.ok) return; const n = i ? 'armR' : 'armL';
    _d.copy(el).sub(sh); const l1 = _d.length(); _q.setFromUnitVectors(Y, _d.normalize()); this.place(n + ':up', sh, _q, l1);
    _d.copy(ha).sub(el); const l2 = _d.length(); _q.setFromUnitVectors(Y, _d.normalize()); this.place(n + ':lo', el, _q, l2); this.place(n + ':hand', ha, _q, 0, 1);
  }
  setLeg(i, hip, knee, foot) {
    if (!this.spec.ok) return; const n = i ? 'legR' : 'legL', up = _v.set(0, -1, 0);
    _d.copy(knee).sub(hip); const l1 = _d.length(); _q.setFromUnitVectors(up, _d.normalize()); this.place(n + ':thigh', hip, _q, l1);
    _d.copy(foot).sub(knee); const l2 = _d.length(); _q.setFromUnitVectors(_v.set(0, -1, 0), _d.normalize()); this.place(n + ':shin', knee, _q, l2);
    _q.identity(); this.place(n + ':foot', foot, _q, 0);
  }
}

// ---- remembering the model between visits (browser storage; the raw file only) --------------------------------------------------------
const DB = 'peak-custom', ST = 'char';
const open = () => new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
export async function saveCustom(rec) { try { const db = await open(); await new Promise((res, rej) => { const t = db.transaction(ST, 'readwrite'); rec ? t.objectStore(ST).put(rec, 'c') : t.objectStore(ST).delete('c'); t.oncomplete = res; t.onerror = () => rej(t.error); }); } catch { /* storage may be blocked */ } }
export async function loadSavedCustom() { try { const db = await open(); return await new Promise((res) => { const r = db.transaction(ST).objectStore(ST).get('c'); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); } catch { return null; } }
export const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
export const fromB64 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
