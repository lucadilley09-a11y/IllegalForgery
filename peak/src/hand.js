// A cartoon hand: a plump rounded palm, four short chubby fingers that sit snugly side by side, a big rounded thumb, and a cuff at the wrist so the
// hand reads clearly as a hand at the end of the arm. The fingers and thumb really curl. Used for your own first-person arms (two-joint fingers)
// and for every scout's body (one-joint fingers, fewer triangles), so a hand wraps round an item or a hold the same way in both.
// Local axes: fingers point along -Z, the palm faces -Y, the thumb is on the inner side (-side * X), the wrist is toward +Z.
import * as THREE from 'three';
import { toonMat } from './toon.js';

const mat = (c) => toonMat({ color: c });
const _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Zv = new THREE.Vector3(), _m = new THREE.Matrix4();
const geo = {};
const cap = (r, l) => geo[r + ':' + l] ||= new THREE.CapsuleGeometry(r, l, 3, 8);
const FL = 0.78;      // overall finger length factor

export class Hand {
  constructor(skin, side, simple = false, cuff = 0xf1ead6) {
    this.group = new THREE.Group(); this.side = side; this.curl = 0.4; this.fingers = []; this.simple = simple;
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.088, simple ? 12 : 20, simple ? 9 : 14), mat(skin)); palm.scale.set(0.98, 0.8, 0.98); palm.position.z = -0.01; this.group.add(palm);
    const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 6), mat(skin)); knuckle.scale.set(0.98, 0.62, 0.45); knuckle.position.z = -0.07; this.group.add(knuckle);
    const ring = cuff == null ? new THREE.Group() : new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.024, 6, 16), mat(cuff)); ring.position.z = 0.078; ring.scale.set(1, 1, 1.25); this.group.add(ring);
    const lens = [0.92, 1.05, 1.0, 0.82], gap = 0.0455;
    for (let k = 0; k < 4; k++) {
      const L = lens[k] * FL, base = new THREE.Group(); base.position.set((k - 1.5) * gap, -0.002, -0.085);
      if (simple) { const s1 = new THREE.Mesh(cap(0.03, 0.05), mat(skin)); s1.rotation.x = Math.PI / 2; s1.position.z = -0.055 * L / 0.78 * 0.78; s1.scale.set(1, L / 0.78 * 0.82, 1); base.add(s1); this.group.add(base); this.fingers.push({ base, mid: null }); continue; }
      const s1 = new THREE.Mesh(cap(0.029, 0.03), mat(skin)); s1.rotation.x = Math.PI / 2; s1.position.z = -0.044 * L; s1.scale.set(1, L, 1);
      const mid = new THREE.Group(); mid.position.z = -0.09 * L; const s2 = new THREE.Mesh(cap(0.027, 0.022), mat(skin)); s2.rotation.x = Math.PI / 2; s2.position.z = -0.038 * L; s2.scale.set(1, L, 1); mid.add(s2);
      base.add(s1, mid); this.group.add(base); this.fingers.push({ base, mid });
    }
    this.thumb = new THREE.Group(); this.thumb.position.set(-side * 0.078, -0.012, -0.03); this.tmid = null;
    if (simple) { const t1 = new THREE.Mesh(cap(0.036, 0.03), mat(skin)); t1.rotation.x = Math.PI / 2; t1.position.z = -0.04; this.thumb.add(t1); }
    else { const t1 = new THREE.Mesh(cap(0.034, 0.03), mat(skin)); t1.rotation.x = Math.PI / 2; t1.position.z = -0.038; this.tmid = new THREE.Group(); this.tmid.position.z = -0.075; const t2 = new THREE.Mesh(cap(0.03, 0.02), mat(skin)); t2.rotation.x = Math.PI / 2; t2.position.z = -0.03; this.tmid.add(t2); this.thumb.add(t1, this.tmid); }
    this.group.add(this.thumb);
    // detail that is dropped with distance: fingers and thumb first, the cuff ring last
    for (const f of this.fingers) f.base.traverse((o) => { if (o.isMesh) o.userData.d = 1; }); this.thumb.traverse((o) => { if (o.isMesh) o.userData.d = 1; }); knuckle.userData.d = 1; ring.userData.d = 2; this._detail = [...this.fingers.map((f) => f.base), this.thumb, knuckle, ring];
  }
  setLOD(l) { this.fingers.forEach((f) => { f.base.visible = l < 1; }); this.thumb.visible = l < 1; this.group.children.forEach((c) => { if (c.userData.d === 1) c.visible = l < 1; else if (c.userData.d === 2) c.visible = l < 2; }); }
  // curl 0 = open flat, 1 = tight fist
  setCurl(k) {
    this.curl = k;
    for (let i = 0; i < this.fingers.length; i++) { const f = this.fingers[i], w = 0.9 + i * 0.04; f.base.rotation.x = -k * (this.simple ? 1.75 : 1.3) * w; if (f.mid) f.mid.rotation.x = -k * 1.55 * w; }
    this.thumb.rotation.set(-k * 0.45 + 0.05, -this.side * (0.6 - k * 0.2), this.side * 0.25); if (this.tmid) this.tmid.rotation.x = -k * 0.7;
  }
  // fingers along `finger`, palm facing `palm` (directions in the parent's space)
  orient(finger, palm) {
    _Zv.copy(finger).multiplyScalar(-1).normalize(); _Y.copy(palm).multiplyScalar(-1); _Y.addScaledVector(_Zv, -_Y.dot(_Zv));
    if (_Y.lengthSq() < 1e-5) _Y.set(0, 1, 0); _Y.normalize(); _X.crossVectors(_Y, _Zv); _m.makeBasis(_X, _Y, _Zv); this.group.quaternion.setFromRotationMatrix(_m);
  }
}
