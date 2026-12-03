// The Mesa's landmarks (from the data pack): rock arches on the plateau, an oasis with palms and two capybaras, and mine portals on the climb out of the canyon.
// Also the Mesa's sun: the ground is hot in the open, so a spot in the shadow of a cliff, a canyon wall or an arch is cooler (see World.inShade).
import * as THREE from 'three';
import { toonMat } from './toon.js';
import { mulberry32 } from './rng.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { suOfZ, zOfSu } from './layout.js';
import { col } from './caldera.js';
import { creatureGeometry } from './props.js';

// the models made in Blender (props.glb) as plain position + normal + colour geometry, so they can be merged with the shapes built here
const slim = (g) => { const n = g.index ? g.toNonIndexed() : g.clone(), o = new THREE.BufferGeometry(); o.setAttribute('position', n.attributes.position); if (!n.attributes.normal) n.computeVertexNormals(); o.setAttribute('normal', n.attributes.normal); const c = n.attributes.color || n.attributes.color_0; if (c) { const a = new Float32Array(c.count * 3); for (let i = 0; i < c.count; i++) { a[i * 3] = c.getX(i); a[i * 3 + 1] = c.getY(i); a[i * 3 + 2] = c.getZ(i); } o.setAttribute('color', new THREE.BufferAttribute(a, 3)); } return o; };
const placed = (name, x, y, z, rot, sc = 1) => { const src = creatureGeometry(name); if (!src) return null; const g = slim(src); g.rotateY(rot); if (sc !== 1) g.scale(sc, sc, sc); g.translate(x, y, z); return g; };

const SAND = [0xb35f3c, 0xc47a4a, 0x9d4f35, 0xb86a40], WOOD = [0x6b4a2e, 0x7a5636, 0x58401f];
const yawBox = (w, h, d, x, y, z, rot, tilt = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateZ(tilt); g.rotateY(rot); g.translate(x, y, z); return g.toNonIndexed(); };

export function buildMesa(world) {
  const T = world.terrain, rnd = mulberry32(world.seed ^ 0x3e5a), parts = [], shade = [], nrm = new THREE.Vector3();
  const flat = (x, z, r, tol) => { let lo = 1e9, hi = -1e9; for (let k = 0; k < 9; k++) { const a = k * 0.785, rr = k === 8 ? 0 : r, h = T.heightAt(x + Math.cos(a) * rr, z + Math.sin(a) * rr); lo = Math.min(lo, h); hi = Math.max(hi, h); } return hi - lo < tol; };
  const clear = (x, z, r) => Math.abs(x) < T.limitX(z) - r - 20 && !world.camps.some((c) => Math.hypot(c.x - x, c.z - z) < r + 22 || (c.wallZ !== null && Math.abs(c.wallZ - z) < 14 && Math.abs(c.x - x) < r + 8)) && !T.pools.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + r + 4) && world.spotFree(x, z, r * 0.5);
  const spots = [];                       // where the landmarks stand, so they do not crowd each other
  const pickSpot = (su0, su1, r, tol, tries = 400) => { for (let i = 0; i < tries; i++) { const z = zOfSu(su0 + rnd() * (su1 - su0)), x = (rnd() * 2 - 1) * (T.limitX(z) - 50); if (!clear(x, z, r) || spots.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + r + 14) || !flat(x, z, r, tol)) continue; T.normalAt(x, z, nrm); if (nrm.y < 0.95) continue; spots.push({ x, z, r }); return { x, z }; } return null; };

  // ---- rock arches (made in Blender: one swept, watertight solid with flared feet): you can climb over them and shelter under them
  const arches = [], AS = [[4.9, 7.6], [5.8, 8.8]];
  for (let k = 0; k < 6; k++) {
    const p = pickSpot(k < 4 ? 950 : 1550, k < 4 ? 1340 : 1700, 9, 1.8); if (!p) continue;
    const vi = (rnd() * 2) | 0, [span, hgt] = AS[vi], rot = rnd() * Math.PI, y = Math.max(T.heightAt(p.x - span * Math.cos(rot), p.z + span * Math.sin(rot)), T.heightAt(p.x + span * Math.cos(rot), p.z - span * Math.sin(rot)), T.heightAt(p.x, p.z)) - 0.2, cx = Math.cos(rot), sz = Math.sin(rot);
    const g = placed('mesa_arch' + vi, p.x, y, p.z, rot); if (!g) continue; parts.push(g);
    for (let i = 1; i < 12; i += 2) { const a = Math.PI * i / 12, bx = Math.cos(a) * span; world.props.addCollider({ type: 'sph', x: p.x + bx * cx, y: y + hgt * 0.42 + Math.sin(a) * hgt * 0.58, z: p.z - bx * sz, r: 1.55, group: 'camp' }); }
    for (const sd of [-1, 1]) world.props.addCollider({ type: 'cyl', x: p.x + sd * span * 1.07 * cx, z: p.z - sd * span * 1.07 * sz, y0: y - 2, y1: y + hgt * 0.42, r: 2.0, group: 'camp' });
    shade.push({ x: p.x, z: p.z, r: span + 1.5 }); arches.push(p); world.props.reserve(p.x, p.z, 8);
  }

  // ---- the oasis: a shallow pond ringed with palms, two capybaras dozing at the edge
  const o = T.oasis && Math.abs(T.oasis.x) < T.limitX(T.oasis.z) - 30 ? T.oasis : null; if (o) spots.push({ x: o.x, z: o.z, r: 14 });
  if (o) {
    let top = -1e9; for (let k = 0; k < 12; k++) top = Math.max(top, T.heightAt(o.x + Math.cos(k * 0.5236) * 8, o.z + Math.sin(k * 0.5236) * 8)); top = Math.max(top, T.heightAt(o.x, o.z));
    const pond = new THREE.Mesh(new THREE.CircleGeometry(8, 22), new THREE.MeshBasicMaterial({ color: 0x3f9fa0, transparent: true, opacity: 0.86 })); pond.rotation.x = -Math.PI / 2; pond.position.set(o.x, top + 0.06, o.z); world.scene.add(pond); world.oasis = { x: o.x, z: o.z, y: top };
    const rim = new THREE.Mesh(new THREE.RingGeometry(8, 10.5, 22), new THREE.MeshBasicMaterial({ color: 0x8a9a52, transparent: true, opacity: 0.55 })); rim.rotation.x = -Math.PI / 2; rim.position.set(o.x, top + 0.04, o.z); world.scene.add(rim);
    for (let k = 0; k < 8; k++) {      // palms from the Blender set, ringed round the pond
      const a = k * 0.785 + rnd() * 0.4, d = 9.5 + rnd() * 3, x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d, y = T.heightAt(x, z), sc = 0.9 + rnd() * 0.3, m = placed('palm' + (k % 3), x, y - 0.15, z, rnd() * 6.28, sc);
      if (m) { parts.push(m); world.props.addCollider({ type: 'cyl', x, z, y0: y - 0.2, y1: y + 6.5 * sc, r: 0.35, group: 'camp' }); }
    }
    for (const sd of [-1, 1]) { const a = 1.2 + sd * 0.5, x = o.x + Math.cos(a) * 9.4, z = o.z + Math.sin(a) * 9.4, y = T.heightAt(x, z), m = placed('capybara', x, y, z, rnd() * 6.28);
      if (m) parts.push(m); world.props.addCollider({ type: 'sph', x, y: y + 0.45, z, r: 0.65, group: 'camp' }); }
    world.props.reserve(o.x, o.z, 14);
  }

  // ---- mine portals on the cliff that climbs out of the canyon: a timber frame round a dark opening, set into the slope facing downhill
  const portals = [];
  for (let k = 0, tries = 0; k < 4 && tries < 600; tries++) {
    const z = zOfSu(1632 + rnd() * 112), x = T.lane(z) + (rnd() - 0.5) * 120; if (Math.abs(x) > T.limitX(z) - 40) continue;
    T.normalAt(x, z, nrm); if (nrm.y < 0.45 || nrm.y > 0.85 || portals.some((q) => Math.hypot(q.x - x, q.z - z) < 40) || world.camps.some((c) => Math.hypot(c.x - x, c.z - z) < 40)) continue;
    const hn = Math.hypot(nrm.x, nrm.z), fx = nrm.x / hn, fz = nrm.z / hn, yaw = Math.atan2(fx, fz), y = T.heightAt(x, z), g = [];
    g.push(col(yawBox(0.45, 3.2, 0.5, -1.35, 1.6, 0, 0), WOOD[0], 0.25, rnd), col(yawBox(0.45, 3.2, 0.5, 1.35, 1.6, 0, 0), WOOD[1], 0.25, rnd), col(yawBox(3.5, 0.5, 0.6, 0, 3.3, 0, 0), WOOD[2], 0.25, rnd), col(yawBox(2.5, 3.0, 0.3, 0, 1.55, -0.45, 0), 0x120d0a, 0.05, rnd), col(yawBox(3.9, 0.3, 0.7, 0, 3.7, 0.02, 0.03), 0x4b3320, 0.25, rnd));
    const m = mergeGeometries(g, false); m.rotateY(yaw); m.translate(x, y - 0.1, z); parts.push(m); portals.push({ x, z }); world.props.reserve(x, z, 3); k++;
  }
  if (parts.length) { const mesh = new THREE.Mesh(mergeGeometries(parts.map((g) => (g.attributes.uv ? slim(g) : g)), false), toonMat({ vertexColors: true, flatShading: true })); mesh.matrixAutoUpdate = false; world.scene.add(mesh); world.mesaMesh = mesh; }
  world.mesa = { arches: arches.length, oasis: !!o, portals: portals.length, portalAt: portals, shade };
  return world.mesa;
}
