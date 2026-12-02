// Your teammates: one avatar each, moved smoothly toward the last position they reported.
import * as THREE from 'three';
import { Avatar } from './avatar.js';
const _c = new THREE.Vector3(), _pm = new THREE.Matrix4(), _fr = new THREE.Frustum(), _sp = new THREE.Sphere();

export class Party {
  constructor() { this.av = new Map(); this.scene = null; this.custom = new Map(); }
  // A teammate's custom model (a spec), or null for the default scout.
  setCustom(idx, spec) { if (spec) this.custom.set(idx, spec); else this.custom.delete(idx); this.av.get(idx)?.setCustom(spec); }
  setScene(scene) { this.scene = scene; for (const a of this.av.values()) { a.root.parent?.remove(a.root); scene.add(a.root); } }
  // Match the avatars to the roster: add new players, remove the ones who left.
  sync(roster, myIdx) {
    const ids = new Set(roster.filter((p) => p.idx !== myIdx).map((p) => p.idx));
    for (const [i, a] of this.av) if (!ids.has(i)) { a.root.parent?.remove(a.root); this.av.delete(i); }
    for (const p of roster) if (p.idx !== myIdx && !this.av.has(p.idx)) { const a = new Avatar(p.idx, p.name); a.target = new THREE.Vector3(); a.tyaw = 0; a.mode = 'ground'; a.speed = 0; a.label.visible = true; a.fresh = true; a.root.visible = false; this.av.set(p.idx, a); this.scene?.add(a.root); const cs = this.custom.get(p.idx); if (cs) a.setCustom(cs); }
  }
  state(m) { const a = this.av.get(m.from); if (!a) return; a.target.set(m.x, m.y, m.z); a.tyaw = m.yaw; a.mode = m.mode; a.held = m.held; a.em = m.em || ''; a.useP = m.u || 0; a.fc = m.f || ''; a.bd = m.bd || 0; if (a.fresh) { a.root.position.copy(a.target); a.root.rotation.y = a.tyaw; a.fresh = false; a.root.visible = true; } }
  // cam (optional): scouts far away or outside the view are not drawn or animated, and distant ones switch to a simpler model (level of detail)
  update(dt, world, cam) {
    if (cam) { cam.updateMatrixWorld(); _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm); }
    for (const a of this.av.values()) {
      if (a.fresh) continue;
      if (world && (a.mode === 'tumble' || a.mode === 'down')) {      // limp: simulated ragdoll
        if (!a.ragdoll) a.startRagdoll(a.target.clone().sub(a.root.position).multiplyScalar(2));
        a.setFace(a.mode === 'down' ? 'out' : 'scream'); a.setBadges(a.bd || 0);
        if (a.mode === 'down') { a.downT = (a.downT || 0) + dt; a.setLabel(a.name + '  ' + Math.max(0, 60 - Math.floor(a.downT))); } else a.setLabel(a.name);   // the passed-out countdown
        if (cam) a.root.visible = a.target.distanceTo(cam.position) < 140 && _fr.intersectsSphere(_sp.set(_c.set(a.target.x, a.target.y + 1, a.target.z), 4));
        a.ragdollStep(dt, world, a.target); a._prev = a.mode; continue;
      }
      if (world && !a.groundFn) { a.groundFn = (x, z) => world.terrain.heightAt(x, z); a.wallFn = (x, y, z, d, o) => world.nearest(x, y, z, d, o); }
      a.setHeld(a.held || '');
      if (a.em !== a._emSeen) { a._emSeen = a.em; if (a.em) a.play(a.em); else a.stopEmote(); }   // their emote, started and stopped as they report it
      a.downT = 0; a.setLabel(a.name); a.setFace(a.fc || ''); a.setBadges(a.bd || 0);
      if (a._prev === 'air' && a.mode === 'ground') a.land(0.5);   // squash when they touch down
      a._prev = a.mode;
      const k = Math.min(1, dt * 10), prev = a.root.position.clone();
      if (a.ragdoll) { a.endRagdoll(); }
      a.root.position.lerp(a.target, k); let dy = a.tyaw - a.root.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); a.root.rotation.y += dy * k;
      let L = a.lod, vis = true;
      if (cam) { const d = a.root.position.distanceTo(cam.position); const ls = Math.max(0.45, world?.lodScale || 1); if (d > 32 * ls) L = 2; else if (d > 14 * ls && L === 0) L = 1; else if (d < 28 * ls && L === 2) L = 1; if (d < 12 * ls) L = 0; a.setLOD(L);
        vis = d < 140 && _fr.intersectsSphere(_sp.set(_c.set(a.root.position.x, a.root.position.y + 1, a.root.position.z), 3)); a.root.visible = vis; }
      a._pdt = (a._pdt || 0) + dt; if (!vis) { a._pdt = Math.min(a._pdt, 0.05); continue; }      // off screen: no pose needed
      if (L === 2) { a._skip = !a._skip; if (a._skip) continue; }                                   // far away: pose every other frame
      const pdt = a._pdt; a._pdt = 0;
      const dl = a.root.position.clone().sub(prev), hs = Math.hypot(dl.x, dl.z) / Math.max(dt, 1e-3), vy = dl.y / Math.max(dt, 1e-3), cm = a.mode === 'rope' || a.mode === 'mantle' || a.mode === 'climb';
      a._vy = (a._vy || 0) + (vy - (a._vy || 0)) * 0.35; a.speed = cm ? dl.length() / Math.max(dt, 1e-3) : hs; a.pose(pdt, a.speed, cm ? 'climb' : a.mode, a._vy);
    }
  }
  down() { return [...this.av.entries()].filter(([, a]) => a.mode === 'down' && !a.fresh); }
}
