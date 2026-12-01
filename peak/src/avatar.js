// A scout's full body (our own design in the same family as the reference: round head, big ringed eyes, thick sausage limbs).
// Used for teammates, and for the lobby preview. Posed every frame from a few numbers (speed, mode), no animation files.
import * as THREE from 'three';
import { mulberry32 } from './rng.js';

const Z = new THREE.Vector3(0, 0, 1), V = (x, y, z) => new THREE.Vector3(x, y, z);
const SKINS = [0xe9682b, 0x2fa6a0, 0xe84f87, 0xe6b82d];
const SHIRTS = [0x2e6fb5, 0xf2efe4, 0x6b4aa8, 0x3f8f4e];
const mat = (c) => new THREE.MeshLambertMaterial({ color: c });

function limb(r, color) {
  const g = new THREE.Group(), s = new THREE.Mesh(new THREE.CapsuleGeometry(r, 1, 5, 10), mat(color)); s.rotation.x = Math.PI / 2; const h = new THREE.Group(); h.add(s); g.add(h);
  const end = new THREE.Mesh(new THREE.SphereGeometry(r * 1.18, 10, 8), mat(color)); g.add(end);
  return { g, h, s, end, r, set(a, b) { const len = Math.max(0.05, a.distanceTo(b)); h.position.copy(a).lerp(b, 0.5); h.quaternion.setFromUnitVectors(Z, b.clone().sub(a).normalize()); s.scale.set(1, len / (1 + 2 * r), 1); end.position.copy(b); } };
}

export class Avatar {
  constructor(index = 0, name = 'Scout') {
    this.root = new THREE.Group(); this.index = index; this.t = Math.random() * 10; this.gait = 0; this.name = name;
    const skin = SKINS[index % 4], shirt = SHIRTS[index % 4];
    this.body = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.34, 6, 12), mat(shirt)); this.body.position.y = 0.78; this.body.scale.set(1, 1, 0.88);
    this.head = new THREE.Group(); this.head.position.y = 1.4;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), mat(skin)); skull.scale.set(1.04, 1, 1); this.head.add(skull);
    for (const x of [-0.14, 0.14]) {
      const ring = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), mat(0x1c2a3a)); ring.position.set(x, 0.05, -0.3); ring.scale.set(1, 1.1, 0.5);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), mat(0xffffff)); eye.position.set(x, 0.05, -0.325); eye.scale.set(1, 1.1, 0.5);
      const pup = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), mat(0x1c2a3a)); pup.position.set(x * 0.9, 0.045, -0.352); pup.scale.set(1, 1.1, 0.5);
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), mat(new THREE.Color(skin).multiplyScalar(0.8).getHex())); cheek.position.set(x * 1.45, -0.1, -0.3); cheek.scale.set(1, 0.7, 0.4);
      this.head.add(ring, eye, pup, cheek);
    }
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 5, 10, Math.PI), mat(0x1c2a3a)); mouth.position.set(0, -0.11, -0.335); mouth.rotation.z = Math.PI; this.head.add(mouth);
    const hat = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 8, 0, 6.283, 0, 1.05), mat([0x6fae3a, 0xd9c8a0, 0xc43a4c, 0x5a7ad0][index % 4])); hat.position.y = 0.06; hat.scale.set(1.03, 1, 1.03); this.head.add(hat);
    this.arms = [limb(0.1, skin), limb(0.1, skin)]; this.legs = [limb(0.115, new THREE.Color(shirt).multiplyScalar(0.7).getHex()), limb(0.115, new THREE.Color(shirt).multiplyScalar(0.7).getHex())];
    this.pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.2), mat(0xd9692e)); this.pack.position.set(0, 0.85, 0.27);
    this.root.add(this.body, this.head, this.pack, ...this.arms.map((a) => a.g), ...this.legs.map((l) => l.g));
    this.label = this._label(name); this.label.position.y = 2.05; this.root.add(this.label);
    this.root.traverse((o) => { if (o.isMesh) { o.castShadow = false; } });
  }
  _label(text) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const g = cv.getContext('2d'); g.font = "700 34px 'Fredoka Variable', sans-serif"; g.textAlign = 'center'; g.lineWidth = 8; g.strokeStyle = '#18200f'; g.fillStyle = '#efe7cf'; g.strokeText(text, 128, 42); g.fillText(text, 128, 42);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, fog: false })); s.scale.set(1.3, 0.33, 1); s.renderOrder = 20; return s;
  }
  // state: { speed, mode, climbing wall normal not needed } ; dt seconds
  pose(dt, speed, mode) {
    this.t += dt; this.gait += dt * (4 + speed * 1.5) * (speed > 0.3 ? 1 : 0);
    const sh = [V(-0.34, 1.02, 0), V(0.34, 1.02, 0)], hip = [V(-0.15, 0.5, 0), V(0.15, 0.5, 0)], br = Math.sin(this.t * 1.8) * 0.01;
    this.body.position.y = 0.78 + br; this.head.position.y = 1.4 + br * 1.5; this.head.rotation.set(0, 0, 0); this.body.rotation.set(0, 0, 0); this.root.rotation.x = 0; this.pack.position.set(0, 0.85, 0.27);
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1, ph = this.gait + (i ? Math.PI : 0), s = Math.sin(ph), c = Math.cos(ph); let hand, foot;
      if (mode === 'climb') { // reaching up, alternating; knees drawn up
        const t2 = this.t * 2.2 + (i ? Math.PI : 0); hand = V(side * 0.32, 1.7 + Math.sin(t2) * 0.2, -0.4); foot = V(side * 0.16, 0.22 + Math.max(0, Math.cos(t2)) * 0.2, -0.28); this.body.rotation.x = -0.12; this.head.rotation.x = 0.3;
      } else if (mode === 'air') { hand = V(side * 0.62, 1.5 + Math.sin(this.t * 13 + i * 2) * 0.1, -0.1); foot = V(side * 0.18, 0.2 + Math.sin(this.t * 11 + i) * 0.07, 0); }
      else if (mode === 'down') { hand = V(side * 0.5, 0.2, -0.3); foot = V(side * 0.2, 0.1, 0.2); this.root.rotation.x = -1.35; }
      else { const w = Math.min(1.4, speed / 4); hand = V(side * 0.4, 0.66 + Math.abs(c) * 0.03 * w, -s * 0.3 * w - 0.04); foot = V(side * 0.15, 0.1 + Math.max(0, c) * 0.14 * w, -s * 0.34 * w); this.body.position.y += Math.abs(c) * 0.03 * w; }
      this.arms[i].set(sh[i], hand); this.legs[i].set(hip[i], foot);
    }
  }
}
