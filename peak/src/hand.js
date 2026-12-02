// A cartoon hand: palm, fingers and a thumb that really curl. Used for your own first-person arms (full detail: four fingers with two
// joints) and for every scout's body (lighter: three chunky fingers), so a hand can wrap round an item or a hold the same way in both.
// Local axes: fingers point along -Z, the palm faces -Y, the thumb is on the inner side (-side * X).
import * as THREE from 'three';
import { toonMat } from './toon.js';

const mat = (c) => toonMat({ color: c });
const _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Zv = new THREE.Vector3(), _m = new THREE.Matrix4();
const geo = {};
const cap = (r, l) => geo[r + ':' + l] ||= new THREE.CapsuleGeometry(r, l, 4, 10);

export class Hand {
  constructor(skin, side, simple = false) {
    this.group = new THREE.Group(); this.side = side; this.curl = 0.4; this.fingers = []; this.simple = simple;
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.1, simple ? 14 : 18, simple ? 10 : 12), mat(skin)); palm.scale.set(0.95, 0.66, 0.9); palm.position.z = -0.02; this.group.add(palm);
    const n = simple ? 3 : 4, lens = simple ? [1, 1.08, 0.9] : [0.95, 1.05, 1, 0.85], gap = simple ? 0.062 : 0.047;
    for (let k = 0; k < n; k++) {
      const L = lens[k], base = new THREE.Group(); base.position.set((k - (n - 1) / 2) * gap, 0, -0.085);
      if (simple) { const s1 = new THREE.Mesh(cap(0.034, 0.07), mat(skin)); s1.rotation.x = Math.PI / 2; s1.position.z = -0.055 * L; s1.scale.set(1, L, 1); base.add(s1); this.group.add(base); this.fingers.push({ base, mid: null }); continue; }
      const s1 = new THREE.Mesh(cap(0.027, 0.05), mat(skin)); s1.rotation.x = Math.PI / 2; s1.position.z = -0.04 * L; s1.scale.set(1, L, 1);
      const mid = new THREE.Group(); mid.position.z = -0.085 * L; const s2 = new THREE.Mesh(cap(0.025, 0.04), mat(skin)); s2.rotation.x = Math.PI / 2; s2.position.z = -0.032 * L; s2.scale.set(1, L, 1); mid.add(s2);
      base.add(s1, mid); this.group.add(base); this.fingers.push({ base, mid });
    }
    this.thumb = new THREE.Group(); this.thumb.position.set(-side * 0.082, -0.015, -0.03); this.tmid = null;
    if (simple) { const t1 = new THREE.Mesh(cap(0.036, 0.05), mat(skin)); t1.rotation.x = Math.PI / 2; t1.position.z = -0.045; this.thumb.add(t1); }
    else { const t1 = new THREE.Mesh(cap(0.03, 0.05), mat(skin)); t1.rotation.x = Math.PI / 2; t1.position.z = -0.04; this.tmid = new THREE.Group(); this.tmid.position.z = -0.085; const t2 = new THREE.Mesh(cap(0.027, 0.03), mat(skin)); t2.rotation.x = Math.PI / 2; t2.position.z = -0.025; this.tmid.add(t2); this.thumb.add(t1, this.tmid); }
    this.group.add(this.thumb);
  }
  // curl 0 = open flat, 1 = tight fist
  setCurl(k) {
    this.curl = k; const full = this.simple ? 1.7 : 1;
    for (let i = 0; i < this.fingers.length; i++) { const f = this.fingers[i], w = 0.85 + i * 0.05; f.base.rotation.x = -k * 1.25 * w * (this.simple ? 1.25 : 1); if (f.mid) f.mid.rotation.x = -k * 1.5 * w; }
    this.thumb.rotation.set(-k * 0.5 + 0.1, -this.side * (0.55 - k * 0.15), this.side * 0.2); if (this.tmid) this.tmid.rotation.x = -k * 0.7; void full;
  }
  // fingers along `finger`, palm facing `palm` (directions in the parent's space)
  orient(finger, palm) {
    _Zv.copy(finger).multiplyScalar(-1).normalize(); _Y.copy(palm).multiplyScalar(-1); _Y.addScaledVector(_Zv, -_Y.dot(_Zv));
    if (_Y.lengthSq() < 1e-5) _Y.set(0, 1, 0); _Y.normalize(); _X.crossVectors(_Y, _Zv); _m.makeBasis(_X, _Y, _Zv); this.group.quaternion.setFromRotationMatrix(_m);
  }
}
