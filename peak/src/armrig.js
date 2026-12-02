// The Blender-made arms: each arm (shoulder to fingertips, with a smooth mitten hand) is ONE skinned mesh on a real bone rig made in Blender
// (upper arm, forearm, hand, four fingers and a thumb). The game still decides where the shoulder, elbow, wrist and hand point (its own animation
// and IK); this just poses the bones to match, so the arm bends smoothly at the elbow and the fingers really curl and spread.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { toonMat } from './toon.js';

const protos = {};
const URLS = { a: new URL('./assets/scout_arms_a.glb', import.meta.url).href, f: new URL('./assets/scout_arms_f.glb', import.meta.url).href };
export async function loadArmRigs() {
  for (const k of Object.keys(URLS)) { try { const g = await new GLTFLoader().loadAsync(URLS[k]); g.scene.updateMatrixWorld(true); protos[k] = g.scene; } catch (e) { console.warn('arm rig failed to load, using the built-in arms', e); } }
}
export const armRigReady = (k) => !!protos[k];

const _m = new THREE.Matrix4(), _pi = new THREE.Matrix4(), _one = new THREE.Vector3(1, 1, 1), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3(), _bm = new THREE.Matrix4();
// the orientation whose fingers point along `finger` with the palm facing `palm` (same convention as the game's hand)
function basis(finger, palm, out) { _Z.copy(finger).multiplyScalar(-1).normalize(); _Y.copy(palm).multiplyScalar(-1); _Y.addScaledVector(_Z, -_Y.dot(_Z)); if (_Y.lengthSq() < 1e-5) _Y.set(0, 1, 0); _Y.normalize(); _X.crossVectors(_Y, _Z); _bm.makeBasis(_X, _Y, _Z); return out.setFromRotationMatrix(_bm); }
function setWorld(bone, P, Q) { bone.parent.updateWorldMatrix(true, false); _m.compose(P, Q, _one); _pi.copy(bone.parent.matrixWorld).invert(); _m.premultiply(_pi); _m.decompose(bone.position, bone.quaternion, bone.scale); bone.updateMatrixWorld(false); }

export class ArmRig {
  constructor(kind, skinHex, shirtHex) {
    this.root = cloneSkinned(protos[kind]); this.root.updateMatrixWorld(true); const byName = {}; this.root.traverse((o) => { if (o.isBone) byName[o.name] = o; });
    const skin = new THREE.Color(skinHex), shirt = new THREE.Color(shirtHex);
    this.root.traverse((o) => { if (!o.isSkinnedMesh) return; o.frustumCulled = false; o.geometry = o.geometry.clone();
      const p = o.geometry.attributes.position, col = new Float32Array(p.count * 3), top = 0.98, cut = 0.98 - 0.3 * 0.66;       // the sleeve covers the top of the arm
      for (let i = 0; i < p.count; i++) { const k = Math.min(1, Math.max(0, (cut - p.getY(i)) / 0.03)); col[i * 3] = shirt.r + (skin.r - shirt.r) * k; col[i * 3 + 1] = shirt.g + (skin.g - shirt.g) * k; col[i * 3 + 2] = shirt.b + (skin.b - shirt.b) * k; } void top;
      o.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3)); o.material = toonMat({ color: 0xffffff, vertexColors: true }); });
    this.sides = [0, 1].map((i) => new Side(byName, i ? 'R' : 'L', i ? 1 : -1));
  }
}
class Side {
  constructor(B, n, side) {
    this.side = side; this.g = new THREE.Group(); const up = B['upper_arm' + n], fo = B['forearm' + n], ha = B['hand' + n]; this.b = { up, fo, ha, fi: [1, 2, 3, 4].map((k) => B['finger' + k + 'a' + n]), fi2: [1, 2, 3, 4].map((k) => B['finger' + k + 'b' + n]), th: B['thumba' + n], th2: B['thumbb' + n] };
    const pw = (o, v) => o.getWorldPosition(v), qw = (o) => o.getWorldQuaternion(new THREE.Quaternion());
    this.rUp = pw(up, new THREE.Vector3()); this.rFo = pw(fo, new THREE.Vector3()); this.rHa = pw(ha, new THREE.Vector3());
    this.dUp = this.rFo.clone().sub(this.rUp).normalize(); this.dFo = this.rHa.clone().sub(this.rFo).normalize();
    this.qUp = qw(up); this.qFo = qw(fo); this.qHa = qw(ha);
    const fp = new THREE.Vector3(); for (const f of this.b.fi) fp.add(pw(f, new THREE.Vector3())); fp.multiplyScalar(0.25); const fdir = fp.sub(this.rHa).normalize();
    this.qBasis = basis(fdir, new THREE.Vector3(-side, 0, 0), new THREE.Quaternion());            // the palm faces the body at rest
    this.fl = [...this.b.fi, ...this.b.fi2, this.b.th, this.b.th2].map((f) => { const wq = qw(f), inv = wq.clone().invert(); return { f, rest: f.quaternion.clone(), curlAxis: new THREE.Vector3(0, 0, 1).applyQuaternion(inv), spreadAxis: new THREE.Vector3(1, 0, 0).applyQuaternion(inv) }; });
    this.sh = new THREE.Vector3(); this.el = new THREE.Vector3(); this.ha = new THREE.Vector3(); this.q = new THREE.Quaternion();
  }
  lod() {}       // the rigged arm is a single light mesh at every distance
  set(sh, el, ha) { this.sh.copy(sh); this.el.copy(el); this.ha.copy(ha); }
  // pose every bone: the arm bones from the three joints, the hand from the finger/palm directions, and the fingers from the curl and spread
  commit(h) {
    _v.copy(this.el).sub(this.sh).normalize(); setWorld(this.b.up, this.sh, this.q.setFromUnitVectors(this.dUp, _v).multiply(this.qUp));
    _w.copy(this.ha).sub(this.el).normalize(); setWorld(this.b.fo, this.el, this.q.setFromUnitVectors(this.dFo, _w).multiply(this.qFo));
    basis(h.f, h.p, _q2); _q2.multiply(_q.copy(this.qBasis).invert()); setWorld(this.b.ha, this.ha, this.q.copy(_q2).multiply(this.qHa));
    for (let i = 0; i < this.fl.length; i++) { const F = this.fl[i], th = i >= 8, distal = i >= 4 && i < 8 || i === 9, ang = -this.side * h.curl * (th ? (distal ? 0.9 : 0.6) : (distal ? 1.5 : 1.1)), sp = (th || distal) ? 0 : (i - 1.5) * 0.2 * h.spread * this.side * -1;
      F.f.quaternion.copy(F.rest).multiply(_q.setFromAxisAngle(F.curlAxis, ang)).multiply(_q2.setFromAxisAngle(F.spreadAxis, sp)); }
  }
}
// stands in for the Hand class: remembers where the fingers point, which way the palm faces, and how curled and spread the hand is
export class HandProxy {
  constructor() { this.group = new THREE.Group(); this.f = new THREE.Vector3(0, -1, 0); this.p = new THREE.Vector3(-1, 0, 0); this.curl = 0.3; this.spread = 0; }
  setCurl(k) { this.curl = k; } setSpread(v) { this.spread = v; } setLOD() {}
  orient(finger, palm) { this.f.copy(finger); this.p.copy(palm); basis(finger, palm, this.group.quaternion); }
}
