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
  state(m) { const a = this.av.get(m.from); if (!a) return; a.target.set(m.x, m.y, m.z); a.tyaw = m.yaw; a.mode = m.mode; a.held = m.held; if (a.fresh) { a.root.position.copy(a.target); a.root.rotation.y = a.tyaw; a.fresh = false; a.root.visible = true; } }
  update(dt, world) {
    for (const a of this.av.values()) {
      if (a.fresh) continue;
      if (world && (a.mode === 'tumble' || a.mode === 'down')) {      // limp: simulated ragdoll
        if (!a.ragdoll) a.startRagdoll(a.target.clone().sub(a.root.position).multiplyScalar(2));
        a.ragdollStep(dt, world, a.target); continue;
      }
      const k = Math.min(1, dt * 10), prev = a.root.position.clone();
      if (a.ragdoll) { a.endRagdoll(); }
      a.root.position.lerp(a.target, k); let dy = a.tyaw - a.root.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); a.root.rotation.y += dy * k;
      a.speed = a.root.position.clone().sub(prev).setY(0).length() / Math.max(dt, 1e-3); a.pose(dt, a.speed, a.mode === 'rope' || a.mode === 'mantle' ? 'climb' : a.mode);
    }
  }
  down() { return [...this.av.entries()].filter(([, a]) => a.mode === 'down' && !a.fresh); }
}
