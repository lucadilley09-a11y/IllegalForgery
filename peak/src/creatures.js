// Living and exploding dangers, placed from the day's seed: sea urchins on the Shore, exploding bushes and beehives (with their bees) in the jungle,
// and scorpions in the Mesa. Everything of one kind is one draw call. Each player's game runs its own copy (placed identically from the seed),
// so a sting only ever hurts the player who felt it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toonMat } from './toon.js';
import { BIOMES } from './biomes.js';
import { mulberry32 } from './rng.js';
import { zOfT } from './terrain.js';
import { creatureGeometry } from './props.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const _n = new THREE.Vector3();

// A stand-in shape if the Blender file is missing, so the game still plays.
function fallback(r, hex) {
  const g = new THREE.IcosahedronGeometry(r, 1), c = new THREE.Color(hex), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const geo = (name, r, hex) => creatureGeometry(name) || fallback(r, hex);

export class Creatures {
  constructor(world, seed) {
    this.w = world; this.seed = seed; this.mat = toonMat({ vertexColors: true });
    this.jellies = []; this.urchins = []; this.bushes = []; this.hives = []; this.bees = []; this.scorpions = []; this.blasts = []; this.time = 0; this.beeCd = 0; this.meshes = [];
  }

  // A free, fairly level spot inside a stretch of the mountain (t from the foot to the summit), away from camps, trees and rocks.
  _spot(rnd, t0, t1, o = {}) {
    const w = this.w, T = w.terrain;
    for (let k = 0; k < 120; k++) {
      const t = t0 + rnd() * (t1 - t0), z = zOfT(t), x = (rnd() * 2 - 1) * (T.limitX(z) - 24);
      if (w.camps.some((c) => Math.hypot(c.x - x, c.z - z) < 20 || (c.wallZ !== null && Math.abs(z - c.wallZ) < 10 && Math.abs(x - c.x) < 8))) continue;
      const y = T.heightAt(x, z); if (o.minY !== undefined && (y < o.minY || y > o.maxY)) continue;
      T.normalAt(x, z, _n); if (_n.y < (o.ny || 0.88)) continue;
      if (T.pools.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + 4) || !w.spotFree(x, z, o.r || 1)) continue;
      if (this.all?.some((s) => Math.hypot(s.x - x, s.z - z) < (o.gap || 3))) continue;
      w.props.reserve(x, z, (o.r || 1) + 0.5); return { x, y, z };
    }
    return null;
  }

  build() {
    if (new URLSearchParams(location.search).has('nohaz')) return;       // ?nohaz=1: a world without the living hazards (for tests that need a quiet spot)
    const w = this.w, rnd = mulberry32(this.seed ^ 0xc4ea7), sc = w.scene; this.all = [];
    const zone = (i) => BIOMES[i];
    const hz = (slot, k) => w.terrain.day?.variants?.[slot]?.haz?.[k] ?? 1;       // the day's variant can make a hazard rarer or more common (Jelly Hell, Black Sand, Scorpions Hell...)
    const add = (arr, s) => { if (s) { arr.push(s); this.all.push(s); } return s; };
    // jellyfish: pale, see-through domes lying about the beach and the cliff. A touch poisons you and throws you to the ground for two seconds.
    for (let i = 0, n = Math.round(70 * hz(0, 'jelly')); i < n; i++) { const s = add(this.jellies, this._spot(rnd, 0.01, 0.2, { minY: 0.4, r: 0.6, gap: 7, ny: 0.8 })); if (s) { s.ph = rnd() * 6.28; s.rot = rnd() * 6.28; } }
    // sea urchins: dark purple balls of spikes in the sand and shallows of the Shore
    for (let i = 0, n = Math.round(40 * hz(0, 'urchin')); i < n; i++) { const s = add(this.urchins, this._spot(rnd, 0.004, 0.06, { minY: 0.2, maxY: 8, r: 0.5, gap: 2.2, ny: 0.8 })); if (s) { s.rot = rnd() * 6.28; s.s = 0.9 + rnd() * 0.5; } }
    // the jungle stage (Tropics or Roots): bushes that burst when you come close, and beehives
    const j = zone(1);
    for (let i = 0, n = Math.round(44 * hz(1, 'bush')); i < n; i++) { const s = add(this.bushes, this._spot(rnd, j.t0 + 0.01, j.t1 - 0.01, { r: 1.2, gap: 6 })); if (s) { s.rot = rnd() * 6.28; s.state = 0; s.fuse = 0; s.sc = 0.9 + rnd() * 0.4; } }
    for (let i = 0; i < 12; i++) {
      const s = add(this.hives, this._spot(rnd, j.t0 + 0.02, j.t1 - 0.02, { r: 1.2, gap: 18, ny: 0.92 })); if (!s) continue;
      s.rot = rnd() * 6.28; s.angry = 0; s.bees = [];
      for (let b = 0; b < 6; b++) { const bee = { hive: s, a: rnd() * 6.28, rad: 0.9 + rnd() * 1.1, h: 0.9 + rnd() * 1.1, sp: 1.6 + rnd() * 1.4, x: s.x, y: s.y + 1.2, z: s.z, yaw: 0, cd: 0, ph: rnd() * 6.28 }; s.bees.push(bee); this.bees.push(bee); }
    }
    // scorpions: wander near their burrow and go after anyone who comes close (Mesa only)
    const m = zone(2); if (m.id === 'mesa') for (let i = 0, n = Math.round(30 * hz(2, 'scorpion')); i < n; i++) { const s = add(this.scorpions, this._spot(rnd, m.t0 + 0.01, m.t1 - 0.01, { r: 0.8, gap: 8, ny: 0.8 })); if (s) { s.hx = s.x; s.hz = s.z; s.tx = s.x; s.tz = s.z; s.yaw = rnd() * 6.28; s.chase = false; s.wait = rnd() * 3; s.cd = 0; s.ph = rnd() * 6; } }

    const inst = (name, n, g) => { if (!n) return null; const im = new THREE.InstancedMesh(g, this.mat, n); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = n; sc.add(im); this.meshes.push(im); return im; };
    { const dome = new THREE.SphereGeometry(0.42, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, 0.7, 1); const parts = [dome]; const cols = [new THREE.Color(0xd5b3ff)];
      for (let k = 0; k < 7; k++) { const a = k * 0.9, t = new THREE.CylinderGeometry(0.025, 0.012, 0.6, 5); t.translate(Math.cos(a) * 0.22, -0.28, Math.sin(a) * 0.22); parts.push(t); cols.push(new THREE.Color(0xf0e0ff)); }
      parts.forEach((g, i) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let v = 0; v < n; v++) { a[v * 3] = cols[i].r; a[v * 3 + 1] = cols[i].g; a[v * 3 + 2] = cols[i].b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); });
      const jm = toonMat({ vertexColors: true, transparent: true, opacity: 0.72, side: THREE.DoubleSide }); this.jellyMesh = this.jellies.length ? new THREE.InstancedMesh(mergeGeometries(parts, false), jm, this.jellies.length) : null;
      if (this.jellyMesh) { this.jellyMesh.frustumCulled = false; this.jellyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); sc.add(this.jellyMesh); this.meshes.push(this.jellyMesh); } }
    this.urchinMesh = inst('urchin', this.urchins.length, geo('urchin', 0.3, 0x4a3a7c));
    this.bushMesh = inst('boombush', this.bushes.length, geo('boombush', 0.7, 0x4f8a3a));
    this.hiveMesh = inst('hive', this.hives.length, geo('hive', 0.5, 0xd9a63a));
    this.beeMesh = inst('bee', this.bees.length, geo('bee', 0.08, 0xf2c14e));
    this.scorpMesh = inst('scorpion', this.scorpions.length, geo('scorpion', 0.3, 0x8a5a2e));
    const put = (im, i, x, y, z, rot, sx, sy = sx, sz = sx, rx = 0, rz = 0) => { E.set(rx, rot, rz); Q.setFromEuler(E); M.compose(P3.set(x, y, z), Q, S3.set(sx, sy, sz)); im.setMatrixAt(i, M); };
    this._put = put;
    this.jellies.forEach((j, i) => put(this.jellyMesh, i, j.x, j.y + 0.5, j.z, j.rot, 1.2, 1.2, 1.2)); if (this.jellyMesh) this.jellyMesh.instanceMatrix.needsUpdate = true;
    this.urchins.forEach((u, i) => put(this.urchinMesh, i, u.x, u.y - 0.02, u.z, u.rot, u.s));
    this.hives.forEach((h, i) => put(this.hiveMesh, i, h.x, h.y - 0.05, h.z, h.rot, 1.3));
    this.bushes.forEach((b, i) => put(this.bushMesh, i, b.x, b.y - 0.1, b.z, b.rot, b.sc));
    // blasts: a few flat puffs reused for every explosion
    const bm = new THREE.MeshBasicMaterial({ color: 0xffb04a, transparent: true, opacity: 0, depthWrite: false, fog: false });
    for (let i = 0; i < 3; i++) { const m2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), bm.clone()); m2.visible = false; sc.add(m2); this.blasts.push({ mesh: m2, t: 0 }); }
    for (const im of [this.urchinMesh, this.hiveMesh, this.bushMesh].filter(Boolean)) im.instanceMatrix.needsUpdate = true;
    this.counts = { jellies: this.jellies.length, urchins: this.urchins.length, bushes: this.bushes.length, hives: this.hives.length, bees: this.bees.length, scorpions: this.scorpions.length };
  }

  // One sting or burn. Goes through the player's own event list, so sound and screen flash work like the thorns.
  _hurt(pl, kind, injury, poison, cdKey = 'hitCd', cd = 0.8) {
    if (pl[cdKey] > 0 || pl.mode === 'down') return false;
    pl[cdKey] = cd; pl.sv.add('injury', injury); if (poison) pl.sv.poisonTime = Math.max(pl.sv.poisonTime, poison); pl.emit('hurt', { kind }); return true;
  }
  _fling(pl, dx, dz, h, up) {
    const l = Math.hypot(dx, dz) || 1; pl.vel.set(dx / l * h, up, dz / l * h);
    if (pl.mode === 'rope') pl.rope = null; if (pl.mode !== 'air') { pl.mode = 'air'; pl.fallStartY = pl.pos.y; }
  }

  update(dt, game) {
    if (!this.meshes.length || (game.mode && game.mode !== 'run')) return; this.time += dt; this.beeCd -= dt; game.player.beeHit = Math.max(0, (game.player.beeHit || 0) - dt);
    const pl = game.player, p = pl.pos, cy = p.y + 1.0, put = this._put, t = this.time;
    for (let i = 0; i < this.jellies.length; i++) {
      const j = this.jellies[i]; if (Math.abs(j.x - p.x) > 90 || Math.abs(j.z - p.z) > 90) continue;
      const by = j.y + 0.5 + Math.sin(t * 1.3 + j.ph) * 0.08; put(this.jellyMesh, i, j.x, by, j.z, j.rot + t * 0.1, 1.2, 1.2, 1.2, 0, Math.sin(t * 0.8 + j.ph) * 0.06);
      if (Math.abs(j.x - p.x) < 0.9 && Math.abs(j.z - p.z) < 0.9 && Math.hypot(j.x - p.x, j.z - p.z) < 0.75 && p.y < j.y + 1.1 && p.y > j.y - 1.5 && this._hurt(pl, 'jelly', 0, 1.7, 'hitCd', 1.8) && pl.mode !== 'tumble') pl._startTumble(2.0);
    }
    if (this.jellyMesh) this.jellyMesh.instanceMatrix.needsUpdate = true;
    // urchins: a prick when you step on or brush one
    for (const u of this.urchins) {
      if (Math.abs(u.x - p.x) > 0.9 || Math.abs(u.z - p.z) > 0.9) continue;
      if (Math.hypot(u.x - p.x, u.z - p.z) < 0.5 * u.s + 0.28 && p.y < u.y + 0.7 * u.s && p.y > u.y - 1.2) if (this._hurt(pl, 'urchin', 4, 3.5, 'hitCd', 0.9) && pl.vel.y < 2.5) pl.vel.y = 3.2;
    }
    // exploding bushes: step close and they swell for a moment, then burst and throw you back
    this.bushes.forEach((b, i) => {
      if (b.state === 2) return; const d = Math.hypot(b.x - p.x, b.z - p.z);
      if (b.state === 0 && d < 2.6 && Math.abs(p.y - b.y) < 2.5 && pl.mode !== 'down') { b.state = 1; b.fuse = 0.85; }
      if (b.state === 1) {
        b.fuse -= dt; const k = 1 - b.fuse / 0.85, wob = 1 + 0.28 * k + Math.sin(t * 45) * 0.05 * k;
        put(this.bushMesh, i, b.x, b.y - 0.1, b.z, b.rot, b.sc * wob, b.sc * (1 + 0.2 * k), b.sc * wob); this.bushMesh.instanceMatrix.needsUpdate = true;
        if (b.fuse <= 0) {
          b.state = 2; put(this.bushMesh, i, b.x, b.y - 5, b.z, 0, 0.001); this.bushMesh.instanceMatrix.needsUpdate = true;
          const bl = this.blasts.reduce((a, c) => (c.t < a.t ? c : a)); bl.t = 0.5; bl.x = b.x; bl.y = b.y + 0.8; bl.z = b.z; bl.mesh.visible = true;
          const dd = Math.hypot(b.x - p.x, b.z - p.z, (b.y + 0.8) - cy); game.world.events.push({ type: 'thud', x: b.x, z: b.z, v: 9 });
          if (dd < 5) { this._fling(pl, p.x - b.x, p.z - b.z, 9.5, 7.5); this._hurt(pl, 'boom', 3, 0, 'hitCd', 0.4); }
        }
      }
    });
    for (const bl of this.blasts) if (bl.t > 0) { bl.t -= dt; const k = 1 - Math.max(0, bl.t) / 0.5; bl.mesh.position.set(bl.x, bl.y, bl.z); bl.mesh.scale.setScalar(0.5 + 3.2 * k); bl.mesh.material.opacity = 0.8 * (1 - k); if (bl.t <= 0) bl.mesh.visible = false; }
    // beehives: close by, the whole swarm turns on you; outrun them (sprinting is faster) or get far away and they go home
    for (const h of this.hives) {
      const d = Math.hypot(h.x - p.x, h.z - p.z, h.y + 1 - cy);
      if (d < 8 && pl.mode !== 'down') h.angry = 14; else if (d > 38 || pl.mode === 'down') h.angry = 0; else h.angry = Math.max(0, h.angry - dt * (d > 20 ? 3 : 1));
    }
    this.bees.forEach((b, i) => {
      const h = b.hive, near = Math.abs(h.x - p.x) < 60 && Math.abs(h.z - p.z) < 60; if (!near && b.rest) return; b.rest = false;
      const chase = h.angry > 0; let tx, ty, tz, sp;
      if (chase) { tx = p.x + Math.sin(t * 7 + b.ph) * 0.25; ty = cy + Math.sin(t * 5 + b.ph * 2) * 0.3; tz = p.z + Math.cos(t * 6 + b.ph) * 0.25; sp = 5.6; }
      else { b.a += b.sp * dt; tx = h.x + Math.cos(b.a) * b.rad; tz = h.z + Math.sin(b.a) * b.rad; ty = h.y + b.h + Math.sin(b.a * 2.3 + b.ph) * 0.25; sp = 4; }
      const dx = tx - b.x, dy = ty - b.y, dz = tz - b.z, dl = Math.hypot(dx, dy, dz) || 1, st = Math.min(dl, sp * dt * (dl > 2 ? 1 : 0.7 + 0.3 * dl / 2));
      b.x += dx / dl * st; b.y += dy / dl * st; b.z += dz / dl * st; const gy = game.world.terrain.heightAt(b.x, b.z) + 0.25; if (b.y < gy) b.y = gy;
      if (st > 0.001) b.yaw = Math.atan2(-dx, -dz) + Math.PI;
      b.cd -= dt; if (!near && !chase && dl < 0.3) b.rest = true;
      if (chase && Math.hypot(b.x - p.x, b.y - cy, b.z - p.z) < 0.75 && b.cd <= 0 && this.beeCd <= 0) { b.cd = 1.1; if (this._hurt(pl, 'bee', 2, 2, 'beeHit', 0.5)) this.beeCd = 0.25; }
      put(this.beeMesh, i, b.x, b.y + Math.sin(t * 40 + b.ph) * 0.02, b.z, b.yaw, 2.4, 2.4, 2.4, 0, Math.sin(t * 30 + b.ph) * 0.15);
    });
    if (this.beeMesh) this.beeMesh.instanceMatrix.needsUpdate = true;
    // scorpions
    this.scorpions.forEach((s, i) => {
      const d = Math.hypot(s.x - p.x, s.z - p.z); if (d > 70 && !s.dirty) return;
      if (pl.mode === 'down') s.chase = false;
      if (!s.chase && d < 7 && Math.abs(p.y - s.y) < 2.5 && pl.mode !== 'down') s.chase = true; else if (s.chase && (d > 15 || Math.hypot(s.x - s.hx, s.z - s.hz) > 18)) s.chase = false;
      let tx = s.tx, tz = s.tz, sp = 0.9;
      if (s.chase) { tx = p.x; tz = p.z; sp = 3.3; }
      else if (Math.hypot(s.tx - s.x, s.tz - s.z) < 0.4) { s.wait -= dt; if (s.wait <= 0) { const a = Math.random() * 6.28, r = 1 + Math.random() * 4; s.tx = s.hx + Math.cos(a) * r; s.tz = s.hz + Math.sin(a) * r; s.wait = 1 + Math.random() * 3; } sp = 0; }
      const dx = tx - s.x, dz = tz - s.z, dl = Math.hypot(dx, dz);
      if (sp > 0 && dl > (s.chase ? 0.7 : 0.1)) {
        let moved = false; const a0 = Math.atan2(dz, dx);      // blocked by a rock or a steep bit: try going round it
        for (const da of [0, 0.7, -0.7, 1.4, -1.4]) { const a = a0 + da, nx = s.x + Math.cos(a) * sp * dt, nz = s.z + Math.sin(a) * sp * dt; game.world.terrain.normalAt(nx, nz, _n); if (_n.y > 0.7 && game.world.spotFree(nx, nz, 0.3)) { s.x = nx; s.z = nz; s.yaw = Math.atan2(-Math.sin(a), -Math.cos(a)); moved = true; break; } }
        if (!moved && !s.chase) { s.tx = s.x; s.tz = s.z; } s.ph += dt * (s.chase ? 22 : 9);
      }
      s.y = game.world.terrain.heightAt(s.x, s.z); s.cd -= dt;
      if (s.chase && d < 1.0 && Math.abs(p.y - s.y) < 1.4 && s.cd <= 0) { if (this._hurt(pl, 'scorpion', 3, 4, 'hitCd', 0.9)) s.cd = 1.4; }
      put(this.scorpMesh, i, s.x, s.y - 0.02, s.z, s.yaw + Math.PI / 2, 1.1, 1.1, 1.1, Math.sin(s.ph) * 0.03, Math.sin(s.ph * 0.5) * 0.04);
      this.scorpMesh.instanceMatrix.needsUpdate = true;
    });
  }
  // for tests and the draw-call budget
  stats() { return { ...this.counts, draws: this.meshes.length }; }
}
