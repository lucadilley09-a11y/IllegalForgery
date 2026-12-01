// The player model, and a flat picture of the same character for menus.
//
// Chunky and flat-shaded: a tapered torso, box limbs, a square head with a drawn face and one of
// six hats. Everything is built from a look: { c: colour, h: hat, f: face, s: skin tone }.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PLAYER_COLORS, SKIN_TONES, cleanLook } from './config.js';

const INK = '#2b2433';
const SHIRT_SHADE = 0.82;

// ---- Faces ----

function drawFace(g, f, w, h) {
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = INK;
  g.fillStyle = INK;
  const u = w / 100;
  const eye = (x, y, rx = 5, ry = 7) => { g.beginPath(); g.ellipse(x * u, y * u, rx * u, ry * u, 0, 0, Math.PI * 2); g.fill(); };
  g.lineWidth = 5 * u;
  if (f === 0) { // smile
    eye(31, 40); eye(69, 40);
    g.beginPath(); g.arc(50 * u, 56 * u, 17 * u, 0.25 * Math.PI, 0.75 * Math.PI); g.stroke();
  } else if (f === 1) { // cool: dark glasses, small smirk
    g.fillRect(14 * u, 32 * u, 32 * u, 15 * u);
    g.fillRect(54 * u, 32 * u, 32 * u, 15 * u);
    g.fillRect(44 * u, 35 * u, 12 * u, 4 * u);
    g.beginPath(); g.moveTo(38 * u, 68 * u); g.quadraticCurveTo(54 * u, 76 * u, 66 * u, 64 * u); g.stroke();
  } else if (f === 2) { // worried
    eye(31, 44, 5, 6); eye(69, 44, 5, 6);
    g.lineWidth = 4 * u;
    g.beginPath(); g.moveTo(20 * u, 31 * u); g.lineTo(40 * u, 26 * u); g.moveTo(80 * u, 31 * u); g.lineTo(60 * u, 26 * u); g.stroke();
    g.beginPath(); g.moveTo(38 * u, 72 * u); g.quadraticCurveTo(44 * u, 64 * u, 50 * u, 72 * u); g.quadraticCurveTo(56 * u, 80 * u, 62 * u, 72 * u); g.stroke();
  } else if (f === 3) { // grumpy
    eye(31, 46, 5, 5); eye(69, 46, 5, 5);
    g.lineWidth = 5 * u;
    g.beginPath(); g.moveTo(18 * u, 30 * u); g.lineTo(42 * u, 38 * u); g.moveTo(82 * u, 30 * u); g.lineTo(58 * u, 38 * u); g.stroke();
    g.beginPath(); g.moveTo(36 * u, 70 * u); g.lineTo(64 * u, 70 * u); g.stroke();
  } else { // wink
    eye(31, 40);
    g.beginPath(); g.moveTo(58 * u, 42 * u); g.quadraticCurveTo(69 * u, 33 * u, 80 * u, 42 * u); g.stroke();
    g.beginPath(); g.arc(50 * u, 56 * u, 17 * u, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
  }
  g.restore();
}

const faceCache = new Map();
function faceTexture(f) {
  if (faceCache.has(f)) return faceCache.get(f);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  drawFace(c.getContext('2d'), f, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.shared = true; // kept for every character; never dispose it with one of them
  faceCache.set(f, t);
  return t;
}

// ---- The 3D model ----

const mat = (color, extra) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k);

const HAT_COLORS = ['#000000', '#8c2f39', '#1f1b24', '#6a6f55', '#7a5a3a', '#e56b9a'];

function addHat(head, h, cap) {
  const top = 0.22; // head half height
  const hat = new THREE.Group();
  const col = HAT_COLORS[h];
  if (h === 1) { // beret
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.25, 0.1, 9), mat(col));
    b.position.set(0.03, top + 0.05, 0);
    b.rotation.z = -0.12;
    const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.06, 5), mat(shade(col, 0.7)));
    stub.position.set(0.05, top + 0.12, 0);
    hat.add(b, stub);
  } else if (h === 2) { // top hat
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.04, 10), mat(col));
    brim.position.y = top + 0.02;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.3, 10), mat(col));
    crown.position.y = top + 0.19;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.222, 0.224, 0.06, 10), mat('#b23a48'));
    band.position.y = top + 0.08;
    hat.add(brim, crown, band);
  } else if (h === 3) { // flat cap
    const cr = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.09, 0.48), mat(col));
    cr.position.y = top + 0.04;
    const bill = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.2), mat(shade(col, 0.75)));
    bill.position.set(0, top + 0.02, -0.31);
    bill.rotation.x = 0.12;
    hat.add(cr, bill);
  } else if (h === 4) { // fedora
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.035, 10), mat(col));
    brim.position.y = top + 0.02;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 0.18, 10), mat(shade(col, 1.08)));
    crown.position.y = top + 0.12;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.227, 0.045, 10), mat('#2b2433'));
    band.position.y = top + 0.065;
    hat.add(brim, crown, band);
  } else if (h === 6) { // guard's peaked cap
    const cr = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.29, 0.13, 8), mat('#1f2a44'));
    cr.position.y = top + 0.065;
    const bill = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.2), mat('#141a2b'));
    bill.position.set(0, top + 0.015, -0.33);
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.03), mat('#e0b33c'));
    badge.position.set(0, top + 0.07, -0.285);
    hat.add(cr, bill, badge);
  } else if (h === 5) { // party cone
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.38, 7), mat(col));
    cone.position.y = top + 0.19;
    cone.rotation.z = 0.08;
    const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), mat('#f2b632'));
    pom.position.set(-0.015, top + 0.4, 0);
    hat.add(cone, pom);
  }
  if (cap) hat.position.y += cap;
  head.add(hat);
}

// A soft dark disc on the floor under a character, so people look planted instead of floating. One shared texture.
let shadowMat = null;
export function blobShadow() {
  if (!shadowMat) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grd.addColorStop(0, 'rgba(0,0,0,0.5)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    shadowMat.map.userData.shared = true;
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), shadowMat);
  m.rotation.x = -Math.PI / 2; m.position.y = 0.025; m.renderOrder = -1; m.userData.shadow = true;
  return m;
}

let limbMat = null;
// Folds the small bits of a limb (cuffs, shoes, ears, hair...) into one vertex-coloured mesh, so a
// character costs about ten draw calls instead of thirty. Big parts and decals stay as they were.
function mergeLimb(root, group) {
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const parts = [], dead = [];
  group.traverse((o) => {
    if (!o.isMesh || o.material.map || o.material.transparent) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const sz = o.geometry.boundingBox.getSize(new THREE.Vector3());
    if (Math.max(sz.x, sz.y, sz.z) >= 0.42 || Math.min(sz.x, sz.y, sz.z) < 0.04) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const n = g.attributes.position.count, col = new Float32Array(n * 3), c = o.material.color;
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    parts.push(g); dead.push(o);
  });
  if (parts.length < 2) { parts.forEach((g) => g.dispose()); return; }
  const geo = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  for (const o of dead) { o.parent.remove(o); o.geometry.dispose(); o.material.dispose(); }
  if (!limbMat) { limbMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }); limbMat.userData.shared = true; }
  group.add(new THREE.Mesh(geo, limbMat));
}

export function buildCharacter(lookIn, role, opts) {
  const look = cleanLook(lookIn);
  const guard = role === 'guard';
  const shirt = guard ? '#2f3f5e' : PLAYER_COLORS[look.c]; // guards wear the uniform
  const skin = SKIN_TONES[look.s];
  const pants = '#2f3a52';

  const root = new THREE.Group();
  const model = new THREE.Group();
  model.scale.setScalar(1.12);
  root.add(model);

  const legL = new THREE.Group(), legR = new THREE.Group();
  for (const [leg, x] of [[legL, -0.12], [legR, 0.12]]) {
    leg.position.set(x, 0.5, 0); // hip pivot
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.4, 0.21), mat(pants));
    l.position.y = -0.3;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.12, 0.34), mat(INK));
    shoe.position.set(0, -0.44, -0.05);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.36), mat('#d8d0c0'));
    sole.position.set(0, -0.495, -0.05);
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.22), mat(shade(pants, 0.7)));
    cuff.position.y = -0.485 + 0.06;
    leg.add(l, shoe, sole, cuff);
    model.add(leg);
  }

  const torso = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.31, 0.64, 6), mat(shirt));
  body.position.y = 0.82;
  body.rotation.y = Math.PI / 6;
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.315, 0.315, 0.07, 6), mat(INK));
  belt.position.y = 0.55;
  belt.rotation.y = Math.PI / 6;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.08, 6), mat(shade(shirt, SHIRT_SHADE)));
  collar.position.y = 1.16;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.03), mat('#d9b650'));
  buckle.position.set(0, 0.55, -0.31);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.1, 6), mat(shade(skin, 0.95)));
  neck.position.y = 1.2;
  torso.add(body, belt, collar, buckle, neck);
  if (guard) {
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.02), mat('#a82d3a'));
    tie.position.set(0, 0.92, -0.295);
    const badgeS = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, 0.025), mat('#e0b33c'));
    badgeS.position.set(0.14, 0.98, -0.29);
    torso.add(tie, badgeS);
    for (const x of [-0.32, 0.32]) { const ep = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.04, 0.17), mat('#e0b33c')); ep.position.set(x, 1.16, 0); torso.add(ep); }
  } else {
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.02), mat(shade(shirt, 0.82)));
    pocket.position.set(0.12, 0.95, -0.285);
    torso.add(pocket);
  }
  model.add(torso);

  const armL = new THREE.Group(), armR = new THREE.Group();
  for (const [arm, x] of [[armL, -0.4], [armR, 0.4]]) {
    arm.position.set(x, 1.08, 0); // shoulder pivot
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.3, 0.16), mat(shade(shirt, SHIRT_SHADE)));
    sleeve.position.y = -0.15;
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.17, 0.14), mat(skin));
    hand.position.y = -0.38;
    const cuffA = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.04, 0.18), mat(shade(shirt, 0.7)));
    cuffA.position.y = -0.3;
    arm.add(sleeve, cuffA, hand);
    model.add(arm);
  }

  const head = new THREE.Group();
  head.position.y = 1.4;
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.44), mat(skin));
  const earL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.1), mat(shade(skin, 0.92)));
  earL.position.set(-0.255, -0.01, 0);
  const earR = earL.clone();
  earR.position.x = 0.255;
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(0.4, 0.4),
    new THREE.MeshBasicMaterial({ map: faceTexture(look.f), transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  face.position.set(0, -0.01, -0.225); // front is -Z; the plane faces +Z by default
  face.rotation.y = Math.PI;
  head.add(skull, earL, earR, face);
  if (guard) addHat(head, 6);
  else if (look.h > 0) addHat(head, look.h);
  else {
    // no hat: a head of hair, one of a few styles and colours picked by the look
    const hairCol = ['#2a1d17', '#5a3a22', '#c79a45', '#8a3a24', '#d8d2c4', '#1b1f2a'][(look.c * 2 + look.s) % 6];
    const style = (look.c + look.s * 2) % 3;
    const hm = mat(hairCol);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.13, 0.48), hm); top.position.set(0, 0.25, 0.0);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, style === 1 ? 0.4 : 0.26, 0.1), hm); back.position.set(0, style === 1 ? 0.02 : 0.1, 0.25);
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.06, style === 1 ? 0.34 : 0.18, 0.38), hm); sideL.position.set(-0.27, style === 1 ? 0.05 : 0.14, 0.02);
    const sideR = sideL.clone(); sideR.position.x = 0.27;
    head.add(top, back, sideL, sideR);
    if (style === 2) { const tuft = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.16), hm); tuft.position.set(0, 0.36, -0.08); head.add(tuft); }
  }
  model.add(head);

  // The sketchpad, held up while someone is drawing.
  const pad = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 0.03), mat('#e6d7ae'));
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.38, 0.02), mat(INK));
  back.position.z = 0.02;
  pad.add(back, board);
  pad.position.set(0, 1.0, -0.36);
  pad.rotation.x = -0.3;
  pad.visible = false;
  model.add(pad);

  root.userData.rig = { armL, armR, legL, legR, torso, head, pad };
  if ((!opts || opts.merge !== false)) {
    root.updateMatrixWorld(true);
    for (const g of [legL, legR, torso, armL, armR, head]) mergeLimb(root, g);
  }
  root.userData.tagY = !guard && (look.h === 2 || look.h === 5) ? 2.55 : 2.25; // clear of the hat
  root.userData.look = look;
  root.add(blobShadow());
  return root;
}

// Walk cycle. phase advances while moving; amount eases to 0 at rest.
export function poseCharacter(root, phase, amount) {
  const r = root.userData.rig;
  const s = Math.sin(phase) * 0.7 * amount;
  r.legL.rotation.x = s;
  r.legR.rotation.x = -s;
  r.armL.rotation.x = r.pad.visible ? -1.15 : -s * 0.8;
  r.armR.rotation.x = r.pad.visible ? -1.15 : s * 0.8;
  r.torso.position.y = Math.abs(Math.cos(phase)) * 0.025 * amount;
  r.head.position.y = 1.4 + Math.abs(Math.cos(phase)) * 0.025 * amount;
}

// ---- Flat picture for menus ----

const HAT2D = (g, h, cx, top, s) => {
  const col = HAT_COLORS[h];
  g.fillStyle = col;
  g.strokeStyle = INK;
  g.lineWidth = Math.max(2, s * 0.04);
  g.lineJoin = 'round';
  const poly = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.stroke(); };
  if (h === 1) { g.beginPath(); g.ellipse(cx + s * 0.04, top - s * 0.02, s * 0.62, s * 0.2, -0.1, 0, Math.PI * 2); g.fill(); g.stroke(); g.fillStyle = INK; g.fillRect(cx + s * 0.04, top - s * 0.3, s * 0.07, s * 0.1); }
  else if (h === 2) { poly([[cx - s * 0.66, top + s * 0.02], [cx + s * 0.66, top + s * 0.02], [cx + s * 0.66, top - s * 0.06], [cx - s * 0.66, top - s * 0.06]]); poly([[cx - s * 0.38, top - s * 0.06], [cx + s * 0.38, top - s * 0.06], [cx + s * 0.36, top - s * 0.7], [cx - s * 0.36, top - s * 0.7]]); g.fillStyle = '#b23a48'; g.fillRect(cx - s * 0.38, top - s * 0.2, s * 0.76, s * 0.12); }
  else if (h === 3) { poly([[cx - s * 0.52, top + s * 0.02], [cx + s * 0.52, top + s * 0.02], [cx + s * 0.46, top - s * 0.2], [cx - s * 0.46, top - s * 0.2]]); poly([[cx - s * 0.6, top + s * 0.02], [cx - s * 0.1, top + s * 0.02], [cx - s * 0.16, top + s * 0.1], [cx - s * 0.58, top + s * 0.1]]); }
  else if (h === 4) { poly([[cx - s * 0.7, top + s * 0.02], [cx + s * 0.7, top + s * 0.02], [cx + s * 0.66, top - s * 0.06], [cx - s * 0.66, top - s * 0.06]]); poly([[cx - s * 0.4, top - s * 0.06], [cx + s * 0.4, top - s * 0.06], [cx + s * 0.3, top - s * 0.4], [cx - s * 0.3, top - s * 0.4]]); g.fillStyle = INK; g.fillRect(cx - s * 0.4, top - s * 0.14, s * 0.8, s * 0.08); }
  else if (h === 5) { poly([[cx - s * 0.36, top + s * 0.02], [cx + s * 0.36, top + s * 0.02], [cx + s * 0.02, top - s * 0.82]]); g.fillStyle = '#f2b632'; g.beginPath(); g.arc(cx + s * 0.02, top - s * 0.84, s * 0.1, 0, Math.PI * 2); g.fill(); g.stroke(); }
};

// Draws the head and shoulders of a look into a canvas of any size.
export function drawLook(canvas, lookIn) {
  const look = cleanLook(lookIn);
  const g = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  g.clearRect(0, 0, W, H);
  const s = Math.min(W, H * 0.9);
  const cx = W / 2;
  const headTop = H * 0.3, hs = s * 0.5;
  g.lineWidth = Math.max(2, s * 0.04);
  g.strokeStyle = INK;
  g.lineJoin = 'round';
  // shoulders
  g.fillStyle = PLAYER_COLORS[look.c];
  g.beginPath();
  g.moveTo(cx - s * 0.46, H); g.lineTo(cx - s * 0.4, H * 0.76); g.quadraticCurveTo(cx - s * 0.3, H * 0.68, cx - s * 0.12, H * 0.66);
  g.lineTo(cx + s * 0.12, H * 0.66); g.quadraticCurveTo(cx + s * 0.3, H * 0.68, cx + s * 0.4, H * 0.76); g.lineTo(cx + s * 0.46, H);
  g.closePath(); g.fill(); g.stroke();
  // head
  g.fillStyle = SKIN_TONES[look.s];
  g.beginPath(); g.roundRect(cx - hs / 2, headTop, hs, hs * 0.96, hs * 0.12); g.fill(); g.stroke();
  g.fillStyle = SKIN_TONES[look.s];
  g.fillRect(cx - hs * 0.14, headTop + hs * 0.94, hs * 0.28, H * 0.06);
  g.save();
  g.translate(cx - hs * 0.42, headTop + hs * 0.06);
  drawFace(g, look.f, hs * 0.84, hs * 0.84);
  g.restore();
  if (look.h > 0) HAT2D(g, look.h, cx, headTop + hs * 0.03, hs);
}

// Paintings carried in plain view, hung on the back. textures: one per painting.
export function setCarry(root, textures) {
  const model = root.children[0];
  if (root.userData.carryGroup) {
    root.userData.carryGroup.traverse((o) => { if (o.material) o.material.dispose(); if (o.geometry) o.geometry.dispose(); });
    model.remove(root.userData.carryGroup);
  }
  const g = new THREE.Group();
  textures.slice(0, 5).forEach((tex, i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.03), new THREE.MeshLambertMaterial({ map: tex, flatShading: true }));
    m.position.set((i - 2) * 0.05, 1.0 + (i % 2) * 0.04, 0.33 + i * 0.035);
    m.rotation.set(0.05, Math.PI, (i - 2) * 0.05);
    g.add(m);
  });
  model.add(g);
  root.userData.carryGroup = g;
}
