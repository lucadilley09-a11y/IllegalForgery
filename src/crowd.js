// Visitors: background characters that give forgers cover.
// Nothing here is sent over the network. A visitor's place is a pure function of the shared seed and the
// time since the round began, so every player sees the same crowd for free.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildCharacter, blobShadow } from './character.js';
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
  const root = buildCharacter(look, 'forger', { merge: false });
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
  mesh.add(blobShadow());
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

export function makeRoutes(count, seed, zones = ZONES, slots = []) {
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
      pace: 0.9 + rand() * 0.25,      // this person's natural walking speed, as a factor
      rng: seededRandom((seed ^ (i * 2654435761)) >>> 0),
      segs: [], end: 0, endD: 0, cur: 0, stops: [],
      ph: rand() * 6.28,
      look: randomLook(rand),
    });
  }
  // Where along each loop a visitor can stand to look at a painting (a painting within a couple of metres of the path).
  for (const r of routes) {
    const step = 0.25, n = Math.max(8, Math.round(r.perim / step));
    for (const sl of slots) {
      if ((sl.fl | 0) !== r.fl) continue;
      let best = -1, bd = 2.3;
      for (let i = 0; i < n; i++) {
        const [x, z] = onLoop(r, (i / n) * r.perim);
        const d = Math.hypot(x - sl.x, z - sl.z);
        if (d < bd) { bd = d; best = i; }
      }
      if (best >= 0 && bd > 0.9) r.stops.push({ s: (best / n) * r.perim, x: sl.x, z: sl.z });
    }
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

// A visitor's day is a string of short stretches: walk, stop and look at a painting, stroll, now and then a jog.
// They are made in order from the route's own seeded generator, so everyone sees the same thing at the same time.
// Speeds match what a player can do (walk 3.8, run 6.2), so a forger moving normally looks like any visitor.
function extend(r, t) {
  while (r.end < t + 2) {
    const k = r.rng();
    let kind, dur, v, face;
    const last = r.segs.length ? r.segs[r.segs.length - 1].kind : '';
    if (last === 'approach') {
      const st = r.segs[r.segs.length - 1].stop;
      kind = 'pause'; dur = 3 + r.rng() * 6; v = 0; face = st;      // standing in front of a painting
    } else if (r.stops.length && r.rng() < 0.6) {
      // walk to a painting and look at it
      const st = r.stops[Math.floor(r.rng() * r.stops.length)];
      const cur = r.phase + r.dir * r.endD;
      let delta = (((r.dir * (st.s - cur)) % r.perim) + r.perim) % r.perim;
      let sign = 1;
      if (delta > r.perim / 2) { delta = r.perim - delta; sign = -1; }   // shorter to go the other way round
      delta = Math.max(delta, 0.01);
      const sp = (2.4 + r.rng() * 1.0) * r.pace;
      kind = 'approach'; v = sign * sp; dur = delta / sp;
      r.segs.push({ kind, t0: r.end, t1: r.end + dur, d0: r.endD, v, stop: st });
      r.end += dur; r.endD += v * dur;
      continue;
    } else if (last !== 'pause' && k < 0.3) { kind = 'pause'; dur = 2 + r.rng() * 5; v = 0; }
    else if (k < 0.4) { kind = 'jog'; dur = 1.5 + r.rng() * 2.5; v = (4.3 + r.rng() * 1.5); }
    else if (k < 0.55) { kind = 'stroll'; dur = 3 + r.rng() * 5; v = (1.3 + r.rng() * 0.6); }
    else { kind = 'walk'; dur = 4 + r.rng() * 7; v = (2.6 + r.rng() * 1.1) * r.pace; }
    if (kind !== 'pause' && r.rng() < 0.25) v = -v; // now and then turn round and go back the way they came
    r.segs.push({ kind, t0: r.end, t1: r.end + dur, d0: r.endD, v, face });
    r.end += dur; r.endD += v * dur;
  }
}

function segAt(r, t) {
  extend(r, t);
  let i = r.cur;
  if (i >= r.segs.length || r.segs[i].t0 > t) i = 0;
  while (r.segs[i].t1 <= t) i++;
  r.cur = i;
  return r.segs[i];
}

const along = (r, t) => { const g = segAt(r, t); return r.dir * (g.d0 + g.v * (t - g.t0)) + r.phase; };

// Position and heading at t seconds. Stopped visitors turn to face the nearest wall, as if reading a label.
export function routePose(r, t) {
  const g = segAt(r, t);
  const [x, z] = onLoop(r, along(r, t));
  const moving = g.v !== 0;
  const ahead = onLoop(r, along(r, t + 0.2) + (moving ? 0 : r.dir * 0.2));
  const walkYaw = Math.atan2(-(ahead[0] - x), -(ahead[1] - z));
  let yaw = walkYaw;
  if (!moving) {
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    const wx = Math.abs(x - cx) / ((r.x1 - r.x0) / 2 || 1), wz = Math.abs(z - cz) / ((r.z1 - r.z0) / 2 || 1);
    const outward = wx > wz ? Math.atan2(-(x - cx), 0) : Math.atan2(0, -(z - cz));
    const face = g.face ? Math.atan2(-(g.face.x - x), -(g.face.z - z)) : outward;
    const k = Math.min(1, (t - g.t0) / 0.5);
    const dy = Math.atan2(Math.sin(face - walkYaw), Math.cos(face - walkYaw));
    yaw = walkYaw + dy * k;
  }
  return { x, z, yaw, moving, fast: g.kind === 'jog' };
}

// ---------------------------------------------------------------------------
// The whole crowd in a handful of draw calls.
// Visitors come in a few outfits ("archetypes"). Every visitor in the same outfit is one instance of one shared mesh,
// drawn with a slightly bigger dark copy behind it as the outline, and all the floor shadows are one more instanced
// mesh. So 10 visitors or 200 cost about the same number of draw calls, and the ones far away or behind you are skipped.
// ---------------------------------------------------------------------------

export function makeCrowd(count, seed, zones, outlineColor, slots = []) {
  const bobbing = true;
  const routes = makeRoutes(count, seed, zones, slots);
  const na = Math.max(1, Math.min(14, count));
  const rand = seededRandom((seed ^ 0x5bd1e995) >>> 0);
  const looks = Array.from({ length: na }, () => randomLook(rand));
  const items = routes.map((route, i) => { route.arch = i % na; route.look = looks[route.arch]; return { route, x: 0, z: 0, yaw: 0, fl: route.fl, vis: false }; });
  const hullMat = new THREE.MeshBasicMaterial({ color: outlineColor, side: THREE.BackSide });
  const meshes = [];
  const groups = looks.map((look, a) => {
    const n = items.filter((it) => it.route.arch === a).length;
    const baked = bakeCharacter(look, null);
    const geo = baked.geometry;
    baked.children.forEach((c) => { if (c.geometry) c.geometry.dispose(); });
    const body = new THREE.InstancedMesh(geo, crowdMat, Math.max(1, n));
    const hull = new THREE.InstancedMesh(geo, hullMat, Math.max(1, n));
    for (const m of [body, hull]) { m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); meshes.push(m); }
    return { body, hull, mine: items.filter((it) => it.route.arch === a), k: 0 };
  });
  const sh = blobShadow();
  const shadows = new THREE.InstancedMesh(sh.geometry, sh.material, Math.max(1, count));
  sh.geometry.rotateX(-Math.PI / 2); // lay the disc flat: instances then only carry a position
  shadows.frustumCulled = false; shadows.count = 0; shadows.renderOrder = -1; shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  meshes.push(shadows);

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), SH = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);
  let t0 = performance.now();
  return {
    items, meshes,
    restart() { t0 = performance.now(); },
    // me: { x, z, fl }, camYaw: the way the camera faces. FH: floor height.
    update(now, me, camYaw, FH) {
      const t = (now - t0) / 1000;
      const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
      for (const g of groups) g.k = 0;
      let sk = 0;
      for (const it of items) {
        const p = routePose(it.route, t);
        it.x = p.x; it.z = p.z; it.yaw = p.yaw;
        const dx = p.x - me.x, dz = p.z - me.z, d2 = dx * dx + dz * dz;
        const sameFloor = it.route.fl === (me.fl | 0);
        // far away, on another floor, or well behind the camera: not drawn
        it.vis = d2 < 26 * 26 && (sameFloor || d2 < 12 * 12) && (d2 < 16 || dx * fx + dz * fz > -2);
        if (!it.vis) continue;
        const g = groups[it.route.arch];
        const hop = bobbing && p.moving ? Math.abs(Math.sin(t * (p.fast ? 13 : 9) + it.route.ph)) * (p.fast ? 0.06 : 0.035) : 0;
        const y = it.route.fl * FH;
        Q.setFromAxisAngle(UP, p.yaw);
        P.set(p.x, y + hop, p.z); M.compose(P, Q, SH); g.body.setMatrixAt(g.k, M);
        S.set(1.07, 1.04, 1.07); M.compose(P, Q, S); g.hull.setMatrixAt(g.k, M);
        g.k++;
        P.set(p.x, y, p.z); M.compose(P, Q.identity(), SH); shadows.setMatrixAt(sk++, M);
      }
      for (const g of groups) { g.body.count = g.hull.count = g.k; g.body.instanceMatrix.needsUpdate = g.hull.instanceMatrix.needsUpdate = true; }
      shadows.count = sk; shadows.instanceMatrix.needsUpdate = true;
    },
    dispose() { for (const m of meshes) { m.geometry.dispose(); m.dispose?.(); } hullMat.dispose(); },
  };
}
