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
  if (o.map) o.map.colorSpace = THREE.SRGBColorSpace; return toonMat(o);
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
  let ni = -1; for (let i = 0; i < W.length; i++) if (W[i][0] >= 0.55 * H && W[i][0] <= 0.85 * H && W[i][1] > 0 && (ni < 0 || W[i][1] < W[ni][1])) ni = i; const neckY = ni < 0 ? 0.62 * H : W[ni][0];
  // arms: wider than the body at chest height
  const waist = slab(0.32 * H, 0.4 * H, () => true), torsoHalf = Math.max(Math.abs(waist.mn), Math.abs(waist.mx)) * 0.9 || 0.12 * H, shoulderX = Math.max(torsoHalf * 1.05, 0.13 * H);
  const armTop = neckY + 0.03 * H, armBot = crotch + 0.12 * H;
  const part = (c) => {      // classify a triangle centroid
    if (c.y > neckY) return 'head';
    if (Math.abs(c.x) > shoulderX && c.y > armBot && c.y < armTop) return c.x > 0 ? 'armR' : 'armL';
    if (c.y < crotch + 0.015 * H) return c.x > 0 ? 'legR' : 'legL';
    return 'torso';
  };
  // arm geometry: from the shoulder out to the farthest point
  const arm = {}; for (const side of ['armL', 'armR']) {
    let far = null, sy = 0, sn = 0, fd = -1; const sx = side === 'armR' ? 1 : -1;
    for (let i = 0; i < all.length; i += 3) { const x = all[i] * sx, y = all[i + 1]; if (x > shoulderX && y > armBot && y < armTop) { if (x < shoulderX + 0.04 * H) { sy += y; sn++; } if (x > fd) { fd = x; far = V.set(all[i], y, all[i + 2]).clone(); } } }
    if (!far || !sn) continue; const sh = new THREE.Vector3(sx * shoulderX, sy / sn, far.z); const dir = far.clone().sub(sh); dir.z *= 0.2; arm[side] = { sh, dir: dir.normalize(), L: far.clone().sub(sh).length() };
  }
  const leg = {}; for (const side of ['legL', 'legR']) { const sx = side === 'legR' ? 1 : -1; const q = slab(0.04 * H, crotch, (x) => x * sx > 0); if (!q.n) continue; let sum = 0, n = 0; for (let i = 0; i < all.length; i += 3) if (all[i] * sx > 0 && all[i + 1] < crotch + 0.04 * H && all[i + 1] > crotch - 0.04 * H) { sum += all[i]; n++; } leg[side] = { hip: new THREE.Vector3(n ? sum / n : sx * 0.05 * H, crotch + 0.02 * H, 0) }; }
  // bucket every triangle into (part, sub-part, material)
  const buckets = new Map(), cen = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const subOf = (p, ctr) => {
    if (p === 'armL' || p === 'armR') { const A = arm[p]; if (!A) return p + ':up'; const u = ctr.clone().sub(A.sh).dot(A.dir) / A.L; return p + (u < 0.42 ? ':up' : u < 0.78 ? ':lo' : ':hand'); }
    if (p === 'legL' || p === 'legR') { const ankle = 0.075 * H, knee = (crotch + ankle) / 2; return p + (ctr.y > knee ? ':thigh' : ctr.y > ankle ? ':shin' : ':foot'); }
    return p;
  };
  for (const { m, g } of baked) {
    const pos = g.attributes.position, idx = g.index, n = idx ? idx.count : pos.count, mats = Array.isArray(m.material) ? m.material : [m.material];
    for (let t = 0; t < n; t += 3) {
      const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
      a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2); cen.copy(a).add(b).add(c).multiplyScalar(1 / 3);
      let mi = 0; if (g.groups.length) for (const gr of g.groups) if (t >= gr.start && t < gr.start + gr.count) { mi = gr.materialIndex; break; }
      const bkey = subOf(part(cen), cen) + '|' + m.id + '|' + mi; let bk = buckets.get(bkey); if (!bk) buckets.set(bkey, (bk = { sub: bkey.split('|')[0], g, m, mat: mats[mi] || mats[0], tri: [] })); bk.tri.push(i0, i1, i2);
    }
  }
  // joints (pivots) and build each piece: geometry moved so its pivot is at the origin, and a limb piece turned so its length runs along +Y
  const pivots = {}; pivots.head = new THREE.Vector3(0, neckY, 0); pivots.torso = new THREE.Vector3(0, (arm.armL?.sh.y ?? arm.armR?.sh.y ?? 0.8 * H), 0);
  const restLen = {}, axes = {};
  for (const side of ['armL', 'armR']) { const A = arm[side]; if (!A) continue; pivots[side + ':up'] = A.sh; pivots[side + ':lo'] = A.sh.clone().addScaledVector(A.dir, 0.42 * A.L); pivots[side + ':hand'] = A.sh.clone().addScaledVector(A.dir, 0.78 * A.L); restLen[side + ':up'] = 0.42 * A.L; restLen[side + ':lo'] = 0.36 * A.L; restLen[side + ':hand'] = 0.22 * A.L; for (const k of ['up', 'lo', 'hand']) axes[side + ':' + k] = A.dir; }
  for (const side of ['legL', 'legR']) { const Lg = leg[side]; if (!Lg) continue; const ankle = 0.075 * H, knee = (crotch + ankle) / 2, x = Lg.hip.x; pivots[side + ':thigh'] = Lg.hip; pivots[side + ':shin'] = new THREE.Vector3(x, knee, 0); pivots[side + ':foot'] = new THREE.Vector3(x, ankle, 0); restLen[side + ':thigh'] = Lg.hip.y - knee; restLen[side + ':shin'] = knee - ankle; restLen[side + ':foot'] = ankle; for (const k of ['thigh', 'shin', 'foot']) axes[side + ':' + k] = new THREE.Vector3(0, -1, 0); }
  const pieces = {}, count = {};
  for (const bk of buckets.values()) {
    const piv = pivots[bk.sub] || pivots.torso, ax = axes[bk.sub], limb = !!ax && bk.sub.startsWith('arm');
    const q = limb ? new THREE.Quaternion().setFromUnitVectors(ax, Y) : new THREE.Quaternion(), mtx = new THREE.Matrix4().compose(new THREE.Vector3(), q, new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z));
    const g = new THREE.BufferGeometry(), src = bk.g, P = [], N = [], U = [], Cc = [], hasUV = !!src.attributes.uv, hasC = !!src.attributes.color; const v = new THREE.Vector3();
    for (const i of bk.tri) { v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(mtx); P.push(v.x, v.y, v.z); v.fromBufferAttribute(src.attributes.normal, i).transformDirection(mtx); N.push(v.x, v.y, v.z); if (hasUV) U.push(src.attributes.uv.getX(i), src.attributes.uv.getY(i)); if (hasC) Cc.push(src.attributes.color.getX(i), src.attributes.color.getY(i), src.attributes.color.getZ(i)); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); if (hasUV) g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); if (hasC) g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
    const mat = toonOf(bk.mat, bk.m, textures); if (hasC) mat.vertexColors = true; const mesh = new THREE.Mesh(g, mat); mesh.castShadow = true; mesh.frustumCulled = false; (pieces[bk.sub] ||= []).push(mesh); count[bk.sub] = (count[bk.sub] || 0) + bk.tri.length / 3;
  }
  const needed = ['head', 'torso', 'armL:up', 'armR:up', 'armL:lo', 'armR:lo', 'armL:hand', 'armR:hand', 'legL:thigh', 'legR:thigh', 'legL:shin', 'legR:shin'];
  const ok = needed.every((k) => (count[k] || 0) >= 12);
  // a model that could not be cut up sensibly is shown as one piece that moves, leans and bobs with the player
  if (!ok) { const whole = []; const piv = new THREE.Vector3(0, 0, 0); for (const { m, g } of baked) { const mesh = new THREE.Mesh(g, Array.isArray(m.material) ? m.material.map((x) => toonOf(x, m, textures)) : toonOf(m.material, m, textures)); mesh.frustumCulled = false; whole.push(mesh); } void piv; return { ok: false, pieces: { whole }, restLen: {}, H }; }
  return { ok: true, pieces, restLen, H, info: { crotch: +crotch.toFixed(2), neck: +neckY.toFixed(2), shoulderX: +shoulderX.toFixed(2), counts: count } };
}

// ---- an instance of a spec on one scout (or one pair of first-person arms) ------------------------------------------------------------
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _d = new THREE.Vector3();
export class CustomBody {
  constructor(spec) {
    this.spec = spec; this.root = new THREE.Group(); this.nodes = {};
    for (const [k, meshes] of Object.entries(spec.pieces)) { const g = new THREE.Group(); for (const m of meshes) { const c = new THREE.Mesh(m.geometry, m.material); c.castShadow = true; c.frustumCulled = false; g.add(c); } this.root.add(g); this.nodes[k] = g; }
  }
  get ok() { return this.spec.ok; }
  // torso and head follow the scout's own torso and head
  setBody(body, head) {
    if (!this.spec.ok) { const w = this.nodes.whole; w.position.set(0, body.position.y - 0.74, 0); w.quaternion.copy(body.quaternion); return; }
    _v.set(0, 0.24, 0).applyQuaternion(body.quaternion).add(body.position); this.nodes.torso.position.copy(_v); this.nodes.torso.quaternion.copy(body.quaternion);
    _v.set(0, -0.4, 0).applyQuaternion(head.quaternion).add(head.position); this.nodes.head.position.copy(_v); this.nodes.head.quaternion.copy(head.quaternion);
  }
  place(key, P, Q, len) { const n = this.nodes[key]; if (!n) return; n.position.copy(P); n.quaternion.copy(Q); if (len) n.scale.set(1, len / (this.spec.restLen[key] || len), 1); else n.scale.set(1, 1, 1); }
  setArm(i, sh, el, ha) {
    if (!this.spec.ok) return; const n = i ? 'armR' : 'armL';
    _d.copy(el).sub(sh); const l1 = _d.length(); _q.setFromUnitVectors(Y, _d.normalize()); this.place(n + ':up', sh, _q, l1);
    _d.copy(ha).sub(el); const l2 = _d.length(); _q.setFromUnitVectors(Y, _d.normalize()); this.place(n + ':lo', el, _q, l2); this.place(n + ':hand', ha, _q, 0);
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
