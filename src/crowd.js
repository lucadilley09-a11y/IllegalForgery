// Visitors: background characters that give forgers cover.
// Nothing here is sent over the network. A visitor's place is a pure function of the shared seed and the
// time since the round began, so every player sees the same crowd for free.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildCharacter } from './character.js';
import { PLAYER_COLORS, HAT_NAMES, FACE_NAMES, SKIN_TONES, seededRandom } from './config.js';

// A completely random outfit, from the same pool the players choose from.
export function randomLook(rand = Math.random) {
  const pick = (n) => Math.floor(rand() * n);
  return { c: pick(PLAYER_COLORS.length), h: pick(HAT_NAMES.length), f: pick(FACE_NAMES.length), s: pick(SKIN_TONES.length) };
}

const crowdMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const eyeColor = new THREE.Color('#1c1722');

// One merged mesh for a whole character, so a visitor costs a single draw call.
export function bakeCharacter(look, outlineMat) {
  const root = buildCharacter(look, 'forger');
  root.updateMatrixWorld(true);
  const parts = [];
  root.traverse((o) => {
    if (!o.isMesh || o.material.map || o.material.transparent) return;
    if (o === root.userData.rig.pad) return;
    let inPad = false;
    for (let p = o.parent; p; p = p.parent) if (p === root.userData.rig.pad) inPad = true;
    if (inPad) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
    g.applyMatrix4(o.matrixWorld);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    const c = o.material.color;
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    parts.push(g);
  });
  // two eyes and a mouth in place of the drawn face
  const head = root.userData.rig.head;
  const hp = new THREE.Vector3();
  head.getWorldPosition(hp);
  for (const [x, y, w, h] of [[-0.11, 0.04, 0.07, 0.09], [0.11, 0.04, 0.07, 0.09], [0, -0.1, 0.16, 0.04]]) {
    const g = new THREE.BoxGeometry(w, h, 0.02).toNonIndexed();
    g.translate(hp.x + x, hp.y + y, hp.z - 0.23);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = eyeColor.r; col[i * 3 + 1] = eyeColor.g; col[i * 3 + 2] = eyeColor.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    parts.push(g);
  }
  const geo = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  const mesh = new THREE.Mesh(geo, crowdMat);
  if (outlineMat) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 35), outlineMat));
  return mesh;
}

// Where visitors may walk: loops inside each room, clear of furniture and doorways.
export const ZONES = [
  { x0: -13.2, x1: -6.8, z0: -13.4, z1: -4.6, w: 2 },   // west gallery
  { x0: -3.8, x1: 3.8, z0: -13.4, z1: -4.6, w: 2 },     // central gallery
  { x0: 6.8, x1: 13.2, z0: -13.4, z1: -4.6, w: 2 },     // east gallery
  { x0: -12.5, x1: 12.5, z0: -1.9, z1: 1.9, w: 3 },     // main hall
  { x0: -1.2, x1: 1.2, z0: 5, z1: 13, w: 1 },           // lobby
];

export function makeRoutes(count, seed, zones = ZONES) {
  const rand = seededRandom(seed >>> 0);
  const total = zones.reduce((a, z) => a + z.w, 0);
  const routes = [];
  for (let i = 0; i < count; i++) {
    let r = rand() * total, zone = zones[0];
    for (const z of zones) { if (r < z.w) { zone = z; break; } r -= z.w; }
    const inset = rand() * 0.5;
    const x0 = zone.x0 + inset, x1 = zone.x1 - inset, z0 = zone.z0 + inset * 0.5, z1 = zone.z1 - inset * 0.5;
    const perim = 2 * ((x1 - x0) + (z1 - z0));
    routes.push({
      x0, x1, z0, z1, perim, fl: zone.fl | 0,
      dir: rand() < 0.5 ? 1 : -1,
      phase: rand() * perim,
      v: 0.9 + rand() * 0.5,
      wob: 0.6 + rand() * 0.5,       // how much the pace changes
      w: 0.25 + rand() * 0.2,        // how quickly
      ph: rand() * 6.28,
      look: randomLook(rand),
    });
  }
  return routes;
}

function onLoop(r, s) {
  s = ((s % r.perim) + r.perim) % r.perim;
  const w = r.x1 - r.x0, h = r.z1 - r.z0;
  if (s < w) return [r.x0 + s, r.z0];
  s -= w;
  if (s < h) return [r.x1, r.z0 + s];
  s -= h;
  if (s < w) return [r.x1 - s, r.z1];
  s -= w;
  return [r.x0, r.z1 - s];
}

// Position and heading at t seconds. The pace swells and slows, so visitors seem to stop and look.
export function routePose(r, t) {
  const along = (tt) => r.dir * (r.v * tt + r.wob * Math.sin(r.w * tt + r.ph) * (r.v / r.w) * 0.6) + r.phase;
  const [x, z] = onLoop(r, along(t));
  const [x2, z2] = onLoop(r, along(t + 0.15));
  const moving = Math.hypot(x2 - x, z2 - z) > 0.012;
  return { x, z, yaw: Math.atan2(-(x2 - x), -(z2 - z)), moving };
}
