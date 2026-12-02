// First-person arms with two-bone IK. On the ground they swing and carry items; on a wall each hand is pinned to a real
// point on the surface and the two hands take turns reaching to the next hold as you move.
import * as THREE from 'three';
import { toonMat } from './toon.js';
import { buildItemModel } from './items.js';
import { clamp } from './rng.js';

const mat = (c) => toonMat({ color: c });
const Z = new THREE.Vector3(0, 0, 1);
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), e = new THREE.Vector3();

class Arm {
  constructor(side, scene, skin, sleeve) {
    this.side = side; this.group = new THREE.Group();
    const seg = (m) => { const h = new THREE.Group(), s = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 1, 6, 14), m); s.rotation.x = Math.PI / 2; h.add(s); h.userData.s = s; return h; };
    this.up = seg(mat(sleeve)); this.fore = seg(mat(sleeve));
    this.hand = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 10), mat(skin)); this.hand.scale.set(1, 0.85, 1.1);
    const th = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(skin)); th.position.set(side * -0.09, -0.01, -0.04); this.hand.add(th);
    this.joint = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), mat(sleeve));
    this.group.add(this.up, this.fore, this.hand, this.joint); scene.add(this.group);
    this.pos = new THREE.Vector3(); this.anchor = null; this.from = new THREE.Vector3(); this.flight = 1; this.has = false;
  }
  put(h, p, q) { const len = Math.max(0.02, p.distanceTo(q)); h.position.copy(p).lerp(q, 0.5); h.quaternion.setFromUnitVectors(Z, d.copy(q).sub(p).normalize()); h.userData.s.scale.set(1, len / 1.2, 1); }
  // Two-bone IK: shoulder S to hand H, elbow bent toward the pole direction.
  solve(S, H, pole) {
    const L1 = 0.33, L2 = 0.33; a.copy(H).sub(S); let dist = a.length(); dist = clamp(dist, 0.08, L1 + L2 - 0.005); a.normalize();
    const x = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, L1 * L1 - x * x));
    b.copy(pole).addScaledVector(a, -pole.dot(a)); if (b.lengthSq() < 1e-4) b.set(0, -1, 0); b.normalize();
    c.copy(S).addScaledVector(a, x).addScaledVector(b, h);
    this.put(this.up, S, c); this.put(this.fore, c, e.copy(S).addScaledVector(a, dist)); this.joint.position.copy(c); this.hand.position.copy(S).addScaledVector(a, dist);
  }
}

export class Hands {
  constructor(scene, world) {
    this.scene = scene; this.world = world; this.t = 0; this.item = null; this.itemId = ''; this.itemCooked = -1; this.useP = 0; this.swing = 0; this.raise = 0; this.reachT = 0;
    this.hemi = new THREE.HemisphereLight(0xe8eef2, 0x77705a, 1.5); this.key = new THREE.DirectionalLight(0xfff0d0, 1.8); this.key.position.set(-1, 2, 1.5); scene.add(this.hemi, this.key);
    const SKIN = 0xe9682b, SLEEVE = 0xe9682b; // thick orange arms, like the reference
    this.arms = [new Arm(-1, scene, SKIN, SLEEVE), new Arm(1, scene, SKIN, SLEEVE)];
    this.heldGroup = new THREE.Group(); scene.add(this.heldGroup);
    this.nr = {};
  }
  setHeld(inst) {
    const id = inst ? inst.id : '', ck = inst ? inst.cooked : -1;
    if (id === this.itemId && ck === this.itemCooked) return;
    this.itemId = id; this.itemCooked = ck; this.heldGroup.clear();
    if (inst) { const m = buildItemModel(inst.id, inst.cooked); m.scale.setScalar(0.85); this.heldGroup.add(m); }
  }
  local(cam, x, y, z, out) { return out.set(x, y, z).applyMatrix4(cam.matrixWorld); }
  update(dt, game) {
    const cam = game.camera, P = game.player, F = P.flags, W = this.world; this.t += dt; cam.updateMatrixWorld();
    const spd = Math.hypot(P.vel.x, P.vel.z), grounded = P.mode === 'ground';
    this.swing += dt * (F.sprinting ? 11 : 7.5) * (grounded && spd > 0.5 ? 1 : 0);
    const walk = grounded ? clamp(spd / 4.5, 0, 1.6) : 0, sw = Math.sin(this.swing), cw = Math.cos(this.swing);
    this.setHeld(game.inv.held());
    const climbing = P.mode === 'climb', roping = P.mode === 'rope', mantle = P.mode === 'mantle';
    const held = !!game.inv.held() && !climbing && !roping;
    this.useP += ((game.useProgress > 0 ? 1 : 0) - this.useP) * Math.min(1, dt * 10);
    for (let i = 0; i < 2; i++) {
      const arm = this.arms[i], side = arm.side, S = this.local(cam, side * 0.27, -0.52, 0.02, _S);
      const H = _H.set(0, 0, 0), pole = _P.set(side * 0.6, -1, 0.1).transformDirection(cam.matrixWorld);
      if (climbing || roping) {
        const up = P.climbUp, rt = P.climbRight, ch = P.chest;
        if (roping) { const r = P.rope; if (r) { const f = Math.max(0.2, P.ropeI - (0.55 + i * 0.4) / r.seg), tgt = W.ropePoint(r, f, new THREE.Vector3()); if (!arm.has || arm.flight >= 1 && arm.anchor.distanceTo(tgt) > 0.35) this._reach(arm, tgt); else if (arm.flight >= 1) arm.anchor.lerp(tgt, 0.5); } }
        else this._climbHands(arm, i, S, P, W, ch, up, rt, F, game);
        arm.flight = Math.min(1, arm.flight + dt / 0.17);
        const k = arm.flight, ease = k * k * (3 - 2 * k);
        H.lerpVectors(arm.from, arm.anchor, ease); H.addScaledVector(up, Math.sin(k * Math.PI) * 0.12);
      } else {
        arm.has = false; arm.flight = 1;
        // relaxed carry; the right hand holds the item
        const base = held && i === 1 ? [0.25, -0.24, -0.58] : [side * 0.3, -0.27, -0.6];
        let x = base[0], y = base[1], z = base[2];
        if (!held || i === 0) { z += -sw * 0.16 * walk * (i ? 1 : -1); y += Math.abs(cw) * 0.03 * walk; y += Math.sin(this.t * 1.7 + i) * 0.006; }
        else { y += Math.abs(cw) * 0.012 * walk; z += 0.02 * Math.sin(this.t * 1.5); }
        if (P.mode === 'air' && P.vel.y < -4) { x = side * 0.5; y = 0.18 + Math.sin(this.t * 13 + i * 2) * 0.05; z = -0.45; }
        if (mantle) { x = side * 0.2; y = -0.1; z = -0.7; }
        if (held && i === 1 && this.useP > 0.01) { const u = this.useP, prog = game.useProgress; const food = game.inv.held() && ['food', 'drink'].includes(game.heldKind()); x = lerp(x, 0.08, u * (food ? 1 : 0.4)); y = lerp(y, food ? -0.05 : -0.2, u); z = lerp(z, food ? -0.32 : -0.55, u); y += Math.sin(prog * 28) * 0.012 * u; }
        this.local(cam, x, y, z, H);
      }
      const tr = clamp(1 - game.survival.stamina / 28, 0, 1) * (climbing || roping ? 1 : 0.3); // trembling hands when tired
      if (tr > 0) H.add(d.set(Math.sin(this.t * 37 + i * 2.1), Math.sin(this.t * 43 + i), Math.sin(this.t * 31 + i * 3)).multiplyScalar(0.007 * tr));
      arm.solve(S, H, pole); arm.hand.position.copy(H);
      if (i === 1 && held) { this.heldGroup.visible = true; this.heldGroup.position.copy(H).add(d.set(0, -0.09, 0).transformDirection(cam.matrixWorld).multiplyScalar(0.0)); this.heldGroup.quaternion.copy(cam.quaternion); this.heldGroup.rotateX(0.25); this.heldGroup.rotateY(-0.5); this.heldGroup.translateY(-0.05); this.heldGroup.translateZ(0.0); }
    }
    if (!(game.inv.held() && !climbing && !roping)) this.heldGroup.visible = false;
    this.hemi.color.copy(W.hemi.color); this.hemi.groundColor.copy(W.hemi.groundColor); this.hemi.intensity = W.hemi.intensity * 0.95; this.key.color.copy(W.sun.color); this.key.intensity = W.sun.intensity * 0.8;
    for (const a of this.arms) a.group.visible = P.mode !== 'down' && !game.thirdPerson;
    if (game.thirdPerson) this.heldGroup.visible = false;
  }
  _reach(arm, target) { arm.from.copy(arm.has ? arm.hand.position : target); if (!arm.has) arm.from.copy(target).add(d.set(0, -0.5, 0)); arm.anchor = target.clone(); arm.flight = 0; arm.has = true; }
  _climbHands(arm, i, S, P, W, ch, up, rt, F, game) {
    const iy = game.input.move.z, ix = game.input.move.x, other = this.arms[1 - i];
    const want = (h, lat) => { const t = new THREE.Vector3().copy(ch).addScaledVector(up, h).addScaledVector(rt, lat); if (W.nearest(t.x, t.y, t.z, 1.2, this.nr)) return new THREE.Vector3(this.nr.x + this.nr.nx * 0.03, this.nr.y + this.nr.ny * 0.03, this.nr.z + this.nr.nz * 0.03); return t.addScaledVector(P.cn, -0.4); };
    if (!arm.has) { this._reach(arm, want(0.55 + i * 0.28, arm.side * 0.24)); arm.from.copy(arm.anchor); arm.flight = 1; return; }
    if (arm.flight < 1) return;
    const rel = d.copy(arm.anchor).sub(S), u = rel.dot(up), lat = rel.dot(rt), dist = rel.length(), moving = Math.abs(iy) > 0.05 || Math.abs(ix) > 0.05;
    const tooLow = u < 0.12 && iy >= 0, tooHigh = u > 0.8 && iy < 0, tooFar = dist > 0.98, sideways = Math.abs(lat - arm.side * 0.25) > 0.55 && Math.abs(ix) > 0.05;
    if ((tooLow || tooHigh || tooFar || sideways) && other.flight >= 1 && (moving || tooFar)) {
      const h = iy < 0 ? 0.35 : 0.85, l = arm.side * 0.24 + ix * 0.3; this._reach(arm, want(h, l)); arm.from.copy(arm.hand.position); game.audio?.handhold?.();
    }
  }
}
const lerp = (a, b, t) => a + (b - a) * t;
const _S = new THREE.Vector3(), _H = new THREE.Vector3(), _P = new THREE.Vector3();
