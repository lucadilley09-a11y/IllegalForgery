// A scout's full body (our own design in the same family as the reference: round head, big ringed eyes, thick sausage limbs).
// Used for teammates, for your own body in the third-person view, and for the lobby. Normally it is posed every frame from a
// few numbers (speed, mode); when it tumbles or passes out it becomes a RAGDOLL: eleven simulated points joined by rods,
// falling under gravity, sliding on the ground and bumping into rocks and trees, going limp like a rag doll.
import * as THREE from 'three';
import { toonMat } from './toon.js';
import { collideProps } from './props.js';

const Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0), V = (x, y, z) => new THREE.Vector3(x, y, z);
const SKINS = [0xe9682b, 0x2fa6a0, 0xe84f87, 0xe6b82d];
const SHIRTS = [0x2e6fb5, 0xf2efe4, 0x6b4aa8, 0x3f8f4e];
const mat = (c) => toonMat({ color: c });
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _tc = {}, _pc = {};

// One sausage: a capsule between two points with a rounded end.
function seg(r, color) {
  const g = new THREE.Group(), s = new THREE.Mesh(new THREE.CapsuleGeometry(r, 1, 5, 10), mat(color)); s.rotation.x = Math.PI / 2; const h = new THREE.Group(); h.add(s); g.add(h);
  const end = new THREE.Mesh(new THREE.SphereGeometry(r * 1.12, 10, 8), mat(color)); g.add(end);
  return { g, set(a, b) { const len = Math.max(0.04, a.distanceTo(b)); h.position.copy(a).lerp(b, 0.5); h.quaternion.setFromUnitVectors(Z, _a.copy(b).sub(a).normalize()); s.scale.set(1, len / (1 + 2 * r), 1); end.position.copy(b); } };
}
// A limb with a bend: upper and lower segment meeting at a joint (the elbow or knee).
function limb(r, color) { const up = seg(r, color), lo = seg(r * 0.95, color); const g = new THREE.Group(); g.add(up.g, lo.g); return { g, set(a, j, b) { up.set(a, j); lo.set(j, b); } }; }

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
    this.body = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.34, 6, 12), mat(shirt)); this.body.position.y = 0.78; this.body.scale.set(1, 1, 0.88);
    this.head = new THREE.Group(); this.head.position.y = 1.4;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), mat(skin)); skull.scale.set(1.04, 1, 1); this.head.add(skull);
    for (const x of [-0.14, 0.14]) {
      const ring = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), mat(0x1c2a3a)); ring.position.set(x, 0.05, -0.3); ring.scale.set(1, 1.1, 0.5);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), mat(0xffffff)); eye.position.set(x, 0.05, -0.325); eye.scale.set(1, 1.1, 0.5);
      const pup = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), mat(0x1c2a3a)); pup.position.set(x * 0.9, 0.045, -0.352); pup.scale.set(1, 1.1, 0.5); pup.userData.pup = true;
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), mat(new THREE.Color(skin).multiplyScalar(0.8).getHex())); cheek.position.set(x * 1.45, -0.1, -0.3); cheek.scale.set(1, 0.7, 0.4);
      this.head.add(ring, eye, pup, cheek); (this.eyeRefs ||= []).push({ ring, eye, pup, x });
    }
    this.skull = skull; this.skinHex = skin;
    this.mouth = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 5, 10, Math.PI), mat(0x1c2a3a)); this.mouth.position.set(0, -0.11, -0.335); this.mouth.rotation.z = Math.PI; this.head.add(this.mouth);
    const hat = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 8, 0, 6.283, 0, 1.05), mat([0x6fae3a, 0xd9c8a0, 0xc43a4c, 0x5a7ad0][index % 4])); hat.position.y = 0.06; hat.scale.set(1.03, 1, 1.03); this.head.add(hat);
    // the fixed badge sash: a cream band across the chest with a disc for each badge earned (up to six)
    const sash = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.86, 0.05), mat(0xe8d9a8)); sash.position.set(0, 0.02, -0.255); sash.rotation.z = 0.62; sash.scale.set(1, 1, 1); this.body.add(sash);
    this.discs = []; for (let k = 0; k < 6; k++) { const u = (k - 2.5) * 0.125, d = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.025, 12), mat(new THREE.Color().setHSL((k * 0.17 + 0.02) % 1, 0.75, 0.55).getHex())); d.rotation.x = Math.PI / 2; d.position.set(-Math.sin(0.62) * u, 0.02 + Math.cos(0.62) * u, -0.285); d.visible = false; this.body.add(d); this.discs.push(d); }
    this.sq = 0; this.sqv = 0; this.face = '';
    this.arms = [limb(0.1, skin), limb(0.1, skin)]; this.legs = [limb(0.115, pants), limb(0.115, pants)];
    this.pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.2), mat(0xd9692e)); this.pack.position.set(0, 0.85, 0.27);
    this.root.add(this.body, this.head, this.pack, ...this.arms.map((a) => a.g), ...this.legs.map((l) => l.g));
    this.label = this._label(name); this.label.position.y = 2.05; this.root.add(this.label);
    this.ragdoll = null; this.torsoQ = new THREE.Quaternion(); this.headQ = new THREE.Quaternion();
  }
  _label(text) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const g = cv.getContext('2d'); g.font = "400 34px 'Darumadrop One', sans-serif"; g.textAlign = 'center'; g.lineWidth = 8; g.strokeStyle = '#18200f'; g.fillStyle = '#efe7cf'; g.strokeText(text, 128, 42); g.fillText(text, 128, 42);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, fog: false })); s.scale.set(1.3, 0.33, 1); s.renderOrder = 20; return s;
  }

  // ---- expression -----------------------------------------------------------------------------------------------------
  // state: '' (happy) | strain (out of breath) | drowsy | sick | out (passed out) | scream (falling)
  setFace(state) {
    if (state === this.face) return; this.face = state;
    const E = { '': [1.1, 1.1, 0.045, 1, 1, Math.PI], strain: [0.5, 0.6, 0.03, 1.6, 0.45, Math.PI * 2], drowsy: [0.5, 0.55, -0.02, 0.8, 0.8, Math.PI], sick: [0.9, 0.95, 0.02, 1.5, 0.7, Math.PI * 2], out: [0.08, 0.1, 0.05, 0.9, 0.9, Math.PI * 2], scream: [1.4, 1.5, 0.05, 1.3, 2.0, Math.PI] }[state] || [1.1, 1.1, 0.045, 1, 1, Math.PI];
    for (const r of this.eyeRefs) { r.eye.scale.set(1, E[0], 0.5); r.ring.scale.set(1, E[1], 0.5); r.pup.position.y = E[2]; r.pup.scale.set(1, state === 'scream' ? 0.7 : 1.1, 0.5); r.pup.visible = state !== 'out'; }
    this.mouth.scale.set(E[3], E[4], 1); this.mouth.rotation.z = E[5]; this.skull.material.color.setHex(state === 'sick' ? 0x9bbf55 : this.skinHex);
  }
  setBadges(n) { for (let k = 0; k < this.discs.length; k++) this.discs[k].visible = k < n; }
  land(strength) { this.sq = Math.max(this.sq, Math.min(1, strength)); this.sqv = 0; }    // squash on landing, then it springs back
  _squash(dt) {
    this.sqv += (-this.sq * 190 - this.sqv * 13) * dt; this.sq += this.sqv * dt;
    this.root.scale.set(1 + this.sq * 0.35, 1 - this.sq * 0.55, 1 + this.sq * 0.35);
  }
  setLabel(text) { if (text === this._lt) return; this._lt = text; const cv = this.label.material.map.image, g = cv.getContext('2d'); g.clearRect(0, 0, 256, 64); g.font = "400 34px 'Darumadrop One', sans-serif"; g.textAlign = 'center'; g.lineWidth = 8; g.strokeStyle = '#18200f'; g.fillStyle = '#efe7cf'; g.strokeText(text, 128, 42); g.fillText(text, 128, 42); this.label.material.map.needsUpdate = true; }

  // ---- animation -----------------------------------------------------------------------------------------------------
  // mode: ground | air | climb | (tumble / down are handled by the ragdoll).
  pose(dt, speed, mode) {
    if (this.ragdoll) this.endRagdoll();
    this._squash(dt); this.t += dt; this.gait += dt * (4 + speed * 1.5) * (speed > 0.3 ? 1 : 0);
    const sh = [V(-0.34, 1.02, 0), V(0.34, 1.02, 0)], hip = [V(-0.15, 0.5, 0), V(0.15, 0.5, 0)], br = Math.sin(this.t * 1.8) * 0.01;
    this.body.position.set(0, 0.78 + br, 0); this.head.position.set(0, 1.4 + br * 1.5, 0); this.head.rotation.set(0, 0, 0); this.body.rotation.set(0, 0, 0); this.pack.position.set(0, 0.85, 0.27); this.pack.quaternion.identity(); this.label.position.set(0, 2.05, 0);
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1, ph = this.gait + (i ? Math.PI : 0), s = Math.sin(ph), c = Math.cos(ph); let hand, foot, elbow, knee;
      if (mode === 'climb') { // reaching up, alternating; knees drawn up
        const t2 = this.t * 2.2 + (i ? Math.PI : 0); hand = V(side * 0.32, 1.7 + Math.sin(t2) * 0.2, -0.4); foot = V(side * 0.16, 0.22 + Math.max(0, Math.cos(t2)) * 0.2, -0.28); this.body.rotation.x = -0.12; this.head.rotation.x = 0.3;
        elbow = V(side * 0.46, (hand.y + 1.02) / 2, -0.2); knee = V(side * 0.22, (foot.y + 0.5) / 2 + 0.1, -0.42);
      } else if (mode === 'air') { hand = V(side * 0.62, 1.5 + Math.sin(this.t * 13 + i * 2) * 0.1, -0.1); foot = V(side * 0.18, 0.2 + Math.sin(this.t * 11 + i) * 0.07, 0); elbow = V(side * 0.52, 1.3, -0.05); knee = V(side * 0.2, 0.36, -0.1); }
      else { const w = Math.min(1.4, speed / 4); hand = V(side * 0.4, 0.66 + Math.abs(c) * 0.03 * w, -s * 0.3 * w - 0.04); foot = V(side * 0.15, 0.1 + Math.max(0, c) * 0.14 * w, -s * 0.34 * w); this.body.position.y += Math.abs(c) * 0.03 * w; elbow = V(side * 0.5, 0.85, -s * 0.15 * w - 0.02); knee = V(side * 0.16, 0.3, -s * 0.2 * w - 0.06 * Math.max(0, -s) * w); }
      this.arms[i].set(sh[i], elbow, hand); this.legs[i].set(hip[i], knee, foot);
    }
  }

  // ---- ragdoll -------------------------------------------------------------------------------------------------------------
  startRagdoll(vel) {
    this.root.updateMatrixWorld(true); const base = this.root.position.clone().add(V(0, 0.55, 0)), yaw = this.root.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw);
    const pts = REST.map((o) => { const x = base.x + o.x * c + o.z * s, z = base.z - o.x * s + o.z * c, p = V(x, base.y + o.y, z); return { p, o: p.clone().addScaledVector(vel || _c.set(0, 0, 0), -1 / 60) }; });
    this.ragdoll = { pts, rest: 0, t: 0 }; this.root.position.set(0, 0, 0); this.root.rotation.set(0, 0, 0); this.root.scale.set(1, 1, 1); this.sq = this.sqv = 0;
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
      this.arms[i].set(V(ch.x, ch.y, ch.z).addScaledVector(right, side * 0.3).addScaledVector(up, -0.1), el, ha); this.legs[i].set(V(pel.x, pel.y, pel.z).addScaledVector(right, side * 0.15), kn, ft); }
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
