// A cartoon mitten hand, like the reference footage: one soft, plump paw (a long rounded palm), a few short finger nubs along its tip and a chubby thumb on
// the inner side. No jointed fingers and no cuff. Curling tucks the nubs and thumb in so it can wrap round an item or press flat on a hold.
// Used for your own first-person arms and for every scout's body (same shape, so it grips the same way in both).
// Local axes: fingers point along -Z, the palm faces -Y, the thumb is on the inner side (-side * X), the wrist is toward +Z.
import * as THREE from 'three';
import { toonMat } from './toon.js';

const mat = (c) => toonMat({ color: c });
const _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Zv = new THREE.Vector3(), _m = new THREE.Matrix4();
const geo = {};
const cap = (r, l) => geo[r + ':' + l] ||= new THREE.CapsuleGeometry(r, l, 4, 10);

export class Hand {
  // (cuff is accepted for compatibility and ignored: the reference hands have none)
  constructor(skin, side, simple = false) {
    this.group = new THREE.Group(); this.side = side; this.curl = 0.3; this.simple = simple; this.fingers = [];
    const sw = simple ? 14 : 22, sh = simple ? 10 : 16;
    // the paw: a long rounded palm that is a little flat, fatter at the knuckles than at the wrist
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.1, sw, sh), mat(skin)); palm.scale.set(0.98, 0.62, 1.2); palm.position.z = -0.03; this.group.add(palm);
    const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.1, sw, sh), mat(skin)); knuckle.scale.set(1.0, 0.56, 0.62); knuckle.position.z = -0.1; this.group.add(knuckle);
    // finger nubs: short, chubby, side by side, slightly fanned
    const xs = [-0.052, -0.017, 0.018, 0.053], L = [0.85, 1.05, 1, 0.78];
    for (let k = 0; k < 4; k++) {
      const base = new THREE.Group(); base.position.set(xs[k], 0, -0.125); base.rotation.y = (k - 1.5) * 0.06;
      const n = new THREE.Mesh(cap(0.03, 0.026 * L[k]), mat(skin)); n.rotation.x = Math.PI / 2; n.position.z = -0.032 * L[k]; base.add(n); this.group.add(base); this.fingers.push({ base, mid: null });
    }
    // thumb: a chubby nub on the inner side, pointing forward and a little in
    this.thumb = new THREE.Group(); this.thumb.position.set(-side * 0.085, -0.012, -0.045);
    const t1 = new THREE.Mesh(cap(0.036, 0.04), mat(skin)); t1.rotation.x = Math.PI / 2; t1.position.z = -0.045; this.thumb.add(t1); this.group.add(this.thumb); this.tmid = null;
    for (const f of this.fingers) f.base.traverse((o) => { if (o.isMesh) o.userData.d = 1; }); this.thumb.traverse((o) => { if (o.isMesh) o.userData.d = 1; }); knuckle.userData.d = 1;
    this.setCurl(this.curl);
  }
  // curl 0 = open and flat, 1 = tight fist: the nubs tuck down toward the palm, the thumb folds in
  setCurl(k) {
    this.curl = k;
    for (let i = 0; i < this.fingers.length; i++) this.fingers[i].base.rotation.x = -k * 1.35 * (0.9 + i * 0.04);
    this.thumb.rotation.set(-k * 0.5 + 0.05, -this.side * (0.5 - k * 0.2), this.side * 0.2);
  }
  setLOD(l) { this.fingers.forEach((f) => { f.base.visible = l < 1; }); this.thumb.visible = l < 1; this.group.children.forEach((c) => { if (c.userData.d === 1) c.visible = l < 1; }); }
  // fingers along `finger`, palm facing `palm` (directions in the parent's space)
  orient(finger, palm) {
    _Zv.copy(finger).multiplyScalar(-1).normalize(); _Y.copy(palm).multiplyScalar(-1); _Y.addScaledVector(_Zv, -_Y.dot(_Zv));
    if (_Y.lengthSq() < 1e-5) _Y.set(0, 1, 0); _Y.normalize(); _X.crossVectors(_Y, _Zv); _m.makeBasis(_X, _Y, _Zv); this.group.quaternion.setFromRotationMatrix(_m);
  }
}
