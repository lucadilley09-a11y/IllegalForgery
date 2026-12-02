// Your teammates: one avatar each, moved smoothly toward the last position they reported.
import * as THREE from 'three';
import { Avatar } from './avatar.js';

export class Party {
  constructor() { this.av = new Map(); this.scene = null; }
  setScene(scene) { this.scene = scene; for (const a of this.av.values()) { a.root.parent?.remove(a.root); scene.add(a.root); } }
  // Match the avatars to the roster: add new players, remove the ones who left.
  sync(roster, myIdx) {
    const ids = new Set(roster.filter((p) => p.idx !== myIdx).map((p) => p.idx));
    for (const [i, a] of this.av) if (!ids.has(i)) { a.root.parent?.remove(a.root); this.av.delete(i); }
    for (const p of roster) if (p.idx !== myIdx && !this.av.has(p.idx)) { const a = new Avatar(p.idx, p.name); a.target = new THREE.Vector3(); a.tyaw = 0; a.mode = 'ground'; a.speed = 0; a.label.visible = true; a.fresh = true; a.root.visible = false; this.av.set(p.idx, a); this.scene?.add(a.root); }
  }
  state(m) { const a = this.av.get(m.from); if (!a) return; a.target.set(m.x, m.y, m.z); a.tyaw = m.yaw; a.mode = m.mode; a.held = m.held; a.em = m.em || ''; a.useP = m.u || 0; a.fc = m.f || ''; a.bd = m.bd || 0; if (a.fresh) { a.root.position.copy(a.target); a.root.rotation.y = a.tyaw; a.fresh = false; a.root.visible = true; } }
  update(dt, world) {
    for (const a of this.av.values()) {
      if (a.fresh) continue;
      if (world && (a.mode === 'tumble' || a.mode === 'down')) {      // limp: simulated ragdoll
        if (!a.ragdoll) a.startRagdoll(a.target.clone().sub(a.root.position).multiplyScalar(2));
        a.setFace(a.mode === 'down' ? 'out' : 'scream'); a.setBadges(a.bd || 0);
        if (a.mode === 'down') { a.downT = (a.downT || 0) + dt; a.setLabel(a.name + '  ' + Math.max(0, 60 - Math.floor(a.downT))); } else a.setLabel(a.name);   // the passed-out countdown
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
      const dl = a.root.position.clone().sub(prev), hs = Math.hypot(dl.x, dl.z) / Math.max(dt, 1e-3), vy = dl.y / Math.max(dt, 1e-3), cm = a.mode === 'rope' || a.mode === 'mantle' || a.mode === 'climb';
      a._vy = (a._vy || 0) + (vy - (a._vy || 0)) * 0.35; a.speed = cm ? dl.length() / Math.max(dt, 1e-3) : hs; a.pose(dt, a.speed, cm ? 'climb' : a.mode, a._vy);
    }
  }
  down() { return [...this.av.entries()].filter(([, a]) => a.mode === 'down' && !a.fresh); }
}
