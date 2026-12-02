// A cartoon mitten hand: a plump flat paw, four chubby rounded fingers lying side by side (smooth capsules with round tips, not thin sausages), a plump thumb, and a soft
// wrist piece so the round forearm swells smoothly into the paw instead of the hand looking stuck on. Curling folds the fingers and thumb in so it can wrap round an item
// or press flat on a hold. Same shape for your own first-person arms and every scout.
// Local axes: fingers point along -Z, the palm faces -Y, the thumb is on the inner side (-side * X), the wrist is toward +Z.
import * as THREE from 'three';
import { toonMat } from './toon.js';

const _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Zv = new THREE.Vector3(), _m = new THREE.Matrix4();
const geo = {};
const cap = (r, l, c = 5, rs = 14) => geo[r + ':' + l + ':' + c] ||= new THREE.CapsuleGeometry(r, l, c, rs);

export class Hand {
  constructor(skin, side, simple = false) {
    this.group = new THREE.Group(); this.side = side; this.curl = 0.3; this.simple = simple; this.fingers = [];
    const m = toonMat({ color: skin }); this.mat = m; const sw = simple ? 12 : 24, sh = simple ? 8 : 16, rs = simple ? 8 : 14;
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.1, sw, sh), m); palm.scale.set(1.1, 0.5, 1.2); palm.position.z = -0.03; this.group.add(palm);
    const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.1, sw, sh), m); knuckle.scale.set(1.08, 0.46, 0.55); knuckle.position.z = -0.1; this.group.add(knuckle);
    // the wrist piece: the forearm's round end swells smoothly into the paw
    const wr = new THREE.Mesh(new THREE.SphereGeometry(0.085, sw, sh), m); wr.scale.set(1.28, 0.74, 1.5); wr.position.set(0, 0.002, 0.075); this.group.add(wr);
    const xs = [-0.058, -0.0195, 0.0195, 0.058], L = [0.86, 1.08, 1.04, 0.8];
    for (let k = 0; k < 4; k++) {
      const base = new THREE.Group(); base.position.set(xs[k], 0, -0.125); base.rotation.y = (k - 1.5) * 0.07;
      const f = new THREE.Mesh(cap(0.0295, 0.05 * L[k], simple ? 3 : 4, rs), m); f.rotation.x = Math.PI / 2; f.position.z = -0.05 * L[k] - 0.012; base.add(f); this.group.add(base); this.fingers.push({ base });
    }
    this.thumb = new THREE.Group(); this.thumb.position.set(-side * 0.098, -0.012, -0.04);
    const t1 = new THREE.Mesh(cap(0.04, 0.04, simple ? 3 : 4, rs), m); t1.rotation.x = Math.PI / 2; t1.position.z = -0.045; this.thumb.add(t1); this.group.add(this.thumb);
    this.setCurl(this.curl);
  }
  // curl 0 = open and flat, 1 = tight fist
  setCurl(k) {
    this.curl = k;
    for (let i = 0; i < 4; i++) this.fingers[i].base.rotation.x = -k * 1.4 * (0.9 + i * 0.04);
    this.thumb.rotation.set(-k * 0.45 + 0.05, -this.side * (0.7 - k * 0.3), this.side * 0.2);
  }
  // fan the fingers apart (open hands in a jump or a fall) or bring them together
  setSpread(v) { for (let i = 0; i < 4; i++) this.fingers[i].base.rotation.y = (i - 1.5) * (0.07 + 0.2 * v); }
  setLOD() {}
  // fingers along `finger`, palm facing `palm` (directions in the parent's space)
  orient(finger, palm) {
    _Zv.copy(finger).multiplyScalar(-1).normalize(); _Y.copy(palm).multiplyScalar(-1); _Y.addScaledVector(_Zv, -_Y.dot(_Zv));
    if (_Y.lengthSq() < 1e-5) _Y.set(0, 1, 0); _Y.normalize(); _X.crossVectors(_Y, _Zv); _m.makeBasis(_X, _Y, _Zv); this.group.quaternion.setFromRotationMatrix(_m);
  }
}
