// The scout: a soft, round-headed bean in flat colour, with big simple eyes and chunky mitten hands.
// The same body is used for the first-person arms and for the full character other players will see.
import * as THREE from 'three';

const Z = new THREE.Vector3(0, 0, 1);
const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
const INK = 0x2a2420;

export function scoutColors(hex) {
  const c = new THREE.Color(hex);
  const dark = c.clone().multiplyScalar(0.78);
  return { skin: c, dark };
}

// A limb: a capsule from a to b with a round mitten at b. Returns { group, set(a, b) }.
export function makeLimb(color, r = 0.085, handR = 0.125) {
  const group = new THREE.Group();
  const seg = new THREE.Mesh(new THREE.CapsuleGeometry(r, 1, 6, 14), mat(color));
  seg.rotation.x = Math.PI / 2; // lies along +z
  const holder = new THREE.Group(); holder.add(seg);
  const hand = new THREE.Mesh(new THREE.SphereGeometry(handR, 16, 12), mat(color));
  hand.scale.set(1, 0.9, 1.1);
  const thumb = new THREE.Mesh(new THREE.SphereGeometry(handR * 0.45, 10, 8), mat(color));
  hand.add(thumb); thumb.position.set(handR * 0.8, -handR * 0.1, -handR * 0.3);
  group.add(holder, hand);
  const A = new THREE.Vector3(), B = new THREE.Vector3();
  return {
    group, hand,
    set(a, b) {
      A.copy(a); B.copy(b);
      const len = Math.max(0.05, A.distanceTo(B));
      holder.position.copy(A).lerp(B, 0.5);
      holder.quaternion.setFromUnitVectors(Z, B.clone().sub(A).normalize());
      seg.scale.set(1, len / (1 + 2 * r), 1);
      hand.position.copy(B);
    },
  };
}

export function buildScout(hex = 0xe3b23c) {
  const { skin, dark } = scoutColors(hex);
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.36, 4, 10), mat(skin));
  body.position.y = 0.72; body.scale.set(1, 1, 0.9);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), mat(skin.clone().lerp(new THREE.Color(0xfff2cc), 0.25)));
  belly.position.set(0, 0.64, -0.16); belly.scale.set(1, 1.1, 0.5);
  const head = new THREE.Group(); head.position.y = 1.32;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 9), mat(skin));
  skull.scale.set(1.06, 0.98, 1);
  head.add(skull);
  for (const x of [-0.12, 0.12]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), mat(0xf4efe4));
    eye.position.set(x, 0.04, -0.285); eye.scale.set(1, 1.15, 0.5);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), mat(INK));
    pupil.position.set(x * 0.9, 0.035, -0.325); pupil.scale.set(1, 1.2, 0.5);
    head.add(eye, pupil);
  }
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 5, 10, Math.PI), mat(INK));
  mouth.position.set(0, -0.1, -0.325); mouth.rotation.z = Math.PI; head.add(mouth);
  const ear = (x) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.075, 7, 6), mat(dark)); e.position.set(x, 0.06, 0); return e; };
  head.add(ear(-0.34), ear(0.34));
  const arms = [makeLimb(skin), makeLimb(skin)], legs = [makeLimb(dark, 0.1, 0.13), makeLimb(dark, 0.1, 0.13)];
  root.add(body, belly, head, ...arms.map((a) => a.group), ...legs.map((l) => l.group));
  root.userData.rig = { body, head, arms, legs, belly };
  return root;
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// mode: 'idle' | 'walk' | 'climb' | 'fall'. t: seconds. phase: gait or climb phase. All procedural, no clips.
export function poseScout(root, mode, t, phase) {
  const { body, head, arms, legs } = root.userData.rig;
  const sh = [V(-0.3, 1.0, 0), V(0.3, 1.0, 0)], hip = [V(-0.14, 0.42, 0), V(0.14, 0.42, 0)];
  const breathe = Math.sin(t * 1.8) * 0.012;
  body.position.y = 0.72 + breathe; head.position.y = 1.32 + breathe * 1.5;
  head.rotation.set(0, 0, 0); body.rotation.set(0, 0, 0);
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1, s = Math.sin(phase + (i ? Math.PI : 0)), c = Math.cos(phase + (i ? Math.PI : 0));
    let hand, foot;
    if (mode === 'walk') {
      hand = V(side * 0.34, 0.62 + Math.abs(c) * 0.03, -s * 0.28);
      foot = V(side * 0.14, 0.04 + Math.max(0, c) * 0.1, -s * 0.3);
      body.position.y += Math.abs(c) * 0.03;
    } else if (mode === 'climb') {
      // reach up and over the head, one hand then the other; knees drawn up
      hand = V(side * 0.3, 1.75 + s * 0.22, -0.4);
      foot = V(side * 0.15, 0.2 + (c > 0 ? 0.18 : 0) + c * 0.1, -0.22);
      body.position.z = -0.12; body.rotation.x = -0.15; head.rotation.x = 0.35;
    } else if (mode === 'fall') {
      hand = V(side * 0.62, 1.55 + Math.sin(t * 14 + i * 2) * 0.12, 0);
      foot = V(side * 0.18, 0.12 + Math.sin(t * 12 + i) * 0.06, 0);
    } else {
      hand = V(side * 0.34, 0.62 + Math.sin(t * 1.8 + i) * 0.015, -0.04);
      foot = V(side * 0.14, 0.04, 0);
    }
    if (mode !== 'climb') body.position.z = 0;
    arms[i].set(sh[i], hand); legs[i].set(hip[i], foot);
  }
}
