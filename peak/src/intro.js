// The start of a run, like in the real game: you board, the flight hits a storm, an engine fails, the lights go red, the masks drop... and everything goes white.
// Then you wake up on the beach next to the wreck (the waking-up part is played by main.js on the real mountain). All of the cabin is one Blender file (plane.glb);
// the seats, masks and cabin are merged by colour so the whole scene is only a handful of draw calls.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toonMat } from './toon.js';
import { mulberry32, clamp, smoothstep } from './rng.js';

let PLANE = null, CAMP = null;
export async function loadPlaneModels() {
  try { const g = await new GLTFLoader().loadAsync(new URL('./assets/plane.glb', import.meta.url).href); g.scene.updateMatrixWorld(true); PLANE = g.scene; }
  catch (e) { console.warn('plane models failed to load, the flight is skipped', e); }
  try { const g = await new GLTFLoader().loadAsync(new URL('./assets/camp.glb', import.meta.url).href); g.scene.updateMatrixWorld(true); CAMP = g.scene; } catch (e) { console.warn('camp models failed to load, using the plain camps', e); }
}
export const campPart = (n) => CAMP?.getObjectByName(n) || null;
// Several parts, each placed ({ obj, x, y, z, ry, s }), baked into one vertex-coloured mesh (one draw call).
export function solidGroup(items) {
  const geos = []; for (const it of items) { const g = solidMesh(it.obj, it.recolor || {}).geometry; _m.compose(_p.set(it.x || 0, it.y || 0, it.z || 0), _q.setFromEuler(_e.set(0, it.ry || 0, 0)), _s.setScalar(it.s || 1)); g.applyMatrix4(_m); geos.push(g); }
  const m = new THREE.Mesh(mergeGeometries(geos, false), toonMat({ vertexColors: true })); m.castShadow = true; m.receiveShadow = true; return m;
}
export const hasPlane = () => !!PLANE;
export const planePart = (n) => PLANE?.getObjectByName(n) || null;
export const wreckModel = () => PLANE?.getObjectByName('wreck') || null;
const part = (n) => PLANE?.getObjectByName(n) || null;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
// Merges every mesh under `obj` (placed by `place(i)` for each of count copies) into one mesh per colour. keepUV keeps texture coordinates (glass).
export function mergeByColour(obj, places, { keepUV = false, mat = null } = {}) {
  const buckets = new Map(), grp = new THREE.Group();
  obj.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  obj.traverse((o) => {
    if (!o.isMesh) return; const c = o.material.color.clone(), key = c.getHex();
    for (const pl of places) {
      const g = o.geometry.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && !(keepUV && k === 'uv')) g.deleteAttribute(k);
      _m.compose(_p.set(pl.x || 0, pl.y || 0, pl.z || 0), _q.setFromEuler(_e.set(0, pl.ry || 0, 0)), _s.setScalar(pl.s || 1)); g.applyMatrix4(_m.clone().multiply(inv).multiply(o.matrixWorld));
      let b = buckets.get(key); if (!b) buckets.set(key, (b = { c, list: [] })); b.list.push(g);
    }
  });
  for (const b of buckets.values()) { const g = mergeGeometries(b.list, false); const m = new THREE.Mesh(g, mat ? mat(b.c) : toonMat({ color: b.c, side: THREE.DoubleSide })); m.frustumCulled = false; grp.add(m); }
  return grp;
}

// One mesh with the colours painted into its vertices (one draw call). `recolor` maps a placeholder colour (hex) to the colour to use instead.
export function solidMesh(obj, recolor = {}) {
  const geos = [], inv = new THREE.Matrix4().copy(obj.matrixWorld).invert(), tmp = new THREE.Color();
  obj.updateWorldMatrix(true, true);
  obj.traverse((o) => {
    if (!o.isMesh) return; const g = o.geometry.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.applyMatrix4(new THREE.Matrix4().copy(inv).multiply(o.matrixWorld));
    let c = o.material.color; const hx = c.getHex(); for (const [from, to] of Object.entries(recolor)) { const f = +from, d = Math.abs((f >> 16) - (hx >> 16)) + Math.abs(((f >> 8) & 255) - ((hx >> 8) & 255)) + Math.abs((f & 255) - (hx & 255)); if (d < 8) { c = tmp.setHex(to); break; } }
    const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); geos.push(g);
  });
  const m = new THREE.Mesh(mergeGeometries(geos, false), toonMat({ vertexColors: true })); m.frustumCulled = false; return m;
}

// ------------------------------------------------------------------------------------------------------------------
const LINES = [
  [0.7, 4.0, 'Good afternoon, and welcome aboard Flight 7 to the island.'],
  [4.3, 7.6, 'We are expecting a little turbulence. Please keep your seat belts fastened.'],
  [8.0, 9.7, 'Uh… folks, please stay calm.'],
  [9.9, 11.1, 'BRACE. BRACE. BRACE.'],
];
const CRASH = 11.25, END = 13.7;      // seconds: the white-out, and the moment the beach takes over

export class Intro {
  constructor(game) {
    this.g = game; this.t = 0; this.done = false; this.skipped = false; this.crashed = false; this.chime = -1; this.line = -1; this.scene = new THREE.Scene();
    this.cam = { x: 0.7, y: 1.28, z: 1.7, yaw: -0.5, pitch: 0.04, roll: 0, fov: 70 };
    this.flash = 0; this.ok = !!PLANE; if (!this.ok) { this.done = true; return; }
    const sc = this.scene, rnd = mulberry32(77);
    sc.background = new THREE.Color(0x15110e); sc.fog = new THREE.Fog(0x15110e, 8, 22);
    this.hemi = new THREE.HemisphereLight(0xfff0dc, 0x6a7a80, 1.6); sc.add(this.hemi);
    this.lamp = new THREE.PointLight(0xffe9c4, 3.2, 11, 1.6); this.lamp.position.set(0, 1.9, 1.6); sc.add(this.lamp);
    this.glow = new THREE.PointLight(0xff3b2a, 0, 9, 1.6); this.glow.position.set(0, 1.9, 0); sc.add(this.glow);
    // shell and windows
    sc.add(mergeByColour(part('cabin'), [{}])); sc.add(mergeByColour(part('cframe'), [{}]));
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff1d0 }); this.lampMat = lampMat; const lm = mergeByColour(part('clamp'), [{}], { mat: (c) => (c.getHex() === 0xff4a3a ? new THREE.MeshBasicMaterial({ color: 0xff3b2a }) : lampMat) }); sc.add(lm);
    this.sky = this._skyTexture(); this.skyMat = new THREE.MeshBasicMaterial({ map: this.sky, fog: false });
    sc.add(mergeByColour(part('cwin'), [{}], { keepUV: true, mat: () => this.skyMat }));
    // seats (2 + aisle + 2), twelve rows; most have a passenger
    const seats = [], heads = [], rows = 12, xs = [-1.24, -0.68, 0.68, 1.24]; this.rowZ = (k) => -6.0 + k * 1.1;
    for (let k = 0; k < rows; k++) for (const x of xs) { seats.push({ x, z: this.rowZ(k) }); if (rnd() < 0.62 && !(k === 7 && x === 0.68)) heads.push({ x, z: this.rowZ(k), hair: rnd(), skin: rnd(), lean: (rnd() - 0.5) * 0.12 }); }
    sc.add(mergeByColour(part('seat'), seats));
    const skins = [0xf0c8a0, 0xd9a273, 0xb57a50, 0x8a5636, 0x6a3f27, 0xe8b894], hairs = [0x2a1d14, 0x5b3a22, 0xc7a15a, 0x1a1a1c, 0x8a8a90, 0x7a3a22];
    const hg = new THREE.SphereGeometry(0.105, 12, 9), cg = new THREE.SphereGeometry(0.112, 12, 8, 0, 6.283, 0, 1.15), bg = new THREE.BoxGeometry(0.4, 0.36, 0.14);
    const hm = new THREE.InstancedMesh(hg, toonMat({ color: 0xffffff }), heads.length), cm = new THREE.InstancedMesh(cg, toonMat({ color: 0xffffff }), heads.length), bm = new THREE.InstancedMesh(bg, toonMat({ color: 0xffffff }), heads.length);
    const col = new THREE.Color(); this.heads = heads;
    heads.forEach((h, i) => { _m.compose(_p.set(h.x + h.lean, 1.48, h.z + 0.07), _q.identity(), _s.set(1, 1.1, 1)); hm.setMatrixAt(i, _m); hm.setColorAt(i, col.setHex(skins[(h.skin * skins.length) | 0]));
      _m.compose(_p.set(h.x + h.lean, 1.51, h.z + 0.085), _q.setFromEuler(_e.set(0.15, 0, 0)), _s.set(1, 1.1, 1)); cm.setMatrixAt(i, _m); cm.setColorAt(i, col.setHex(hairs[(h.hair * hairs.length) | 0]));
      _m.compose(_p.set(h.x, 1.12, h.z + 0.22), _q.identity(), _s.set(1, 1, 1)); bm.setMatrixAt(i, _m); bm.setColorAt(i, col.setHSL(rnd(), 0.35, 0.42)); });
    for (const im of [hm, cm, bm]) { im.frustumCulled = false; sc.add(im); }
    // oxygen masks: two banks (left and right), hidden in the bins until they drop
    this.banks = [-1, 1].map((sx) => { const pl = []; for (let k = 0; k < rows; k++) for (const x of sx < 0 ? [-1.24, -0.68] : [0.68, 1.24]) pl.push({ x, z: this.rowZ(k) + 0.08, y: 1.65, ry: 0 }); const g = mergeByColour(part('mask'), pl); g.position.y = 0.85; g.visible = true; sc.add(g); return g; });
  }
  // a soft, scrolling sky seen through the windows; its tint changes with the flight
  _skyTexture() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#6fa6dc'); gr.addColorStop(0.62, '#cfe4f2'); gr.addColorStop(1, '#f3efe4'); g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
    const r = mulberry32(5); for (let i = 0; i < 46; i++) { const x = r() * 512, y = 120 + r() * 130, w = 30 + r() * 80; for (const dx of [-512, 0, 512]) { const rg = g.createRadialGradient(x + dx, y, 2, x + dx, y, w); rg.addColorStop(0, 'rgba(255,255,255,0.85)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(x + dx - w, y - w, w * 2, w * 2); } }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.3, 0.5); return t;
  }
  skip() { if (this.t < END - 0.3) { this.t = END - 0.3; this.skipped = true; } }
  update(dt) {
    if (!this.ok || this.done) return; const A = this.g.audio; this.t += dt; const t = this.t;
    // the story, as numbers: how rough the air is, how bad it has become, how dark the windows are
    const rough = t < 4 ? 0.1 : t < 8 ? 0.1 + 0.9 * smoothstep(4, 6.5, t) * 0.45 : 0.5 + 0.5 * smoothstep(8, 10, t), bad = smoothstep(8.3, 9.4, t), dark = smoothstep(3.8, 7, t);
    const sh = rough * rough * 0.028, T = t * 19;
    const look = smoothstep(2.0, 3.8, t);                     // first you look out of the window, then down the cabin
    const c = this.cam; c.yaw = -0.5 + look * 0.5 + 0.03 * Math.sin(t * 0.7) + (bad ? Math.sin(t * 2.1) * 0.05 * bad : 0); c.pitch = 0.04 + 0.03 * Math.sin(t * 0.5) - 0.2 * smoothstep(9.2, 11, t);
    c.x = 0.7 + sh * Math.sin(T * 1.3) + 0.01 * Math.sin(t * 0.9); c.y = 1.28 + sh * 1.2 * Math.sin(T * 1.7 + 1) - 0.1 * smoothstep(9.4, 11, t); c.z = 1.7 + sh * 0.5 * Math.sin(T * 0.9);
    c.roll = 0.012 * Math.sin(t * 0.8) + rough * 0.05 * Math.sin(t * 2.3) + 0.36 * bad * Math.sin(t * 1.9 + 0.5) * smoothstep(8.3, 10.5, t);
    // light: warm and steady, then it stutters, then the emergency red
    const flick = t > 5.5 && t < 8.3 ? (Math.sin(t * 31) > 0.82 ? 0.25 : 1) : t >= 8.3 ? (Math.sin(t * 17) > 0.2 ? 0.55 : 0.1) : 1;
    this.lamp.intensity = 3.2 * flick * (1 - 0.35 * bad); this.hemi.intensity = (1.6 - 0.7 * dark * 0.6) * (0.55 + 0.45 * flick); this.hemi.color.setHex(0xfff0dc).lerp(new THREE.Color(0xff6a50), bad); this.lamp.color.setHex(0xffe9c4).lerp(new THREE.Color(0xff5a40), bad);
    this.glow.intensity = 6 * bad * (0.6 + 0.4 * Math.sin(t * 9)); this.lampMat.color.setHex(0xfff1d0).lerp(new THREE.Color(0xff5030), bad).multiplyScalar(flick > 0.5 ? 1 : 0.35);
    // the window: bright sky, then grey storm, lightning, then the orange of a burning engine
    this.sky.offset.x = (this.sky.offset.x + dt * (0.12 + 0.5 * rough)) % 1; const lightning = t > 5 && t < 10 && Math.sin(t * 5.3) * Math.sin(t * 3.1) > 0.93 ? 2.6 : 0;
    this.skyMat.color.setRGB(1 - 0.62 * dark, 1 - 0.58 * dark, 1 - 0.5 * dark).multiplyScalar(1 + lightning).lerp(new THREE.Color(1.0, 0.45, 0.2), bad * (0.5 + 0.35 * Math.sin(t * 11)));
    // masks drop on the bad news
    for (let i = 0; i < 2; i++) { const k = smoothstep(8.5 + i * 0.12, 9.1 + i * 0.12, t); this.banks[i].position.y = 0.85 * (1 - k) + (k > 0 && k < 1 ? 0 : Math.sin(t * 3 + i) * 0.012 * (t > 9.2 ? 1 : 0)); }
    // the spoken lines
    let li = -1; for (let i = 0; i < LINES.length; i++) if (t >= LINES[i][0] && t < LINES[i][1]) li = i;
    if (li !== this.line) { this.line = li; const el = document.getElementById('introcap'); if (el) { el.textContent = li >= 0 ? LINES[li][2] : ''; el.classList.toggle('on', li >= 0); el.classList.toggle('alarm', li === 3); } if (li >= 0 && li < 3) { A.ctx && (A._tone(784, 0.5, 0.07, 'sine'), setTimeout(() => A._tone(622, 0.7, 0.07, 'sine'), 260)); } if (li === 3) A.ctx && A._tone(1200, 0.18, 0.1, 'square'); }
    if (li === 3 && Math.sin(t * 14) > 0.5 && this._beep !== ((t * 2.2) | 0)) { this._beep = (t * 2.2) | 0; A.ctx && A._tone(1200, 0.12, 0.07, 'square'); }
    if (A.rumble) A.rumble.g.gain.value = (0.16 + 0.8 * rough * rough + 0.3 * bad) * (t < CRASH ? 1 : 0);
    // the fade: in from black at the start, out to black at the white-out
    const fade = this.g.hud.el.fade; fade.style.transition = 'none';
    if (t < CRASH) { fade.style.background = '#000'; fade.style.opacity = String(1 - smoothstep(0, 1.5, t)); }
    else {
      if (!this.crashed) { this.crashed = true; this.flash = 1; if (A.ctx) { A._burst(90, 0.5, 1.6, 0.9, 'lowpass'); A._burst(2600, 0.6, 0.6, 0.55, 'bandpass', 0.2); A._tone(52, 1.4, 0.7, 'sine', 0.4); A._tone(3100, 3.2, 0.03, 'sine'); } const cap = document.getElementById('introcap'); if (cap) cap.classList.remove('on', 'alarm'); }
      this.flash = Math.max(0, this.flash - dt * 1.6); fade.style.background = `rgb(${255 * this.flash | 0},${255 * this.flash | 0},${255 * this.flash | 0})`; fade.style.opacity = '1';
    }
    if (t >= END) { this.done = true; if (A.rumble) A.rumble.g.gain.value = 0; }
  }
  dispose() { const cap = document.getElementById('introcap'); if (cap) cap.classList.remove('on', 'alarm'); document.getElementById('introskip')?.classList.remove('on'); this.g.hud.el.fade.style.background = '#000'; this.g.hud.el.fade.style.transition = ''; this.g.audio.rumble && (this.g.audio.rumble.g.gain.value = 0); }
}

// The waking-up shot on the beach, played over the real world: lying on the sand, eyes opening and closing, then standing. Returns the camera offsets.
export function wakePose(t, out) {
  const k = smoothstep(1.7, 3.7, t), lie = 1 - k;
  out.drop = -1.0 * lie;                                  // eye height below standing
  out.roll = 1.25 * lie + 0.05 * Math.sin(t * 2.2) * lie; out.pitch = (0.55 * (1 - smoothstep(0, 1.4, t)) + 0.35 * Math.sin(t * 0.8) * lie) * 1; out.yaw = 0.35 * lie;
  // eyelids: shut, a first blurry look, a blink, then clear
  out.lids = t < 0.4 ? 1 : t < 1.1 ? 1 - 0.55 * smoothstep(0.4, 1.0, t) : t < 1.45 ? 0.45 + 0.5 * smoothstep(1.1, 1.35, t) : t < 2.5 ? 0.95 - 0.8 * smoothstep(1.5, 2.2, t) : 0.15 * (1 - smoothstep(2.5, 3.6, t));
  out.sway = 0.02 * Math.sin(t * 3) * lie; return out;
}
