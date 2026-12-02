// A scout's full body (our own design in the same family as the reference: round head, big ringed eyes, thick sausage limbs).
// Used for teammates, for your own body in the third-person view, and for the lobby. Normally it is posed every frame from a
// few numbers (speed, mode); when it tumbles or passes out it becomes a RAGDOLL: eleven simulated points joined by rods,
// falling under gravity, sliding on the ground and bumping into rocks and trees, going limp like a rag doll.
import * as THREE from 'three';
import { toonMat } from './toon.js';
import { collideProps } from './props.js';
import { buildItemModel, ITEMS, HOLD } from './items.js';
import { Hand } from './hand.js';
import { Tube } from './tube.js';
import { ArmRig, HandProxy, armRigReady } from './armrig.js';
import { CustomBody } from './customchar.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0), V = (x, y, z) => new THREE.Vector3(x, y, z);
export const SKINS = [0xe9682b, 0x2fa6a0, 0xe84f87, 0xe6b82d];
const SHIRTS = [0x2e6fb5, 0xf2efe4, 0x6b4aa8, 0x3f8f4e];
const mat = (c) => toonMat({ color: c });
const _wo = {}, _W1 = new THREE.Vector3(), _W2 = new THREE.Vector3(), _W3 = new THREE.Vector3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _tc = {}, _pc = {};

// The head: a smooth sphere with the face sculpted into it (soft raised brow, eye sockets and cheeks) and a blush painted on as a colour gradient,
// instead of separate lumps stuck on the front, so everything flows into one smooth surface.
const _headGeos = {};
function headGeometry(ws = 44, hs = 32) {
  const key = ws + 'x' + hs; if (_headGeos[key]) return _headGeos[key];
  let g = new THREE.SphereGeometry(0.36, ws, hs); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const p = g.attributes.position, col = new Float32Array(p.count * 3), gs = (d, sg) => Math.exp(-(d * d) / (2 * sg * sg));
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const front = Math.max(0, -z / 0.36), ax = Math.abs(x), r = Math.hypot(x, y, z);
    // raised areas, each a soft gaussian, strongest facing forward
    const eyeB = gs(Math.hypot(ax - 0.14, y - 0.05), 0.105), cheekB = gs(Math.hypot(ax - 0.205, y + 0.085), 0.085), browB = gs(y - 0.19, 0.055) * gs(ax, 0.2), muz = gs(Math.hypot(x, y + 0.115), 0.09);
    const out = (0.012 * eyeB + 0.016 * cheekB + 0.008 * browB + 0.01 * muz) * front * front;
    p.setXYZ(i, x * (1 + out / r), y * (1 + out / r), z * (1 + out / r));
    // blush: the cheeks go a little pinker/darker with a soft edge, and a hint of shade under each eye
    const bl = gs(Math.hypot(ax - 0.215, y + 0.095), 0.075) * front, ue = gs(Math.hypot(ax - 0.14, y - 0.005), 0.07) * front;
    col[i * 3] = 1 - 0.04 * bl - 0.03 * ue; col[i * 3 + 1] = 1 - 0.2 * bl - 0.07 * ue; col[i * 3 + 2] = 1 - 0.16 * bl - 0.06 * ue;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return (_headGeos[key] = g);
}

// The body surface (a capsule of radius .29, cylinder half-length .11) at a front-facing point x,y -> z, so bands, straps and badges can lie on it.
function surfZ(x, y) { const dy = Math.max(0, Math.abs(y) - 0.11), R2 = 0.25 * 0.25 - dy * dy; return -Math.sqrt(Math.max(0, R2 - x * x)); }
// A band that hugs the front of the body (the sash and the pack straps): a grid of points on the surface, centred at cx,cy, tilted by ang, with its edges
// sloping softly into the body so it is a smooth raised strip, not a flat box stuck on.
function bodyBand(cx, cy, ang, halfLen, halfW, lift, color) {
  const nL = 22, nW = 6, pos = [], idx = [], ca = Math.cos(ang), sa = Math.sin(ang);
  for (let i = 0; i <= nL; i++) for (let j = 0; j <= nW; j++) {
    const s = (i / nL * 2 - 1) * halfLen, t = (j / nW * 2 - 1) * halfW, x = cx + s * sa + t * ca, y = cy + s * ca - t * sa, edge = Math.cos(Math.abs(t) / halfW * Math.PI / 2) * Math.min(1, (1 - Math.abs(s) / halfLen) * 8);
    pos.push(x, y, surfZ(x, y) - 0.006 - lift * Math.max(0, edge) ** 0.7);
  }
  for (let i = 0; i < nL; i++) for (let j = 0; j < nW; j++) { const a = i * (nW + 1) + j, b = a + 1, c = a + nW + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return new THREE.Mesh(g, mat(color));
}

// ---- level of detail: the same shape built with fewer segments, shared by every scout ----
const _lowGeos = new Map();
function lowRes(g, f) {
  const p = g.parameters; if (!p) return g; const key = g.type + JSON.stringify(p) + f; if (_lowGeos.has(key)) return _lowGeos.get(key); let o = g; const m = (v, lo) => Math.max(lo, Math.round(v * f));
  if (g.type === 'SphereGeometry') o = new THREE.SphereGeometry(p.radius, m(p.widthSegments, 8), m(p.heightSegments, 5), p.phiStart, p.phiLength, p.thetaStart, p.thetaLength);
  else if (g.type === 'CapsuleGeometry') o = new THREE.CapsuleGeometry(p.radius, p.height ?? p.length, m(p.capSegments, 2), m(p.radialSegments, 8));
  else if (g.type === 'TorusGeometry') o = new THREE.TorusGeometry(p.radius, p.tube, m(p.radialSegments, 4), m(p.tubularSegments, 10), p.arc);
  else if (g.type === 'LatheGeometry') o = new THREE.LatheGeometry(p.points, m(p.segments, 12), p.phiStart, p.phiLength);
  _lowGeos.set(key, o); return o;
}

// One sausage: a capsule between two points with a rounded end.
function seg(r, color, endScale = 1.12, startJoint = false, shoe = false) {
  const g = new THREE.Group(), s = new THREE.Mesh(new THREE.CapsuleGeometry(r, 1, 6, 20), mat(color)); s.rotation.x = Math.PI / 2; const h = new THREE.Group(); h.add(s); g.add(h);
  const end = new THREE.Mesh(new THREE.SphereGeometry(r * endScale, 16, 12), mat(color)); if (shoe) end.scale.set(1, 0.8, 1.45); g.add(end);
  const start = startJoint ? new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat(color)) : null; if (start) g.add(start);
  const sole = shoe ? new THREE.Mesh(new THREE.SphereGeometry(r * endScale, 14, 8), mat(0x2b2521)) : null; if (sole) { sole.scale.set(1.06, 0.3, 1.5); g.add(sole); }
  const sock = shoe ? new THREE.Mesh(new THREE.TorusGeometry(r * 1.0, 0.032, 8, 18), mat(0xf1ead6)) : null; if (sock) { sock.scale.set(1, 1, 1.5); sock.userData.d = 2; h.add(sock); }
  return { g, set(a, b) { if (start) start.position.copy(a); if (shoe) end.position.z = -r * 0.5; const len = Math.max(0.04, a.distanceTo(b)); h.position.copy(a).lerp(b, 0.5); h.quaternion.setFromUnitVectors(Z, _a.copy(b).sub(a).normalize()); s.scale.set(1, len / (1 + 2 * r), 1); end.position.copy(b); if (shoe) { end.position.z -= r * 0.5; sole.position.set(b.x, b.y - r * endScale * 0.62, b.z - r * 0.5); sock.position.z = len * 0.5 - 0.2; } } };
}
// A limb: its own ONE smooth tube through the three joints (shoulder/elbow/wrist or hip/knee/ankle), tapering gradually and bending at the middle joint like a rig;
// it is attached to the body at the shoulder or hip with a rounded end. Legs end in a brown shoe with a sole and a cream sock band.
function limb(r, top, bottom, cut, shoe = false) {
  // `top` colour down to `cut` (a fraction of the limb: the sleeve or the shorts), `bottom` colour after it, with a short soft edge
  const g = new THREE.Group(), tube = new Tube(toonMat({ color: 0xffffff }), 20, 16, 3); g.add(tube.mesh);
  const ct = new THREE.Color(top), cb = new THREE.Color(bottom); tube.setColors((t) => { const k = Math.min(1, Math.max(0, (t - cut) / 0.03)); return [ct.r + (cb.r - ct.r) * k, ct.g + (cb.g - ct.g) * k, ct.b + (cb.b - ct.b) * k]; }); let end = null, sole = null, sock = null; const hand = 1.25;
  if (shoe) {
    end = new THREE.Mesh(new THREE.SphereGeometry(r * hand, 20, 14), mat(0x7a4a2c)); end.scale.set(1, 0.8, 1.45); g.add(end);
    sole = new THREE.Mesh(new THREE.SphereGeometry(r * hand, 14, 8), mat(0x2b2521)); sole.scale.set(1.06, 0.3, 1.5); g.add(sole);
    sock = new THREE.Mesh(new THREE.TorusGeometry(r * 0.96, 0.032, 8, 18), mat(0xf1ead6)); sock.scale.set(1, 1, 1.5); sock.userData.d = 2; g.add(sock);
  }
  const dir = new THREE.Vector3();
  return { g, lod(l) { if (l === this._l) return; this._l = l; l === 0 ? tube.setDetail(20, 16, 3) : l === 1 ? tube.setDetail(10, 10, 2) : tube.setDetail(5, 7, 1); }, set(a, j, b) {
    tube.update(a, j, b, r, r * (shoe ? 0.97 : 0.92), r * (shoe ? 0.92 : 0.8));
    if (shoe) { end.position.copy(b); end.position.z -= r * 0.5; sole.position.set(b.x, b.y - r * hand * 0.62, b.z - r * 0.5); dir.copy(b).sub(j).normalize(); sock.position.copy(j).lerp(b, 0.78); sock.quaternion.setFromUnitVectors(Z, dir); }
  } };
}

// Emotes: name -> duration in seconds. Each is a pose layered over the idle stance (ground only, cancelled by moving).
export const EMOTES = { wave: 2.4, cheer: 2.2, point: 2.3, dance: 5 };
const FOOT_Y = 0.145, TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Ragdoll layout: [name, rest-pose offset from the pelvis]. Rods join them (length = distance in the rest pose).
const P = { head: 0, chest: 1, pelvis: 2, elL: 3, haL: 4, elR: 5, haR: 6, knL: 7, ftL: 8, knR: 9, ftR: 10 };
const REST = [V(0, 0.9, 0), V(0, 0.55, 0), V(0, 0, 0), V(-0.42, 0.52, 0), V(-0.5, 0.2, 0), V(0.42, 0.52, 0), V(0.5, 0.2, 0), V(-0.15, -0.4, 0), V(-0.15, -0.82, 0), V(0.15, -0.4, 0), V(0.15, -0.82, 0)];
const RADIUS = [0.3, 0.26, 0.24, 0.1, 0.12, 0.1, 0.12, 0.12, 0.13, 0.12, 0.13];
const RODS = [[0, 1], [1, 2], [1, 3], [3, 4], [1, 5], [5, 6], [2, 7], [7, 8], [2, 9], [9, 10], [0, 2]].map(([a, b]) => ({ a, b, len: REST[a].distanceTo(REST[b]) }));
// minimum distances keep the body from folding flat or the arms and legs from crossing through each other
const MINS = [[3, 5, 0.55], [7, 9, 0.28], [4, 6, 0.2], [8, 10, 0.2], [8, 2, 0.3], [10, 2, 0.3], [4, 1, 0.22], [6, 1, 0.22], [0, 2, 0.6]];

export class Avatar {
  constructor(index = 0, name = 'Scout') {
    this.root = new THREE.Group(); this.index = index; this.t = Math.random() * 10; this.gait = 0; this.name = name;
    const skin = SKINS[index % 4], shirt = SHIRTS[index % 4], pants = new THREE.Color(shirt).multiplyScalar(0.7).getHex();
    this.body = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 0.22, 9, 32), mat(shirt)); this.body.position.y = 0.74; this.body.scale.set(1, 1, 0.86);       // slimmer than before, like the reference
    this.head = new THREE.Group(); this.head.position.y = 1.46; this.head.scale.setScalar(1.04);       // the reference's head is about 0.36 of the full height; ours was 20% too big
    const skull = new THREE.Mesh(headGeometry(), toonMat({ color: skin, vertexColors: true })); skull.scale.set(1.04, 1, 1); this.head.add(skull);
    for (const x of [-0.14, 0.14]) {
      const ring = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 10), mat(0x1c2a3a)); ring.position.set(x, 0.05, -0.322); ring.scale.set(0.97, 1.06, 0.2);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 10), mat(0xffffff)); eye.position.set(x, 0.05, -0.336); eye.scale.set(1, 1.1, 0.2);
      const pup = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 6), mat(0x1c2a3a)); pup.position.set(x * 0.9, 0.045, -0.349); pup.scale.set(1, 1.1, 0.3); pup.userData.pup = true;
      this.head.add(ring, eye, pup); (this.eyeRefs ||= []).push({ ring, eye, pup, x });
    }
    this.skull = skull; this.skinHex = skin;
    this.brows = [-1, 1].map((s) => { const b = new THREE.Mesh((() => { const gg = new THREE.CapsuleGeometry(0.02, 0.1, 3, 8); gg.rotateZ(Math.PI / 2); gg.scale(1, 1, 0.8); return gg; })(), mat(0x1c2a3a)); b.position.set(s * 0.14, 0.2, -0.335); b.userData.s = s; b.userData.d = 3; this.head.add(b); return b; });
    this.mouth = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 8, 24, Math.PI), mat(0x1c2a3a)); this.mouth.position.set(0, -0.11, -0.335); this.mouth.rotation.z = Math.PI; this.head.add(this.mouth);
    this.hat = this._hat(index); this.head.add(this.hat);
    // neckerchief (a knotted triangle scarf) and the pack straps over the shoulders
    const NECK = [0xf2c230, 0xe53935, 0x2fa6a0, 0xf2efe4][index % 4], neck = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 10, 30), mat(NECK)); neck.rotation.x = Math.PI / 2; neck.position.y = 0.29; neck.scale.set(1, 0.92, 1); this.body.add(neck);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.085, 18, 12), mat(NECK)); knot.position.set(0, 0.185, -0.17); knot.scale.set(1.15, 1.45, 0.55); knot.rotation.x = 0.2; this.body.add(knot);
    for (const sx of [-1, 1]) this.body.add(bodyBand(sx * 0.12, 0.1, sx * 0.07, 0.27, 0.03, 0.012, 0x3b2e24));
    // the fixed badge sash: a cream band across the chest with a disc for each badge earned (up to six)
    this.body.add(bodyBand(0, 0.05, -0.62, 0.27, 0.08, 0.016, 0xe8d9a8));
    this.discs = []; for (let k = 0; k < 6; k++) { const u = (k - 2.5) * 0.095, dx = -Math.sin(0.62) * u, dy = 0.05 + Math.cos(0.62) * u, d = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), mat(new THREE.Color().setHSL((k * 0.17 + 0.02) % 1, 0.75, 0.55).getHex())); d.scale.set(1, 1, 0.34); d.position.set(dx, dy, surfZ(dx, dy) - 0.012); d.visible = false; this.body.add(d); this.discs.push(d); }
    this.sq = 0; this.sqv = 0; this.face = ''; this.eyeY = 1.1; this.ringY = 1.1;
    this.S = { spd: 0, prevSpeed: 0, acc: 0, yr: 0, prevYaw: 0, mode: 'ground', airT: 0, gait: Math.random() * 6, climb: 0, lookT: 1.5, blinkT: 2 + Math.random() * 3, blink: 0, jumpT: 0,
      lean: { x: 0, v: 0 }, hx: { x: 0, v: 0 }, hz: { x: 0, v: 0 }, hy: { x: 0, v: 0 }, px: { x: 0, v: 0 }, py: { x: 0, v: 0 }, look: { y: 0, p: 0 }, eye: { x: 0, y: 0, tx: 0, ty: 0, t: 1 }, ht: { x: 0, v: 0 }, hs: { x: 0, v: 0 }, hb: { x: 0, v: 0 }, fy: [0, 0], pel: 0, stride: 0.3, duty: 0.6, emW: 0, hw: 0, use: 0, kick: 0, cvu: 0, cvr: 0, cprev: null,
      cw: { ok: false, n: V(0, 0, 1), u: V(0, 1, 0), r: V(1, 0, 0), wd: 0.3, a: [V(0, 0, 0), V(0, 0, 0)], from: [V(0, 0, 0), V(0, 0, 0)], hw: [V(0, 0, 0), V(0, 0, 0)], fl: [1, 1], has: [false, false], fa: [V(0, 0, 0), V(0, 0, 0)], ff: [V(0, 0, 0), V(0, 0, 0)], fw: [V(0, 0, 0), V(0, 0, 0)], ffl: [1, 1], fhas: [false, false] } };
    this.heldId = ''; this.heldGroup = new THREE.Group(); this.root.add(this.heldGroup); this.heldGroup.visible = false; this.wallFn = null; this.useP = 0;
    this.G = { by: 0.74, hy: 1.46, hipY: 0.46, shX: 0.2, hipX: 0.13, a1: 0.29, a2: 0.29, l1: 0.25, l2: 0.25 }; this.G0 = { ...this.G }; this.T = { armK: 1, legK: 1, profile: 'scout' };     // body heights and limb lengths: the scout's own, or a custom model's
    this.emote = ''; this.emT = 0; this._em = ''; this.groundFn = null; this.mb = [1, 1]; this.pupY = 0.045;
    this.J = { hand: [V(0, 0, 0), V(0, 0, 0)], foot: [V(0, 0, 0), V(0, 0, 0)], elbow: [V(0, 0, 0), V(0, 0, 0)], knee: [V(0, 0, 0), V(0, 0, 0)], sh: [V(0, 0, 0), V(0, 0, 0)], hip: [V(0, 0, 0), V(0, 0, 0)] };
    if (armRigReady('a')) { this.armRig = new ArmRig('a', skin, shirt); this.arms = this.armRig.sides; this.hands = [new HandProxy(), new HandProxy()]; this.root.add(this.armRig.root); }      // the Blender-made rigged arms
    else { this.arms = [limb(0.105, shirt, skin, 0.3), limb(0.105, shirt, skin, 0.3)]; this.hands = [new Hand(skin, -1, true), new Hand(skin, 1, true)]; } for (const h of this.hands) h.group.scale.setScalar(1.05); this.legs = [limb(0.12, pants, skin, 0.5, true), limb(0.12, pants, skin, 0.5, true)];
    this.pack = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.48, 0.2, 5, 0.07), mat(0xd9692e)); this.pack.position.set(0, 0.85, 0.25);
    this.root.add(this.body, this.head, this.pack, ...this.arms.map((a) => a.g), ...this.hands.map((h) => h.group), ...this.legs.map((l) => l.g));
    this.label = this._label(name); this.label.position.y = 2.05; this.root.add(this.label);
    this.ragdoll = null; this.torsoQ = new THREE.Quaternion(); this.headQ = new THREE.Quaternion();
    // level-of-detail registry: every primitive gets a medium and a coarse copy; detail parts (fingers, socks, brows...) switch off with distance
    this.lod = 0; this._lodM = [];
    this.root.traverse((o) => { if (!o.isMesh || !o.geometry) return; const g = o.geometry; let l1, l2;
      if (o === this.skull) { l1 = headGeometry(28, 20); l2 = headGeometry(16, 12); } else if (['SphereGeometry', 'CapsuleGeometry', 'TorusGeometry', 'LatheGeometry'].includes(g.type)) { l1 = lowRes(g, 0.55); l2 = lowRes(g, 0.35); } else return;
      this._lodM.push({ o, lo: [g, l1, l2], d: o.userData.d || 0 }); });
  }
  // Four hat styles (one per scout): scout hat with a brim, cap with a visor, beanie with a pompom, bucket hat.
  _hat(index) {
    const col = [0x6fae3a, 0xd9c8a0, 0xc43a4c, 0x5a7ad0][index % 4], shade = new THREE.Color(col).multiplyScalar(0.78).getHex(), k = index % 4, g = new THREE.Group(); g.position.y = 0.06;
    // a rim with a rounded edge: a lathe of a small half-circle profile (smooth, never a flat disc)
    const rim = (rIn, rOut, y0, y1, th, phi = 6.2832, ps = 0) => { const pts = [new THREE.Vector2(rIn, y0 + th / 2)], n = 10; pts.push(new THREE.Vector2(rOut - th / 2, y1 + th / 2)); for (let i = 0; i <= n; i++) { const a = Math.PI / 2 - Math.PI * i / n; pts.push(new THREE.Vector2(rOut - th / 2 + Math.cos(a) * th / 2, y1 + Math.sin(a) * th / 2)); } pts.push(new THREE.Vector2(rIn, y0 - th / 2)); return new THREE.LatheGeometry(pts, 40, ps, phi); };
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.38, 36, 12, 0, 6.283, 0, k === 2 ? 1.25 : 1.05), mat(col)); dome.scale.set(1.03, k === 2 ? 1.12 : 1, 1.03); g.add(dome);
    if (k === 0) { const brim = new THREE.Mesh(rim(0.3, 0.52, 0.2, 0.2, 0.045), mat(shade)); g.add(brim); const band = new THREE.Mesh(new THREE.TorusGeometry(0.312, 0.028, 8, 40), mat(0x3b2e24)); band.rotation.x = Math.PI / 2; band.position.y = 0.232; g.add(band); }
    if (k === 1) { const vis = new THREE.Mesh(rim(0.26, 0.48, 0.2, 0.2, 0.045, Math.PI, Math.PI / 2), toonMat({ color: shade, side: THREE.DoubleSide })); g.add(vis); const bt = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 10), mat(shade)); bt.position.y = 0.38; g.add(bt); }
    if (k === 2) { const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.06, 10, 36), mat(shade)); cuff.rotation.x = Math.PI / 2; cuff.position.y = 0.2; g.add(cuff); const pom = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), mat(0xf1ead6)); pom.position.y = 0.46; g.add(pom); this.pom = pom; }
    if (k === 3) { const pts = [[0.3, 0.215], [0.4, 0.17], [0.48, 0.12], [0.525, 0.09], [0.535, 0.065], [0.52, 0.05], [0.48, 0.065], [0.4, 0.115], [0.3, 0.16]].map(([x, y]) => new THREE.Vector2(x, y)); const brim = new THREE.Mesh(new THREE.LatheGeometry(pts, 48), toonMat({ color: shade, side: THREE.DoubleSide })); g.add(brim); }
    return g;
  }
  _label(text) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const g = cv.getContext('2d'); g.scale(2, 2); g.font = "400 34px 'Darumadrop One', sans-serif"; g.textAlign = 'center'; g.lineWidth = 8; g.strokeStyle = '#18200f'; g.fillStyle = '#efe7cf'; g.strokeText(text, 128, 42); g.fillText(text, 128, 42);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, fog: false })); s.scale.set(1.3, 0.33, 1); s.renderOrder = 20; return s;
  }

  // ---- expression -----------------------------------------------------------------------------------------------------
  // state: '' (happy) | strain (out of breath) | drowsy | sick | out (passed out) | scream (falling)
  setFace(state) {
    if (state === this.face) return; this.face = state;
    const E = { happy: [1.1, 1.1, 0.045, 1.55, 1.7, Math.PI], sad: [0.9, 1.0, 0.0, 1.0, 1.0, Math.PI * 2], surprised: [1.4, 1.5, 0.05, 0.9, 1.9, Math.PI], determined: [0.7, 0.8, 0.04, 1.2, 0.7, Math.PI], '': [1.1, 1.1, 0.045, 1, 1, Math.PI], strain: [0.5, 0.6, 0.03, 1.6, 0.45, Math.PI * 2], drowsy: [0.5, 0.55, -0.02, 0.8, 0.8, Math.PI], sick: [0.9, 0.95, 0.02, 1.5, 0.7, Math.PI * 2], out: [0.08, 0.1, 0.05, 0.9, 0.9, Math.PI * 2], scream: [1.4, 1.5, 0.05, 1.3, 2.0, Math.PI] }[state] || [1.1, 1.1, 0.045, 1, 1, Math.PI];
    this.eyeY = E[0]; this.ringY = E[1];
    for (const r of this.eyeRefs) { r.eye.scale.set(1, E[0], 0.2); r.ring.scale.set(0.97, E[1] * 0.96, 0.2); r.pup.position.y = E[2]; r.pup.scale.set(1, state === 'scream' ? 0.7 : 1.1, 0.3); r.pup.visible = state !== 'out'; }
    this.mouth.scale.set(E[3], E[4], 1); this.mouth.rotation.z = E[5]; this.mb = [E[3], E[4]]; this.pupY = E[2];
    const BR = { happy: [0.23, 0.12], sad: [0.17, -0.4], surprised: [0.28, 0], determined: [0.17, 0.5], '': [0.2, 0], strain: [0.15, 0.5], drowsy: [0.14, -0.25], sick: [0.17, -0.45], out: [0.18, 0], scream: [0.27, -0.3] }[state] || [0.2, 0];   // [height, tilt]: angry-strained, droopy, worried, raised
    for (const b of this.brows) { b.position.y = BR[0]; b.rotation.z = b.userData.s * BR[1]; } this.skull.material.color.setHex(state === 'sick' ? 0x9bbf55 : this.skinHex);
  }
  // Start an emote (only while standing still on the ground). Returns whether it started.
  play(name) { if (!EMOTES[name] || this.ragdoll || this.S.mode !== 'ground' || this.S.spd > 1) return false; this.emote = this._em = name; this.emT = 0; return true; }
  stopEmote() { this.emote = ''; }
  // What this scout holds (an item id, or '' for nothing). The model is rebuilt only when it changes.
  setHeld(id) {
    id = ITEMS[id] ? id : ''; if (id === this.heldId) return; this.heldId = id; this.heldGroup.clear();
    if (id) { const m = buildItemModel(id, 0), pv = new THREE.Group(); pv.add(m); this.heldGroup.add(pv); this._hm = pv; }
  }
  kick() { /* no invented use animation */ }     // a thrust forward when they fix a rope or hammer in a piton
  // wall-frame, reach logic and anchor plumbing for the climbing pose (see pose)
  _wallFrame(dt) {
    const cw = this.S.cw, rp = this.root.position;
    if (!this.wallFn || !this.wallFn(rp.x, rp.y + 1.05, rp.z, 1.3, _wo)) { cw.ok = false; return false; }
    _W1.set(_wo.nx, _wo.ny, _wo.nz); if (!cw.ok) cw.n.copy(_W1); else cw.n.lerp(_W1, Math.min(1, dt * 12)).normalize(); cw.ok = true; cw.wd = _wo.dist;
    const hn = Math.hypot(cw.n.x, cw.n.z);
    if (hn > 0.35) { let dy = Math.atan2(cw.n.x, cw.n.z) - this.root.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.root.rotation.y += dy * Math.min(1, dt * 10); }
    cw.u.set(0, 1, 0).addScaledVector(cw.n, -cw.n.y); if (cw.u.lengthSq() < 0.02) cw.u.set(0, 0, -1); cw.u.normalize(); cw.r.crossVectors(cw.u, cw.n).normalize();
    return true;
  }
  // Orient and curl hand i: grips the wall when climbing, wraps the item when carrying, hangs loose otherwise.
  _hand(i, dt, onWall, climbing, air, vy, two) {
    const S = this.S, J = this.J, side = i ? 1 : -1, h = this.hands[i], cw = S.cw, y = this.root.rotation.y, c = Math.cos(y), s = Math.sin(y);
    const dirL = (v, out) => out.set(v.x * c - v.z * s, v.y, v.x * s + v.z * c);   // world direction -> this body's space
    const fd = _a.copy(J.hand[i]).sub(J.elbow[i]).normalize(); let finger = _W1, palm = _W2, curl = 0.35;
    if (onWall) { dirL(cw.u, finger); dirL(cw.n, palm).multiplyScalar(-1); curl = cw.fl[i] >= 1 ? 0.92 : 0.2; }
    else if (climbing) { finger.set(0, 1, -0.2); palm.set(0, 0, -1); curl = 0.7; }
    else if (S.hw > 0.3) {
      const eat = S.use > 0.3 && this.heldId && (ITEMS[this.heldId].kind === 'food' || ITEMS[this.heldId].kind === 'drink');
      finger.set(0, eat && i === 1 ? 0.7 : 0.1, -1).addScaledVector(fd, 0.4).normalize(); palm.set(-side, eat && i === 1 ? 0.6 : -0.15, 0);
      curl = two ? 0.62 : i === 1 ? 0.82 : 0.5;
    } else if (air) { finger.copy(fd); palm.set(-side * 0.3, -1, 0.3); curl = vy < -3 ? 0.05 : 0.3; }
    else { finger.copy(fd).add(_b.set(0, -0.15, -0.1)).normalize(); palm.set(-side, -0.25, 0.25); curl = 0.34 + Math.sin(this.t * 1.3 + i) * 0.03 + Math.min(1, S.spd / 6) * 0.2; }
    S.curl ||= [0.3, 0.3]; this.arms[i].commit && (this._commitI = i); S.spr ||= [0, 0]; S.spr[i] += (((air && !(S.hw > 0.3)) ? 1 : 0) - S.spr[i]) * Math.min(1, dt * 12); h.setSpread(S.spr[i]); S.curl[i] += (curl - S.curl[i]) * Math.min(1, dt * 14); h.setCurl(S.curl[i]); h.orient(finger, palm); if (this.cb) { this.cb.orientHand(i, finger, palm); this.cb.curlHand(i, S.curl[i], S.spr[i]); } h.group.position.copy(J.hand[i]); if (this.arms[i].commit) this.arms[i].commit(h);
  }
  _l2w(l, out) { const rp = this.root.position, y = this.root.rotation.y, c = Math.cos(y), s = Math.sin(y); return out.set(rp.x + l.x * c + l.z * s, rp.y + l.y, rp.z - l.x * s + l.z * c); }
  _w2l(w, out) { const rp = this.root.position, y = this.root.rotation.y, c = Math.cos(y), s = Math.sin(y), dx = w.x - rp.x, dz = w.z - rp.z; return out.set(dx * c - dz * s, w.y - rp.y, dx * s + dz * c); }
  _holdPoint(h, lat, out) {     // a point on the wall around (chest + up*h + right*lat), or in front of it if there is no wall there
    const cw = this.S.cw, rp = this.root.position; _W3.set(rp.x, rp.y + 1.05, rp.z).addScaledVector(cw.u, h).addScaledVector(cw.r, lat);
    if (this.wallFn(_W3.x, _W3.y, _W3.z, 1.0, _wo)) return out.set(_wo.x + _wo.nx * 0.03, _wo.y + _wo.ny * 0.03, _wo.z + _wo.nz * 0.03);
    return out.copy(_W3).addScaledVector(cw.n, -0.4);
  }
  // 0 = full detail (close), 1 = medium (fewer segments, no fingers), 2 = coarse (far: also no socks, brows or cuffs)
  setLOD(l) {
    if (l === this.lod) return; this.lod = l;
    for (const m of this._lodM) { m.o.geometry = m.lo[l]; if (m.d) m.o.visible = m.d === 3 ? l < 2 : l < m.d; }
    for (const h of this.hands) h.setLOD(l); for (const l2 of this.arms) l2.lod(l); for (const l2 of this.legs) l2.lod(l);
  }
  // Wear a custom model (a spec from customchar.js), or pass null to go back to the default scout. The default body is hidden; the model's pieces follow the scout's own joints.
  setCustom(spec) {
    if (this.cb) { this.root.remove(this.cb.root); this.cb = null; }
    const defaults = [this.body, this.head, this.pack, ...this.arms.map((a) => a.g), ...this.hands.map((h) => h.group), ...this.legs.map((l) => l.g)]; if (this.armRig) defaults.push(this.armRig.root);
    for (const d of defaults) d.visible = !spec;
    this.T = { armK: 1, legK: 1, profile: 'scout' };
    if (spec && spec.ok) {          // animation tunes itself to the model: stride, arm swing, reach and wall holds all scale with its own limb lengths
      const r = spec.rig, g0 = this.G0, ak = clamp((r.a1 + r.a2) / (g0.a1 + g0.a2), 0.5, 1.7), lk = clamp((r.l1 + r.l2) / (g0.l1 + g0.l2), 0.5, 1.7);
      this.T = { armK: ak, legK: lk, profile: spec.profile || 'generic' };
    }
    this.G = spec && spec.ok ? { by: spec.rig.shoulderY - 0.24, hy: spec.rig.neckY + 0.4, hipY: spec.rig.hipY, shX: spec.rig.shoulderX, hipX: spec.rig.hipX, a1: spec.rig.a1, a2: spec.rig.a2, l1: spec.rig.l1, l2: spec.rig.l2 } : { ...this.G0 };      // the model's own limb lengths and heights: nothing is stretched
    if (!spec) return;
    this.cb = new CustomBody(spec); this.root.add(this.cb.root);
    const wrap = (list, fn) => list.forEach((l, i) => { if (!l._o) l._o = l.set; l.set = (a, b, c) => { l._o(a, b, c); this.cb && this.cb[fn](i, a, b, c); }; });
    wrap(this.arms, 'setArm'); wrap(this.legs, 'setLeg'); this.cb.setBody(this.body, this.head);
  }
  setBadges(n) { for (let k = 0; k < this.discs.length; k++) this.discs[k].visible = k < n; }
  land(strength) { this.sq = Math.max(this.sq, Math.min(1, strength)); this.sqv = 0; }    // squash on landing, then it springs back
  _squash(dt) {
    this.sqv += (-this.sq * 190 - this.sqv * 13) * dt; this.sq += this.sqv * dt;
    this.root.scale.set(1 + this.sq * 0.35, 1 - this.sq * 0.55, 1 + this.sq * 0.35);
  }
  setLabel(text) { if (text === this._lt) return; this._lt = text; const cv = this.label.material.map.image, g = cv.getContext('2d'); g.clearRect(0, 0, 256, 64); g.font = "400 34px 'Darumadrop One', sans-serif"; g.textAlign = 'center'; g.lineWidth = 8; g.strokeStyle = '#18200f'; g.fillStyle = '#efe7cf'; g.strokeText(text, 128, 42); g.fillText(text, 128, 42); this.label.material.map.needsUpdate = true; }

  // ---- animation -----------------------------------------------------------------------------------------------------
  // Everything here is procedural: a gait cycle with weight, springs for the parts that should lag and bounce (head, pack),
  // two-bone IK so hands and feet reach their targets with the limb always joined, and separate poses for each way of moving.
  // mode: ground | air | climb (rope and mantle too).  speed: m/s (3D when climbing).  vy: vertical speed.
  pose(dt, speed, mode, vy = 0) {
    if (this.ragdoll) this.endRagdoll();
    dt = Math.min(Math.max(dt, 1e-4), 1 / 20); const S = this.S; this.t += dt; this._squash(dt);
    const k10 = Math.min(1, dt * 10), k8 = Math.min(1, dt * 8);
    S.spd += (speed - S.spd) * k10; S.acc += (((speed - S.prevSpeed) / dt) - S.acc) * k8; S.prevSpeed = speed;
    const yaw = this.root.rotation.y; let dyw = Math.atan2(Math.sin(yaw - S.prevYaw), Math.cos(yaw - S.prevYaw)); S.prevYaw = yaw; if (mode === 'climb' || S.mode === 'climb') dyw = 0; S.yr += ((dyw / dt) - S.yr) * k8;
    // transitions: pushing off stretches the body; touching down squashes it and bends the knees
    if (S.mode !== 'air' && mode === 'air' && vy > 2) { this.sq = -0.32; this.sqv = 0; S.jumpT = 0.35; S.hx.v += 5; S.py.v += 4; }
    if (S.mode === 'air' && mode !== 'air') { if (S.airT > 0.22) this.land(Math.min(1, S.airT * 0.8)); S.hx.v -= 7 * Math.min(1, S.airT); S.py.v -= 6 * Math.min(1, S.airT); }
    S.airT = mode === 'air' ? S.airT + dt : 0; S.jumpT = Math.max(0, S.jumpT - dt); S.mode = mode;
    const sp = (s, target, k, c) => { s.v += ((target - s.x) * k - s.v * c) * dt; s.x += s.v * dt; };
    const wall = mode === 'climb' && this._wallFrame(dt);
    if (wall) { const cw = S.cw, rp = this.root.position; if (S.cprev) { const dx = rp.x - S.cprev.x, dy = rp.y - S.cprev.y, dz = rp.z - S.cprev.z; S.cvu += ((dx * cw.u.x + dy * cw.u.y + dz * cw.u.z) / dt - S.cvu) * k8; S.cvr += ((dx * cw.r.x + dy * cw.r.y + dz * cw.r.z) / dt - S.cvr) * k8; } (S.cprev ||= V(0, 0, 0)).copy(rp); }
    else { S.cprev = null; S.cw.has[0] = S.cw.has[1] = S.cw.fhas[0] = S.cw.fhas[1] = false; S.cvu = S.cvr = 0; }
    const hid = this.heldId, ho = hid ? (HOLD[hid] || HOLD._) : this._ho || HOLD._, two = true, kindNow = hid ? ITEMS[hid].kind : '';
    if (hid) this._ho = ho;
    S.hw += (((hid && mode !== 'climb') ? 1 : 0) - S.hw) * Math.min(1, dt * 9); S.kick = Math.max(0, S.kick - dt / 0.38); S.use = 0;
    const moveK = Math.min(1.6, S.spd / 4.3), moving = Math.min(1, Math.max(0, (S.spd - 0.25) / 0.9)), run = Math.min(1, Math.max(0, (S.spd - 5) / 3));
    const climbing = mode === 'climb', air = mode === 'air';
    // stride length and stance fraction grow with speed; the cycle runs at exactly the rate that keeps a planted foot still on the ground
    S.stride = clamp(0.17 + 0.065 * S.spd, 0.22, 0.52) * this.T.legK; S.duty = clamp(0.7 - 0.07 * S.spd, 0.36, 0.65);
    if (!climbing && !air) S.gait += dt * Math.min(26, Math.max(1.2, TAU * S.duty * S.spd / S.stride));
    // emote bookkeeping: cancelled when you move, jump or climb, and fades in and out smoothly
    if (this.emote && (climbing || air || S.spd > 1.2 || (this.emT += dt) > EMOTES[this.emote])) this.emote = '';
    S.emW += ((this.emote ? 1 : 0) - S.emW) * Math.min(1, dt * 11); if (S.emW < 0.004 && !this.emote) S.emW = 0;
    const emW = S.emW, eT = this.emT, en = this._em, EM = { hop: 0, rz: 0, ry: 0, hz: 0, hx: 0, hy: 0, mouth: 0 };
    if (emW > 0) {
      if (en === 'wave') { EM.rz = Math.sin(eT * 3) * 0.04; EM.hz = 0.12 + Math.sin(eT * 5) * 0.05; EM.mouth = 0.3; }
      else if (en === 'cheer') { EM.hop = Math.max(0, Math.sin(eT * 8)) * 0.12; EM.rz = Math.sin(eT * 8) * 0.05; EM.hx = -0.3; EM.mouth = 1; }
      else if (en === 'point') { EM.ry = -0.3; EM.hy = 0.22; EM.mouth = 0.2; }
      else if (en === 'dance') { EM.hop = Math.abs(Math.sin(eT * 7)) * 0.06; EM.ry = Math.sin(eT * 3.5) * 0.4; EM.rz = Math.sin(eT * 7) * 0.12; EM.hz = Math.sin(eT * 7) * 0.2; EM.hx = Math.abs(Math.sin(eT * 7)) * 0.2 - 0.05; EM.mouth = 0.8; }
      for (const k in EM) EM[k] *= emW;
    }
    const g = S.gait, sg = Math.sin(g), cg = Math.cos(g);
    // ---- torso: lean into the motion, twist against the legs, sway side to side, breathe
    const leanT = Math.max(-0.2, Math.min(0.4, S.spd / 8 * 0.2 + run * 0.1 + S.acc * 0.011));
    sp(S.lean, climbing ? 0.12 : air ? (vy > 0 ? -0.12 : 0.1) : leanT, 90, 12);
    const breath = Math.sin(this.t * 2.3) * 0.012 * (1 - moving), crouch = Math.max(0, this.sq) * 0.13 + (S.jumpT > 0 ? 0.05 : 0) * (air ? 0 : 1);
    const bob = air || climbing ? 0 : Math.cos(2 * g) * 0.016 * moveK * Math.max(0, 1 - run * 2.5);        // walking bobs a little; running does not move up and down at all, like the real game
    let bx = 0, bz = 0, by = 0, bry = 0;
    if (!climbing && !air) { bry = sg * 0.09 * moveK; bz = sg * 0.03 * moveK - S.yr * 0.025; bx = sg * 0.025 * moveK + Math.sin(this.t * 0.7) * 0.012 * (1 - moving); }
    // pelvis follows the ground under the feet (sinks to reach a lower foot on a slope)
    S.pel += (Math.min(0, S.fy[0], S.fy[1]) * 0.75 - S.pel) * Math.min(1, dt * 14); const pel = air || climbing ? 0 : S.pel;
    bry += EM.ry; bz += EM.rz;
    this.body.rotation.set(S.lean.x, bry, bz, 'YXZ');
    this.body.position.set(bx, this.G.by + bob - crouch + breath + EM.hop + pel, 0);
    this.body.scale.set(1 + breath * 1.5, 1 - breath * 1.5, 0.86);
    // ---- head: counter-rotates to stay level, lags behind with a spring, looks around when idle, blinks
    S.lookT -= dt; if (S.lookT < 0) { S.lookT = 1.6 + Math.random() * 3; const idle = moving < 0.3 && !air && !climbing; S.look.y = idle ? (Math.random() - 0.5) * 1.2 : 0; S.look.p = idle ? (Math.random() - 0.5) * 0.3 : 0; }
    sp(S.hy, S.look.y - bry * 0.9 + EM.hy + clamp(S.yr * 0.07, -0.35, 0.35), 50, 9); sp(S.hz, -bz * 0.9 + EM.hz, 90, 7); sp(S.hx, -S.lean.x * 0.7 + S.look.p + EM.hx + (climbing ? 0.45 : 0) + (air && vy > 0 ? -0.2 : 0), 85, 7);
    this.head.rotation.set(S.hx.x, S.hy.x, S.hz.x + Math.sin(S.gait * 0.5 + 1) * 0.03 * moveK, 'YXZ');
    this.head.position.set(bx * 1.3, this.G.hy + bob * 1.4 - crouch * 0.9 + breath * 2.4 + S.py.x * 0.35 + EM.hop + pel, 0);
    // the eyes dart around (saccades) and get ahead of the head when it turns; the mouth opens when running, cheering or dancing
    S.eye.t -= dt; if (S.eye.t < 0) { const idle = moving < 0.3; S.eye.t = 0.5 + Math.random() * (idle ? 2.2 : 1.2); S.eye.tx = (Math.random() - 0.5) * (idle ? 1.6 : 0.6); S.eye.ty = (Math.random() - 0.5) * 0.8 + (climbing ? 0.6 : 0); }
    const ek = Math.min(1, dt * 28); S.eye.x += (clamp(S.eye.tx + (S.look.y - S.hy.x) * 1.6, -1, 1) - S.eye.x) * ek; S.eye.y += (S.eye.ty - S.eye.y) * ek;
    if (this.face !== 'out') for (const r of this.eyeRefs) { r.pup.position.x = r.x * 0.9 + S.eye.x * 0.03; r.pup.position.y = this.pupY + S.eye.y * 0.025; }
    if (this.face === '' || this.face === 'strain') { const open = Math.max(run * (0.5 + 0.5 * Math.cos(2 * S.gait + 0.7)), EM.mouth, air && vy < -4 ? 0.7 : 0); this.mouth.scale.set(this.mb[0] * (1 + 0.3 * open), this.mb[1] * (1 + 1.1 * open), 1); }
    // hat: springs on its own so it lags and flaps when the head moves, and lifts in a fall
    sp(S.ht, clamp(-S.acc * 0.012 - (air ? vy * 0.02 : 0) - S.hx.v * 0.02, -0.28, 0.28), 140, 7); sp(S.hs, clamp(S.hz.v * 0.04 - S.yr * 0.02, -0.4, 0.4), 140, 7); sp(S.hb, clamp(-S.py.v * 0.01 + (air ? Math.max(0, -vy) * 0.002 : 0), -0.03, 0.03), 200, 9);
    this.hat.rotation.set(S.ht.x, 0, S.hs.x); this.hat.position.y = 0.06 + S.hb.x; if (this.pom) { this.pom.position.x = Math.sin(this.t * 3 + 1) * 0.01 + S.hs.x * 0.2; this.pom.position.y = 0.46 + S.hb.x * 2; }
    S.blinkT -= dt; if (S.blinkT < 0) { S.blink = 1; S.blinkT = 2 + Math.random() * 3.5; } S.blink = Math.max(0, S.blink - dt / 0.16);
    const bl = (this.face === '' || this.face === 'drowsy' || this.face === 'happy' || this.face === 'sad' || this.face === 'determined') ? 1 - Math.sin(S.blink * Math.PI) * 0.92 : 1; for (const r of this.eyeRefs) { r.eye.scale.y = this.eyeY * bl; r.ring.scale.y = this.ringY * Math.max(bl, 0.25); }
    // ---- backpack: swings and bounces on a spring
    sp(S.px, S.lean.x * 0.6 + bz * 0.5, 70, 6); sp(S.py, bob * 1.2 + (S.jumpT > 0 ? 0.04 : 0), 100, 5);
    this.pack.position.set(bx, 0.82 + S.py.x * 0.8 - crouch, 0.28 + Math.sin(S.px.x) * 0.08); this.pack.rotation.set(S.px.x * 0.8, bry * 0.5, bz * 0.6); this.label.position.set(0, 2.3, 0);
    // ---- limb anchors follow the torso so arms stay attached when it leans and twists
    const q = new THREE.Quaternion().setFromEuler(this.body.rotation), J = this.J;
    for (let i = 0; i < 2; i++) { const side = i ? 1 : -1;
      J.sh[i].set(side * this.G.shX, 0.24, 0).applyQuaternion(q).add(this.body.position); J.hip[i].set(side * this.G.hipX, this.G.hipY - crouch + bob * 0.8 + EM.hop + pel, 0);
      const phL = g + (i ? Math.PI : 0), phA = g + (i ? 0 : Math.PI), sL = Math.sin(phL), cL = Math.cos(phL), sA = Math.sin(phA), cA = Math.cos(phA);
      let hand, foot, hp = V(side * 0.9, -0.2, -0.3), kp = V(side * 0.35, 0.1, -1);
      if (climbing && wall) {
        const cw = S.cw, hipW = this._l2w(J.hip[i], _W1).clone(), shW = this._l2w(J.sh[i], _W2).clone();
        // hands: pinned to real points on the wall; they take turns reaching for the next hold in the direction of travel
        if (!cw.has[i]) { this._holdPoint((0.55 + i * 0.28) * this.T.armK, side * 0.24, cw.a[i]); cw.from[i].copy(cw.a[i]); cw.hw[i].copy(cw.a[i]); cw.fl[i] = 1; cw.has[i] = true; }
        else if (cw.fl[i] >= 1) {
          const aK = this.T.armK, rel = _a.copy(cw.a[i]).sub(shW), uu = rel.dot(cw.u), lat = rel.dot(cw.r), dist = rel.length(), moving = Math.abs(S.cvu) > 0.1 || Math.abs(S.cvr) > 0.1;
          if (((uu < 0.1 * aK && S.cvu > -0.05) || (uu > 0.62 * aK && S.cvu < -0.05) || dist > 0.8 * aK || (Math.abs(lat - side * 0.25) > 0.55 && Math.abs(S.cvr) > 0.1)) && cw.fl[1 - i] >= 1 && (moving || dist > 0.8 * aK)) {
            cw.from[i].copy(cw.hw[i]); this._holdPoint((S.cvu < -0.05 ? 0.3 : 0.7) * aK, side * 0.24 + clamp(S.cvr * 0.15, -0.3, 0.3), cw.a[i]); cw.fl[i] = 0;
          }
        }
        cw.fl[i] = Math.min(1, cw.fl[i] + dt / 0.2); { const k = cw.fl[i], ek = k * k * (3 - 2 * k); cw.hw[i].lerpVectors(cw.from[i], cw.a[i], ek).addScaledVector(cw.u, Math.sin(k * Math.PI) * 0.14); }
        hand = this._w2l(cw.hw[i], V(0, 0, 0)); hp.set(side * 0.9, -0.45, 0.25);
        // feet: planted on the wall too; one steps up when the leg is stretched
        if (!cw.fhas[i]) { this._holdPoint(-0.75 * this.T.legK, side * 0.16, cw.fa[i]); cw.fa[i].addScaledVector(cw.n, 0.1); cw.ff[i].copy(cw.fa[i]); cw.fw[i].copy(cw.fa[i]); cw.ffl[i] = 1; cw.fhas[i] = true; }
        else if (cw.ffl[i] >= 1) {
          const stretch = hipW.distanceTo(cw.fa[i]), below = cw.fa[i].clone().sub(hipW).dot(cw.u);
          const lK = this.T.legK; if ((stretch > 0.47 * lK || below > -0.12 * lK) && cw.ffl[1 - i] >= 1 && (Math.abs(S.cvu) > 0.1 || stretch > 0.52 * lK)) { cw.ff[i].copy(cw.fw[i]); this._holdPoint((-0.72 + clamp(S.cvu * 0.18, -0.2, 0.25)) * lK, side * 0.16, cw.fa[i]); cw.fa[i].addScaledVector(cw.n, 0.1); cw.ffl[i] = 0; }
        }
        cw.ffl[i] = Math.min(1, cw.ffl[i] + dt / 0.18); { const k = cw.ffl[i], ek = k * k * (3 - 2 * k); cw.fw[i].lerpVectors(cw.ff[i], cw.fa[i], ek).addScaledVector(cw.u, Math.sin(k * Math.PI) * 0.1); }
        foot = this._w2l(cw.fw[i], V(0, 0, 0)); kp.set(side * 1.0, 0.15, -0.6);
        // shaking when tired comes from the face state; the body leans toward the wall
        this.body.position.z = -clamp(cw.wd - 0.3, -0.1, 0.25) * 0.8;
      } else if (climbing) {
        const mv = Math.min(1, S.spd / 0.5); S.climb += dt * (1.3 + S.spd * 0.9) * mv; const cI = S.climb * 2 + (i ? Math.PI : 0), sc = Math.sin(cI), reach = Math.max(0, sc);
        hand = V(side * (0.27 + 0.05 * Math.cos(cI) * mv), 1.5 + 0.2 * sc * mv + 0.1 * (1 - mv), -0.44 + reach * 0.02);
        foot = V(side * 0.17, 0.22 + 0.2 * Math.max(0, -sc) * mv + (1 - mv) * (0.1 + Math.sin(this.t * 1.7 + i * 2) * 0.05), -0.3 + (1 - mv) * (0.12 + Math.sin(this.t * 1.5 + i) * 0.07)); hp.set(side * 0.9, 0.5, -0.1); kp.set(side * 1.0, 0.15, -0.6);
        this.body.rotation.z = Math.sin(S.climb * 2) * 0.11 * mv + Math.sin(this.t * 1.3) * 0.035 * (1 - mv); this.body.position.x = Math.sin(S.climb * 2) * 0.035 * mv;
      } else if (air) {
        const fall = Math.min(1, Math.max(0, -vy / 6)), fl = Math.sin(this.t * 14 + i * 2.3), fl2 = Math.sin(this.t * 11.5 + i * 1.7);
        hand = V(side * (0.34 + 0.4 * fall), 1.52 - 0.12 * fall + fl * 0.1 * fall, -0.18 + 0.12 * (1 - fall)); foot = V(side * (0.14 + 0.1 * fall), 0.2 + (1 - fall) * 0.04 + fl2 * 0.09 * fall, 0.16 * (1 - fall) - 0.04 + fl2 * 0.08 * fall);
        hp.set(side * 0.8, 0.3, -0.2); kp.set(side * 0.3, 0.1, (1 - fall) * 1.0 - 0.5); S.fy[i] *= 0.9;
      } else {
        // planted gait: during stance the foot slides back at exactly the body's speed (no skating); then it swings forward on an eased arc
        const L = S.stride * moving, lift = (0.055 + 0.05 * run) * moving * this.T.legK, swingA = (0.15 + 0.03 * run) * Math.min(1.4, moveK) * moving * this.T.armK, u = (((g + (i ? Math.PI : 0) - Math.PI / 2) / TAU) % 1 + 1) % 1, beta = S.duty;
        let fwd = 0, up = 0; if (u < beta) fwd = L / 2 - L * (u / beta); else { const w = (u - beta) / (1 - beta), e = w * w * (3 - 2 * w); fwd = -L / 2 + L * e; up = Math.sin(Math.PI * w); }
        foot = V(side * 0.15, FOOT_Y + up * lift, -fwd);
        if (this.groundFn) {          // follow the ground: each foot is raised or lowered by how much the terrain under it differs from under the body
          const rp = this.root.position, c0 = Math.cos(this.root.rotation.y), s0 = Math.sin(this.root.rotation.y), h0 = this.groundFn(rp.x, rp.z);
          const fh = this.groundFn(rp.x + foot.x * c0 + foot.z * s0, rp.z - foot.x * s0 + foot.z * c0) - h0; S.fy[i] += (clamp(fh, -0.3, 0.3) - S.fy[i]) * Math.min(1, dt * 16); foot.y += S.fy[i];
        }
        hand = V(side * 0.4, 0.6, -0.04 - sA * swingA);          // the arms hang at the sides and only swing back and forth a little (no raising, no bounce)
        hand.x += Math.sin(this.t * 1.4 + i) * 0.01; hand.y += Math.sin(this.t * 1.9 + i * 2) * 0.012 * (1 - moving);
        kp.set(side * 0.3, 0.05, -1);
        // emote layer: hands (and feet, when dancing or hopping) move toward the emote pose
        if (emW > 0) {
          let eh = null, ep = null; const T = eT;
          if (en === 'wave' && i === 1) { eh = V(0.4 + 0.1 * Math.sin(T * 10), 1.58 + 0.05 * Math.sin(T * 10 + 1.2), -0.1); ep = V(1, 0.15, 0.1); }
          else if (en === 'cheer') { eh = V(side * (0.4 + 0.06 * Math.sin(T * 16)), 1.64 + 0.07 * Math.sin(T * 8), -0.06); ep = V(side, 0.1, 0.1); }
          else if (en === 'point' && i === 1) { eh = V(0.22, 1.22, -0.72); ep = V(0.8, 0.3, 0); }
          else if (en === 'dance') { eh = V(side * 0.5, 1.4 + 0.28 * Math.sin(T * 7 + i * Math.PI), -0.1 + 0.12 * Math.cos(T * 3.5)); ep = V(side, 0.1, -0.2); foot.y += Math.max(0, Math.sin(T * 7 + i * Math.PI)) * 0.1; foot.x += side * 0.06; }
          if (eh) { hand.lerp(eh, emW); hp.lerp(ep, emW); }
          foot.y += EM.hop * 0.85 * (en === 'cheer' ? 1 : 0.5);
        }
      }
      if (S.hw > 0.001 && !climbing) {         // carrying: the hand comes up in front of the body, with a little sway
        const w = S.hw, pr = this.useP, bite = Math.sin(this.t * 22) * 0.015 * S.use; let tx = side * (ho.w * 1.15 + 0.07), ty = 0.88, tz = -0.5;
        if (S.use > 0.01) { if (kindNow === 'food' || kindNow === 'drink') { tx = 0.06; ty = 1.3 + bite; tz = -0.42; } else if (kindNow === 'heal') { if (i === 0) { tx = -0.05; ty = 0.85; tz = -0.44; } else { const an = this.t * 11; tx = -0.04 + Math.cos(an) * 0.08; ty = 0.86 + Math.sin(an) * 0.06; tz = -0.45; } } else if (two) { ty += Math.sin(this.t * 24) * 0.015; } }
        if (S.kick > 0) { const kk = Math.sin(S.kick * Math.PI); tz -= kk * 0.2; ty += kindNow === 'piton' ? Math.sin(S.kick * Math.PI * 3) * 0.08 : 0; }
        ty += Math.sin(this.t * 1.7 + i) * 0.006 + Math.abs(cg) * 0.02 * moving; void pr;
        const k = S.use > 0.01 && (kindNow === 'food' || kindNow === 'drink') ? Math.min(1, w) : Math.min(1, w); hand.lerp(_W1.set(tx, ty, tz), k); hp.lerp(_W2.set(side * 0.9, -0.3, 0.1), w * 0.8);
      }
      if (this.cb && !(climbing && wall)) {          // custom model: re-scale hand and foot targets around its own shoulders and hips
        const T = this.T, G = this.G, G0 = this.G0, shY0 = G0.by + 0.24, shY = G.by + 0.24;
        hand.set(side * G.shX + (hand.x - side * G0.shX) * T.armK, shY + (hand.y - shY0) * T.armK, hand.z * T.armK);
        const free = air || climbing; foot.set(side * G.hipX + (foot.x - side * G0.hipX), free ? G.hipY + (foot.y - G0.hipY) * T.legK : foot.y, free ? foot.z * T.legK : foot.z);      // on the ground the feet stay on the ground
      }
      // two-bone IK, with the end point clamped to what the limb can actually reach (so it is always joined)
      const solve = (a, b, l1, l2, pole, out, end) => { const d = _a.copy(b).sub(a); let dist = Math.min(Math.max(d.length(), 0.06), l1 + l2 - 0.004); d.normalize(); const x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); _b.copy(pole).addScaledVector(d, -pole.dot(d)); if (_b.lengthSq() < 1e-5) _b.set(0, 0, -1); _b.normalize(); out.copy(a).addScaledVector(d, x).addScaledVector(_b, h); end.copy(a).addScaledVector(d, dist); };
      solve(J.sh[i], hand, this.G.a1, this.G.a2, hp, J.elbow[i], J.hand[i]); solve(J.hip[i], foot, this.G.l1, this.G.l2, kp, J.knee[i], J.foot[i]);
      this.arms[i].set(J.sh[i], J.elbow[i], J.hand[i]); this.legs[i].set(J.hip[i], J.knee[i], J.foot[i]);
      this._hand(i, dt, climbing && wall, climbing, air, vy, two);
    }
    if (climbing && wall) { this.body.rotation.z = clamp((J.hand[1].y - J.hand[0].y) * 0.25, -0.2, 0.2); S.climb += dt * Math.abs(S.cvu) * 2; }
    if (this.cb) this.cb.setBody(this.body, this.head);
    // the held item: in the right hand (both hands for a rope, kit or pack), tipped to the mouth when eating or drinking
    const hg = this.heldGroup;
    if (hid && S.hw > 0.04 && !climbing) {
      hg.visible = true; const sc = (ho.scale || 0.9) * 1.15 * (1 - 0.3 * S.use * (kindNow === 'food' ? 1 : 0));
      hg.position.copy(J.hand[0]).add(J.hand[1]).multiplyScalar(0.5); hg.position.y += ho.y * 1.15 + 0.02; hg.position.z -= 0.04; hg.rotation.set(-0.1 + ho.rx * 0.45 + (kindNow === 'drink' ? S.use * 0.9 : 0), ho.ry || 0, 0);
      this._hm.scale.setScalar(sc);
    } else hg.visible = false;
  }

  // ---- ragdoll -------------------------------------------------------------------------------------------------------------
  startRagdoll(vel) {
    this.root.updateMatrixWorld(true); const base = this.root.position.clone().add(V(0, 0.55, 0)), yaw = this.root.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw);
    const pts = REST.map((o) => { const x = base.x + o.x * c + o.z * s, z = base.z - o.x * s + o.z * c, p = V(x, base.y + o.y, z); return { p, o: p.clone().addScaledVector(vel || _c.set(0, 0, 0), -1 / 60) }; });
    this.ragdoll = { pts, rest: 0, t: 0 }; this.heldGroup.visible = false; this.root.position.set(0, 0, 0); this.root.rotation.set(0, 0, 0); this.root.scale.set(1, 1, 1); this.sq = this.sqv = 0;
    this.torsoQ.setFromAxisAngle(Y, yaw); this.headQ.copy(this.torsoQ); this._lastUp = V(0, 1, 0);
  }
  endRagdoll() {
    const r = this.ragdoll; if (!r) return; const pel = r.pts[P.pelvis].p, yaw = new THREE.Euler().setFromQuaternion(this.torsoQ, 'YXZ').y;
    this.ragdoll = null; this.root.position.set(pel.x, pel.y - 0.55, pel.z); this.root.rotation.set(0, yaw, 0); this.body.quaternion.identity(); this.head.quaternion.identity();
  }
  // Advance the ragdoll one frame. anchor (optional): where the owner says the body is; a weak pull keeps everyone's view of the body in the same place.
  ragdollStep(dt, world, anchor) {
    const r = this.ragdoll, pts = r.pts, h = Math.min(dt, 1 / 30), steps = Math.max(1, Math.round(h * 120)), sdt = h / steps; r.t += dt;
    for (let s = 0; s < steps; s++) {
      for (let i = 0; i < pts.length; i++) { const q = pts[i], vx = (q.p.x - q.o.x) * 0.992, vy = (q.p.y - q.o.y) * 0.996, vz = (q.p.z - q.o.z) * 0.992; q.o.copy(q.p); q.p.x += vx; q.p.y += vy - 20 * sdt * sdt; q.p.z += vz; }
      for (let it = 0; it < 5; it++) {
        for (const rod of RODS) { const a = pts[rod.a].p, b = pts[rod.b].p, d = _a.copy(b).sub(a), l = d.length() || 1e-6, k = (l - rod.len) / l * 0.5; a.addScaledVector(d, k); b.addScaledVector(d, -k); }
        for (const [i, j, m] of MINS) { const a = pts[i].p, b = pts[j].p, d = _a.copy(b).sub(a), l = d.length() || 1e-6; if (l < m) { const k = (l - m) / l * 0.5; a.addScaledVector(d, k); b.addScaledVector(d, -k); } }
        // collisions with the ground and with trees and rocks, with friction so the body does not skate
        for (let i = 0; i < pts.length; i++) { const q = pts[i], rad = RADIUS[i];
          if (world.terrain.closest(q.p.x, q.p.y, q.p.z, rad, _tc) && _tc.dist < rad) {
            const px = q.p.x, py = q.p.y, pz = q.p.z; let nx, ny, nz, amt;
            if (_tc.dist < 0) { nx = _tc.nx; ny = _tc.ny; nz = _tc.nz; amt = rad - _tc.dist; } else { const inv = 1 / (_tc.dist || 1e-6); nx = (px - _tc.x) * inv; ny = (py - _tc.y) * inv; nz = (pz - _tc.z) * inv; amt = rad - _tc.dist; }
            q.p.x += nx * amt; q.p.y += ny * amt; q.p.z += nz * amt; const f = 0.12; q.o.x += (q.p.x - q.o.x) * f; q.o.z += (q.p.z - q.o.z) * f; q.o.y += (q.p.y - q.o.y) * 0.02;
          }
          if (collideProps(world.props, q.p.x, q.p.y, q.p.z, rad, _pc)) { q.p.x += _pc.nx * _pc.pen; q.p.y += _pc.ny * _pc.pen; q.p.z += _pc.nz * _pc.pen; }
        }
      }
      if (anchor) { const pel = pts[P.pelvis].p, dx = anchor.x - pel.x, dy = anchor.y + 0.5 - pel.y, dz = anchor.z - pel.z; if (dx * dx + dy * dy + dz * dz > 25) { const off = V(dx, dy, dz); for (const q of pts) { q.p.add(off); q.o.add(off); } } else { const k = 0.01; for (const q of pts) { q.p.x += dx * k; q.p.z += dz * k; } } }
    }
    this._renderRagdoll();
  }
  _renderRagdoll() {
    const pts = this.ragdoll.pts, pel = pts[P.pelvis].p, ch = pts[P.chest].p, hd = pts[P.head].p;
    const up = _b.copy(ch).sub(pel).normalize(); _q.setFromUnitVectors(this._lastUp, up); this.torsoQ.premultiply(_q); this._lastUp.copy(up);
    this.headQ.slerp(this.torsoQ, 0.18);
    this.body.position.copy(pel).lerp(ch, 0.5); this.body.quaternion.copy(this.torsoQ); this.body.scale.set(1, 1, 0.88);
    this.head.position.copy(hd); this.head.quaternion.copy(this.headQ);
    this.pack.position.copy(this.body.position).add(_a.set(0, 0.1, 0.27).applyQuaternion(this.torsoQ)); this.pack.quaternion.copy(this.torsoQ);
    const right = _c.set(1, 0, 0).applyQuaternion(this.torsoQ);
    for (let i = 0; i < 2; i++) { const side = i ? 1 : -1, el = pts[i ? P.elR : P.elL].p, ha = pts[i ? P.haR : P.haL].p, kn = pts[i ? P.knR : P.knL].p, ft = pts[i ? P.ftR : P.ftL].p;
      this.arms[i].set(V(ch.x, ch.y, ch.z).addScaledVector(right, side * 0.2).addScaledVector(up, -0.02), el, ha); { const hh = this.hands[i]; hh.setCurl(0.3); hh.group.position.copy(ha); hh.orient(ha.clone().sub(el).normalize(), right.clone().multiplyScalar(-side)); if (this.arms[i].commit) this.arms[i].commit(hh); } this.legs[i].set(V(pel.x, pel.y, pel.z).addScaledVector(right, side * 0.15), kn, ft); }
    if (this.cb) this.cb.setBody(this.body, this.head);
    this.label.position.copy(hd).add(_a.set(0, 0.75, 0));
  }
}


// Scoutmaster Marrow: tall, skeletal, long thin limbs, a skull face under a scout hat. Clearly not a normal scout's silhouette.
export function buildScoutmaster() {
  const g = new THREE.Group(), bone = mat(0xf1ebdc), dark = mat(0x1a1c22), legs = mat(0x6a6a52);
  const part = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  const skull = new THREE.Group(); skull.position.y = 2.55; g.add(skull);
  const cr = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), bone); cr.scale.set(0.95, 1.05, 1); skull.add(cr);
  for (const x of [-0.11, 0.11]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), dark); e.position.set(x, 0.02, -0.25); e.scale.set(1, 1.2, 0.6); skull.add(e); }
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 0.22), bone); jaw.position.set(0, -0.27, -0.12); skull.add(jaw);
  for (let i = -2; i <= 2; i++) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.07, 0.03), dark); t.position.set(i * 0.06, -0.27, -0.235); skull.add(t); }
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.16, 14), mat(0x5a6a3a)); hat.position.y = 0.33; skull.add(hat); const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.03, 16), mat(0x5a6a3a)); brim.position.y = 0.26; skull.add(brim);
  part(new THREE.CylinderGeometry(0.05, 0.05, 1.0, 8), bone, 0, 1.95, 0);                                   // spine
  for (let i = 0; i < 5; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.24 - i * 0.015, 0.025, 6, 14, Math.PI), bone); r.position.set(0, 2.25 - i * 0.14, 0); r.rotation.set(0, Math.PI / 2 * 0, Math.PI); r.rotation.x = Math.PI / 2; g.add(r); }
  part(new THREE.BoxGeometry(0.46, 0.12, 0.2), bone, 0, 1.4, 0);                                              // pelvis
  const arm = (s) => { const a = new THREE.Group(); a.position.set(s * 0.3, 2.3, 0); const u = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.95, 7), bone); u.position.y = -0.47; const l = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.95, 7), bone); l.position.set(0.04 * s, -1.4, -0.1); l.rotation.x = -0.25; const h = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), bone); h.position.set(0.04 * s, -1.9, -0.22); a.add(u, l, h); g.add(a); return a; };
  const leg = (s) => { const a = new THREE.Group(); a.position.set(s * 0.14, 1.4, 0); const u = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.7, 7), legs); u.position.y = -0.35; const l = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.7, 7), legs); l.position.y = -1.05; const f = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.3), dark); f.position.set(0, -1.42, -0.06); a.add(u, l, f); g.add(a); return a; };
  g.userData = { skull, arms: [arm(-1), arm(1)], legs: [leg(-1), leg(1)] }; return g;
}
export function animateScoutmaster(g, t) { const u = g.userData; u.skull.rotation.set(Math.sin(t * 0.7) * 0.06, Math.sin(t * 0.4) * 0.5, Math.sin(t * 0.9) * 0.05); u.arms[0].rotation.z = 0.05 + Math.sin(t * 1.1) * 0.05; u.arms[1].rotation.z = -0.05 - Math.sin(t * 1.1 + 1) * 0.05; g.position.y = Math.sin(t * 1.4) * 0.015; }

// Pip, the plush mascot: a round cream bear with button eyes, stitched smile and a red bow tie.
export function buildPlush() {
  const g = new THREE.Group(), fur = mat(0xf0e2c4), pink = mat(0xe9a9a0), dark = mat(0x2a2220);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), fur); body.position.y = 0.42; body.scale.set(1, 1.05, 0.9); g.add(body);
  const head = new THREE.Group(); head.position.y = 1.05; g.add(head); const hs = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 12), fur); head.add(hs);
  for (const x of [-0.24, 0.24]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), fur); e.position.set(x, 0.28, 0); const ei = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), pink); ei.position.set(x, 0.28, -0.07); head.add(e, ei); const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), dark); eye.position.set(x * 0.52, 0.06, -0.31); head.add(eye); }
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), mat(0xe3d0a8)); snout.position.set(0, -0.08, -0.27); snout.scale.set(1.1, 0.8, 0.8); head.add(snout); const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), dark); nose.position.set(0, -0.03, -0.38); head.add(nose);
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.01, 5, 10, Math.PI), dark); smile.position.set(0, -0.12, -0.375); smile.rotation.z = Math.PI; head.add(smile);
  for (const s of [-1, 1]) { const a = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), fur); a.position.set(s * 0.46, 0.5, -0.05); a.scale.set(0.8, 1.2, 0.8); const l = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), fur); l.position.set(s * 0.22, 0.1, -0.18); g.add(a, l); }
  for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.18, 4), mat(0xc43a3a)); w.rotation.z = s * Math.PI / 2; w.position.set(s * 0.1, 0.78, -0.3); g.add(w); } const knot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(0xa02a2a)); knot.position.set(0, 0.78, -0.31); g.add(knot);
  g.userData = { head }; return g;
}
