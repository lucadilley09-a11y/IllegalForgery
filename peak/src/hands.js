// First-person arms with two-bone IK and real hands (palm, four fingers and a thumb that curl). On the ground they swing, sway
// with the camera and carry items the way each item is meant to be held; on a wall each hand is pinned to a real point on the
// surface and the two hands take turns reaching to the next hold as you move.
import * as THREE from 'three';
import { toonMat } from './toon.js';
import { buildItemModel, ITEMS, HOLD } from './items.js';
import { clamp } from './rng.js';
import { Hand } from './hand.js';
import { Tube } from './tube.js';
import { ArmRig, HandProxy, armRigReady } from './armrig.js';
import { CustomBody } from './customchar.js';

const mat = (c) => toonMat({ color: c });
const Z = new THREE.Vector3(0, 0, 1);
const REAR = 0.4;      // how far behind the hand a first-person arm reaches (metres): the arms float free, like the reference, with a rounded back end
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), e = new THREE.Vector3();
const _S = new THREE.Vector3(), _H = new THREE.Vector3(), _P = new THREE.Vector3(), _F = new THREE.Vector3(), _Pm = new THREE.Vector3(), _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Zv = new THREE.Vector3(), _m = new THREE.Matrix4();
const lerp = (a, b, t) => a + (b - a) * t, ease = (k) => k * k * (3 - 2 * k), easeOutBack = (k) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);

class Arm {
  constructor(side, scene, skin, sleeve, rs) {
    this.side = side; this.group = new THREE.Group();
    this.rs = rs || null; if (!rs) { this.tube = new Tube(mat(sleeve), 22, 18, 4); this.tube.soft = true; }      // first-person arms: one smooth tapered tube with no visible elbow, like the reference                                  // the whole arm is one smooth tube
    this.h = rs ? new HandProxy() : new Hand(skin, side, false, null); this.hand = this.h.group; if (!rs) this.hand.scale.setScalar(0.98);
        if (this.tube) this.group.add(this.tube.mesh, this.hand); scene.add(this.group);
    this.pos = new THREE.Vector3(); this.anchor = null; this.from = new THREE.Vector3(); this.flight = 1; this.has = false; this.elbow = new THREE.Vector3(); this.tgt = new THREE.Vector3();
  }
  put(h, p, q) { const len = Math.max(0.02, p.distanceTo(q)); h.position.copy(p).lerp(q, 0.5); h.quaternion.setFromUnitVectors(Z, d.copy(q).sub(p).normalize()); h.userData.s.scale.set(1, len / 1.2, 1); }
  // Two-bone IK: shoulder S to hand H, elbow bent toward the pole direction.
  solve(S, H, pole) {
    const L1 = this.L1 || 0.33, L2 = this.L2 || 0.33; a.copy(H).sub(S); let dist = a.length(); dist = clamp(dist, 0.08, L1 + L2 - 0.005); a.normalize();
    const x = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, L1 * L1 - x * x));
    b.copy(pole).addScaledVector(a, -pole.dot(a)); if (b.lengthSq() < 1e-4) b.set(0, -1, 0); b.normalize();
    c.copy(S).addScaledVector(a, x).addScaledVector(b, h); this.elbow.copy(c);
    e.copy(S).addScaledVector(a, dist); if (this.rs) this.rs.set(S, c, e); else { const t = Math.min(1, Math.max(0, (REAR - L2) / L1)); a.copy(c).lerp(S, t); this.tube.update(a, c, e, 0.092, 0.078, 0.06); } this.hand.position.copy(e);       // the arm is a free-floating limb: it starts a little behind the elbow with a rounded end, not at a shoulder
  }
}

export class Hands {
  constructor(scene, world) {
    this.scene = scene; this.world = world; this.t = 0; this.itemId = ''; this.itemCooked = -1; this.shownId = ''; this.shownCk = -1; this.useP = 0; this.swing = 0; this.reachT = 0;
    this.eq = 0; this.eqT = 0; this.kick = 0; this.sw = { x: 0, y: 0, vx: 0, vy: 0 }; this.lastYaw = 0; this.lastPitch = 0; this.vy = 0; this.lag = 0; this.curlL = 0.3; this.curlR = 0.3; this.sprint = 0;
    this.hemi = new THREE.HemisphereLight(0xe8eef2, 0x77705a, 1.5); this.key = new THREE.DirectionalLight(0xfff0d0, 1.8); this.key.position.set(-1, 2, 1.5); scene.add(this.hemi, this.key);
    const SKIN = 0xe9682b, SLEEVE = 0xe9682b; // thick orange arms, like the reference
    this.armRig = armRigReady('f') ? new ArmRig('f', SKIN, SKIN) : null; if (this.armRig) scene.add(this.armRig.root);
    this.arms = [new Arm(-1, scene, SKIN, SLEEVE, this.armRig && this.armRig.sides[0]), new Arm(1, scene, SKIN, SLEEVE, this.armRig && this.armRig.sides[1])];
    if (this.armRig) { const sync = () => { this.armRig.root.visible = this.arms.some((a) => a._vis); }; for (const a of this.arms) { a._vis = true; Object.defineProperty(a.group, 'visible', { get() { return a._vis; }, set(v) { a._vis = v; sync(); } }); } }   // hiding the arms hides the rig
    this.heldGroup = new THREE.Group(); scene.add(this.heldGroup); this.model = null; this.hold = null;
    this.nr = {};
    // your own shoes, seen when you look down: brown shoe, cream sock, a short leg
    const shoeMat = toonMat({ color: 0x7a4a2c }), sole = toonMat({ color: 0x2b2521 }), sock = toonMat({ color: 0xf1ead6 }), pants = toonMat({ color: 0x55657a });
    this.feet = [0, 1].map(() => { const g = new THREE.Group(); const sh = new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 16), shoeMat); sh.scale.set(1, 0.78, 1.5); sh.position.set(0, 0.1, -0.06); const so = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 10), sole); so.scale.set(1.04, 0.3, 1.52); so.position.set(0, 0.035, -0.06);
      const sk = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.115, 0.14, 18), sock); sk.position.set(0, 0.24, 0.07); const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.5, 18), pants); lg.position.set(0, 0.57, 0.08); g.add(sh, so, sk, lg); g.visible = false; scene.add(g); return g; });
  }
  // Your own first-person arms from a custom model (the same upper arm, forearm and hand pieces the scouts use), or null for the default arms.
  // your own arms take the colour other players see on your scout (your slot's colour), so first person and third person agree
  setSkin(hex, custom = false) { if (!custom) this._skin0 = hex; for (const a of this.arms) { if (a.h && a.h.mat) a.h.mat.color.setHex(hex); if (a.tube && a.tube.mesh.material.color) a.tube.mesh.material.color.setHex(hex); } }
  setCustomArms(spec) {
    if (this.cb) { this.scene.remove(this.cb.root); this.cb = null; for (const a of this.arms) { if (a.tube) a.tube.mesh.visible = true; a.hand.visible = true; a.group.visible = a.group.visible; } }
    for (const a of this.arms) a.L1 = a.L2 = 0;
    // first person keeps the reference-style arms (thick smooth tubes ending in rounded paws, floating free); they are painted in the imported model's skin colour
    this.setSkin(spec && spec.ok && spec.skinHex ? spec.skinHex : (this._skin0 ?? 0xe9682b), !!(spec && spec.ok));
  }
  // The held item is swapped with a short lower-then-raise animation instead of popping in.
  _syncHeld(inst, dt) {
    const id = inst ? inst.id : '', ck = inst ? inst.cooked : -1; this.itemId = id; this.itemCooked = ck;
    const same = id === this.shownId && ck === this.shownCk;
    this.eqT = same && id ? 1 : 0;
    if (!same) {
      this.shownId = id; this.shownCk = ck; this.heldGroup.clear(); this.model = null; this.hold = null;
      if (inst) { const m = buildItemModel(inst.id, inst.cooked), pivot = new THREE.Group(); pivot.add(m); this.hold = HOLD[inst.id] || HOLD._; pivot.scale.setScalar(this.hold.scale || 0.9); pivot.userData.s0 = this.hold.scale || 0.9; this.heldGroup.add(pivot); this.model = pivot; }
    }
    this.eq = this.eqT;
  }
  local(cam, x, y, z, out) { return out.set(x, y, z).applyMatrix4(cam.matrixWorld); }
  update(dt, game) {
    const cam = game.camera, P = game.player, F = P.flags, W = this.world; this.t += dt; cam.updateMatrixWorld();
    const spd = Math.hypot(P.vel.x, P.vel.z), grounded = P.mode === 'ground';
    this.sprint += ((F.sprinting && grounded && spd > 1 ? 1 : 0) - this.sprint) * Math.min(1, dt * 8);
    this.swing += dt * (F.sprinting ? 11 : 7.5) * (grounded && spd > 0.5 ? 1 : 0);
    const walk = grounded ? clamp(spd / 4.5, 0, 1.6) : 0, sw = Math.sin(this.swing), cw = Math.cos(this.swing);
    const climbing = P.mode === 'climb', roping = P.mode === 'rope', mantle = P.mode === 'mantle', inst = game.inv.held();
    const up0 = climbing || roping ? null : inst;
    this._syncHeld(up0, dt);
    const heldOn = !!this.model && this.eq > 0.01 && !climbing && !roping, hold = this.hold || HOLD._, two = true;
    const kindNow = this.shownId ? ITEMS[this.shownId].kind : '';
    this.useP += ((game.useProgress > 0 ? 1 : 0) - this.useP) * Math.min(1, dt * 10);
    const uo = game.input && game.input.out; this.kick = 0;      // no invented use animations: the item just stays in your hands (only what is really in the game belongs here)
    // the view turns: the hands lag behind and overshoot a little (springs), and rise and fall with jumps and landings
    const dyaw = Math.atan2(Math.sin(P.yaw - this.lastYaw), Math.cos(P.yaw - this.lastYaw)), dpit = P.pitch - this.lastPitch; this.lastYaw = P.yaw; this.lastPitch = P.pitch;
    const S2 = this.sw, kx = -clamp(dyaw, -0.12, 0.12) * 0.9, ky = clamp(dpit, -0.12, 0.12) * 0.9; S2.vx += ((kx * 8 - S2.x) * 160 - S2.vx * 12) * dt; S2.vy += ((ky * 8 - S2.y) * 160 - S2.vy * 12) * dt; S2.x += S2.vx * dt; S2.y += S2.vy * dt; S2.x = clamp(S2.x, -0.1, 0.1); S2.y = clamp(S2.y, -0.08, 0.08);
    this.vy += (clamp(-P.vel.y * 0.0065, -0.07, 0.06) - this.vy) * Math.min(1, dt * 9);
    const eqDrop = (1 - ease(clamp(this.eq, 0, 1))) * 0.34, eqTilt = (1 - easeOutBack(clamp(this.eq, 0, 1))) * 0.9;
    const kk = this.kick > 0 ? Math.sin(this.kick * Math.PI) : 0;
    const camRight = _F.set(1, 0, 0).transformDirection(cam.matrixWorld).clone(), camUp = _Pm.set(0, 1, 0).transformDirection(cam.matrixWorld).clone(), camFwd = _X.set(0, 0, -1).transformDirection(cam.matrixWorld).clone();
    const food = kindNow === 'food' || kindNow === 'drink', heal = kindNow === 'heal', u = this.useP, prog = game.useProgress || 0;
    for (let i = 0; i < 2; i++) {
      const arm = this.arms[i], side = arm.side, S = this.local(cam, side * 0.27, -0.52, 0.02, _S);
      const H = _H.set(0, 0, 0), pole = _P.set(side * 0.6, -1, 0.1).transformDirection(cam.matrixWorld);
      let fingerDir = null, palmDir = null, curl = 0.35;
      const isHold = heldOn;   // both hands are on the item: the right grips it, the left supports it
      if (climbing || roping) {
        const up = P.climbUp, rt = P.climbRight, ch = P.chest;
        if (roping) { const r = P.rope; if (r) { const f = Math.max(0.2, P.ropeI - (0.55 + i * 0.4) / r.seg), tgt = W.ropePoint(r, f, new THREE.Vector3()); if (!arm.has || arm.flight >= 1 && arm.anchor.distanceTo(tgt) > 0.35) this._reach(arm, tgt); else if (arm.flight >= 1) arm.anchor.lerp(tgt, 0.5); } }
        else this._climbHands(arm, i, S, P, W, ch, up, rt, F, game);
        arm.flight = Math.min(1, arm.flight + dt / 0.2);
        const k = arm.flight, ek = ease(k);
        H.lerpVectors(arm.from, arm.anchor, ek); H.addScaledVector(up, Math.sin(k * Math.PI) * 0.16);
        // fingers open as the hand flies to the next hold, then wrap around it; the palm faces the wall
        fingerDir = d.copy(up).clone(); palmDir = (roping ? b.set(0, 0, 0).addScaledVector(camFwd, 1) : P.cn.clone().multiplyScalar(-1)).clone();
        if (roping) { fingerDir = camUp.clone(); palmDir = camFwd.clone().addScaledVector(camRight, -side * 0.9); }
        curl = lerp(0.15, 0.95, clamp((k - 0.55) / 0.35, 0, 1));
        // the hand that is hanging on pulls the shoulder toward it (the arm tightens when you are about to let go)
        if (arm.flight >= 1) { const tired = clamp(1 - game.survival.stamina / 28, 0, 1); curl = 0.95 - tired * 0.08 * Math.sin(this.t * 20 + i); }
      } else {
        arm.has = false; arm.flight = 1;
        // relaxed carry; the right hand holds the item (both hands for big things)
        let x = side * 0.3, y = -0.27, z = -0.6;
        const walkSwing = -sw * 0.16 * walk * (i ? 1 : -1) * (1 + this.sprint * 0.5);
        if (!isHold) { z += walkSwing; y += Math.abs(cw) * 0.03 * walk; y += Math.sin(this.t * 1.7 + i) * 0.006; x -= side * 0.03 * this.sprint; }
        if (isHold) {
          const hp = [side * (hold.w + 0.06), -0.27, -0.5];
          x = hp[0]; y = hp[1]; z = hp[2];
          x += Math.sin(this.swing) * 0.012 * walk * (two ? 0.5 : 1); y += Math.abs(cw) * 0.018 * walk * (1 + this.sprint) + Math.sin(this.t * 1.5 + i) * 0.004; z += 0.02 * Math.sin(this.t * 1.5) - this.sprint * 0.05;
          y += (i === 1 ? 0 : 0);
          if (this.sprint > 0.3) { y -= 0.04 * this.sprint; }
        }
        if (P.mode === 'air' && P.vel.y < -4) { x = side * 0.5; y = 0.18 + Math.sin(this.t * 13 + i * 2) * 0.05; z = -0.45; }
        if (mantle) { x = side * 0.2; y = -0.1; z = -0.7; }
        // using the item: food goes to the mouth and gets bitten, a drink is tipped back, a bandage is wrapped round the other forearm, a kit is shaken
        if (false) {
          if (food && (i === 1 || (two && false))) { const k = u * (kindNow === 'drink' ? 1 : 1); x = lerp(x, 0.05, k); y = lerp(y, kindNow === 'drink' ? -0.1 : -0.15, k); z = lerp(z, kindNow === 'drink' ? -0.4 : -0.42, k); const bite = Math.sin(prog * (kindNow === 'drink' ? 10 : 30)) * (kindNow === 'drink' ? 0.006 : 0.018); y += bite * u; z += bite * 0.5 * u; }
          else if (food) { x = lerp(x, side * 0.26, u * 0.5); }
          if (heal) { if (i === 0) { x = lerp(x, -0.05, u); y = lerp(y, -0.2, u); z = lerp(z, -0.5, u); } else { const ang = prog * 16; x = lerp(x, -0.02 + Math.cos(ang) * 0.07, u); y = lerp(y, -0.2 + Math.sin(ang) * 0.06, u); z = lerp(z, -0.47 + Math.sin(ang * 0.5) * 0.03, u); } }
          if (two && !heal) { y += Math.sin(prog * 30) * 0.01 * u; x += Math.sin(prog * 24 + i) * 0.008 * u; }
        }
        // a placed rope or piton: a thrust forward (the piton is also hammered in with a downward swing)
        if (isHold && kk > 0) { z -= kk * 0.2; if (kindNow === 'piton' && i === 1) y -= Math.sin(this.kick * Math.PI * 3) * 0.05 * kk; if (kindNow === 'piton' && i === 0) { x = lerp(x, 0.04, kk); z = lerp(z, -0.62, kk); } }
        x += S2.x * (i === 1 ? 1 : 0.8); y += S2.y + this.vy - (i === 1 && heldOn ? eqDrop : 0) - (i === 0 && two && heldOn ? eqDrop : 0);
        if (!heldOn || (!two && i === 0)) y -= (i === 1 ? 0 : 0);
        this.local(cam, x, y, z, H);
        // finger/palm directions: relaxed hand points where the forearm points with the palm turned in; a carrying hand grips with the palm facing the item
        e.copy(H).sub(S).normalize(); fingerDir = camFwd.clone().multiplyScalar(0.55).addScaledVector(e, 0.45).addScaledVector(camUp, isHold ? 0 : -0.1);
        palmDir = isHold && !two ? (i === 1 ? camRight.clone().multiplyScalar(-1).addScaledVector(camUp, -0.1) : camRight.clone().multiplyScalar(0.8).addScaledVector(camUp, 0.55)) : camRight.clone().multiplyScalar(-side * 0.85).addScaledVector(camUp, isHold ? 0.05 : -0.45).addScaledVector(camFwd, 0.0);
        curl = isHold ? (two ? 0.62 : i === 1 ? 0.8 : 0.5) : 0.2 + Math.sin(this.t * 1.3 + i) * 0.03 + 0.12 * this.sprint;
        
      }
      const tr = clamp(1 - game.survival.stamina / 28, 0, 1) * (climbing || roping ? 1 : 0.3); // trembling hands when tired
      if (tr > 0) H.add(d.set(Math.sin(this.t * 37 + i * 2.1), Math.sin(this.t * 43 + i), Math.sin(this.t * 31 + i * 3)).multiplyScalar(0.007 * tr));
      arm.solve(S, H, pole); if (this.cb) this.cb.setArm(i, S, arm.elbow, arm.hand.position);   // the hand sits at the end of the arm (solve limits the reach), so it can never come away from the forearm
      { const open = !climbing && !roping && P.mode === 'air' && !isHold; this.spr = this.spr || [0, 0]; this.spr[i] += ((open ? 1 : 0) - this.spr[i]) * Math.min(1, dt * 14); arm.h.setSpread(this.spr[i]); if (open) curl = 0.05; }
      arm.h.orient(fingerDir, palmDir); this[i ? 'curlR' : 'curlL'] += (curl - this[i ? 'curlR' : 'curlL']) * Math.min(1, dt * 16); arm.h.setCurl(this[i ? 'curlR' : 'curlL']); if (this.cb) { this.cb.orientHand(i, fingerDir, palmDir); this.cb.curlHand(i, this[i ? 'curlR' : 'curlL'], this.spr[i]); } if (arm.rs) arm.rs.commit(arm.h);
      arm.tgt.copy(H);
    }
    if (this.cb) this.cb.flush();         // pose the model's skeleton from where the arms ended up
    // the item sits in the right hand (or between both hands) following the hand's own orientation, with a tilt so you can see it
    if (heldOn) {
      this.heldGroup.visible = true; const R = this.arms[1], L = this.arms[0], m = this.model, ho = hold;
      if (two) { this.heldGroup.position.copy(R.hand.position).add(L.hand.position).multiplyScalar(0.5); this.heldGroup.quaternion.copy(cam.quaternion); this.heldGroup.rotateX(ho.rx - eqTilt * 0.4); this.heldGroup.rotateY(ho.ry || 0); m.position.set(0, ho.y, -0.02); m.rotation.set(0, 0, 0); }
      else { this.heldGroup.position.copy(R.hand.position); this.heldGroup.quaternion.copy(R.hand.quaternion); this.heldGroup.rotateZ(Math.PI / 2); this.heldGroup.rotateX((ho.rx || 0) - eqTilt * 0.6 - 0); this.heldGroup.rotateY(ho.ry || 0); m.position.set(0, -(ho.grip ?? 0.1), 0); m.rotation.set(0, 0, 0); this.heldGroup.translateX(0.0); this.heldGroup.translateY(-0.0); this.heldGroup.translateZ(0.0); this.heldGroup.position.addScaledVector(d.set(-0.0, 0, 0), 0); }
      m.scale.setScalar(m.userData.s0);
      if (kindNow === 'flare' && game.inv.held()?.lit) this.heldGroup.rotateX(Math.sin(this.t * 11) * 0.015);
    } else this.heldGroup.visible = false;
    // shoes: planted on the ground with the walking stride, hanging when you fall, pressed against the wall when you climb
    const yaw = P.yaw, cy = Math.cos(yaw), sy = Math.sin(yaw), showFeet = !game.thirdPerson && P.mode !== 'down' && this.arms[0].group.visible !== false;
    for (let i = 0; i < 2; i++) { const ft = this.feet[i], side = i ? 1 : -1; ft.visible = showFeet; if (!showFeet) continue;
      if (climbing || roping) {
        const up = P.climbUp, rt = P.climbRight, n = P.cn, ph = this.t * (spd > 0.2 ? 5 : 0) + i * Math.PI, lift = Math.max(0, Math.sin(ph)) * 0.1 * Math.min(1, P.vel.length() / 2);
        ft.position.copy(P.chest).addScaledVector(up, -0.95 + lift).addScaledVector(rt, side * 0.17).addScaledVector(n, -0.2); ft.position.y -= 0.1;
        ft.quaternion.setFromUnitVectors(Z.clone().negate(), d.copy(up).multiplyScalar(0.55).addScaledVector(n, -0.85).normalize());
      } else {
        const ph = this.swing + i * Math.PI, stride = 0.3 * Math.min(1.2, walk), lift = Math.max(0, Math.cos(ph)) * 0.12 * Math.min(1, walk), air = P.mode === 'air';
        const fwd = (air ? 0.05 : Math.sin(ph) * stride) * (F.sprinting ? 1.2 : 1);
        const x = P.pos.x + cy * side * 0.15 - sy * fwd, z = P.pos.z - sy * side * 0.15 - cy * fwd;
        ft.position.set(x, Math.max(W.terrain.heightAt(x, z), P.pos.y - 0.4) + (air ? 0.12 + Math.sin(this.t * 6 + i) * 0.03 : lift), z); ft.rotation.set(air ? 0.35 : -lift * 1.2, yaw, 0);
      }
    }
    this.hemi.color.copy(W.hemi.color); this.hemi.groundColor.copy(W.hemi.groundColor); this.hemi.intensity = W.hemi.intensity * 0.95; this.key.color.copy(W.sun.color); this.key.intensity = W.sun.intensity * 0.8;
    for (const a of this.arms) a.group.visible = P.mode !== 'down' && !game.thirdPerson;
    if (this.cb) { this.cb.root.visible = this.arms[0].group.visible; if (this.armRig) this.armRig.root.visible = false; for (const a of this.arms) { if (a.tube) a.tube.mesh.visible = false; a.hand.visible = false; } }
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
