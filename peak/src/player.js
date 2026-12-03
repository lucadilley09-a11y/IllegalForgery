// The player body and everything it can do: walk, run, jump, slide, grab any steep surface and climb it, lunge, mantle over
// ledges, hang from ropes, fall, tumble and pass out. The body is three spheres resolved against the real terrain triangles.
import * as THREE from 'three';
import { CFG } from './config.js';
import { clamp, lerp, smoothstep } from './rng.js';

const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), fwd = new THREE.Vector3(), rgt = new THREE.Vector3();
const near = {}, near2 = {}, contact = {};
const m1 = new THREE.Vector3(), m2 = new THREE.Vector3(), m3 = new THREE.Vector3();

export class Player {
  constructor(world, survival, inventory) {
    this.world = world; this.sv = survival; this.inv = inventory;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.pitch = 0;
    this.mode = 'air'; this.cn = new THREE.Vector3(0, 0, 1); // smoothed wall normal while climbing
    this.climbUp = new THREE.Vector3(0, 1, 0); this.climbRight = new THREE.Vector3(1, 0, 0);
    this.flags = {}; this.c = contact; this.fallStartY = 0; this.coyote = 0; this.regrabCd = 0; this.lungeT = 0;
    this.tumbleT = 0; this.downT = 0; this.mantle = null; this.rope = null; this.eyeH = CFG.player.eye; this.bob = 0; this.roll = 0;
    this.stepDist = 0; this.events = []; this.crouching = false; this.cv = new THREE.Vector3(); this.slipT = 0; this.slipping = false; this.recover = 0; this.dip = 0; this.jumpBuf = 0; this.lean = 0; this.hitCd = 0; this.lastGround = 0; this.airTime = 0; this.slipping = false;
  }
  emit(type, data) { this.events.push({ type, ...data }); }
  spawn(x, y, z, yaw = 0) { this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.yaw = yaw; this.pitch = 0; this.mode = 'air'; this.fallStartY = y; this.tumbleT = 0; this.downT = 0; this.rope = null; this.mantle = null; }
  get chest() { return v3.set(this.pos.x, this.pos.y + 1.05, this.pos.z); }
  look(out = new THREE.Vector3()) { const cp = Math.cos(this.pitch); return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp); }
  get grounded() { return this.mode === 'ground'; }
  get climbing() { return this.mode === 'climb' || this.mode === 'rope'; }

  update(dt, inp, g) {
    const P = CFG.player, S = CFG.stamina, sv = this.sv, F = this.flags;
    F.sprinting = F.climbMoving = F.hanging = F.exert = F.atPiton = F.moving = false; F.rest = false;
    this.regrabCd -= dt; this.hitCd -= dt; this.lungeT -= dt; this.recover = Math.max(0, this.recover - dt); this.dip = Math.max(0, this.dip - dt * 3.2);
    this.jumpBuf = inp.jumpPressed ? 0.13 : Math.max(0, this.jumpBuf - dt); // a jump pressed just before landing still counts
    this.yaw -= inp.lookX; this.pitch = clamp(this.pitch - inp.lookY, -1.5, 1.5);
    this.crouching = inp.crouch && this.mode === 'ground';
    this.eyeH += ((this.crouching ? P.eyeCrouch : P.eye) - this.eyeH) * Math.min(1, dt * 12);
    // forbidden ground: fog walls are closed until their fire is lit
    const wallZ = this.world.fogWallBlocks(this.pos.z); if (wallZ !== null && this.pos.z < wallZ) { this.pos.z = wallZ; if (this.vel.z < 0) this.vel.z = 0; }
    if (this.mode === 'down') return this._down(dt, g);
    { const sw = this.world.swampAt?.(this.pos.x, this.pos.z); this.inSwamp = !!sw && this.pos.y < sw.y + 0.9; }       // wading through Gloom water: half speed, a lower jump
    if (this.mode === 'tumble') return this._tumble(dt, g);
    if (this.mode === 'mantle') return this._mantle(dt, g);
    if (this.mode === 'ground') this._ground(dt, inp, g);
    else if (this.mode === 'air') this._air(dt, inp, g);
    else if (this.mode === 'climb') this._climb(dt, inp, g);
    else if (this.mode === 'rope') this._rope(dt, inp, g);
    // thorns, lava
    if (contact.hazard === 'thorn' && this.hitCd <= 0) { this.hitCd = 0.7; sv.add('injury', 5); sv.poisonTime = Math.max(sv.poisonTime, 2); this.emit('hurt', { kind: 'thorn' }); }
    const lava = this.world.lavaAt(this.pos.x, this.pos.z);
    if (lava && this.pos.y < lava.y + 0.6) { if (this.hitCd <= 0) { this.hitCd = 0.8; sv.add('injury', 14); sv.add('hot', 18); this.vel.y = 9; if (this.mode !== 'air') { this.mode = 'air'; this.fallStartY = this.pos.y; } this.emit('hurt', { kind: 'lava' }); } }
    if (this.pos.y < CFG.seaLevel - 0.6 && this.pos.z > 5) { this.vel.multiplyScalar(0.9); this.fallStartY = this.pos.y; }
    if (this.pos.y > this.fallStartY && this.mode === 'air') this.fallStartY = this.pos.y;
  }

  // ---- shared movement ---------------------------------------------------------------------------------------------
  _basis() { fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); rgt.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }
  _wish(inp, out) { this._basis(); out.set(0, 0, 0).addScaledVector(fwd, inp.move.z).addScaledVector(rgt, inp.move.x); const l = out.length(); if (l > 1) out.divideScalar(l); return l; }
  _integrate(dt) {
    const w = this.world, steps = Math.max(1, Math.ceil(this.vel.length() * dt / 0.2)), sdt = dt / steps; let ground = false, wall = false;
    for (let s = 0; s < steps; s++) {
      this.pos.addScaledVector(this.vel, sdt); w.resolveBody(this.pos, contact);
      if (contact.ground) { ground = true; const d = this.vel.x * contact.gnx + this.vel.y * contact.gny + this.vel.z * contact.gnz; if (d < 0) this.vel.addScaledVector(v1.set(contact.gnx, contact.gny, contact.gnz), -d); }
      if (contact.wall) { wall = true; const d = this.vel.x * contact.wnx + this.vel.y * contact.wny + this.vel.z * contact.wnz; if (d < 0) this.vel.addScaledVector(v1.set(contact.wnx, contact.wny, contact.wnz), -d); }
    }
    contact.ground = ground; contact.wall = wall; return ground;
  }
  _speedMod() { const a = this.sv.aff; return clamp(1 - a.injury * 0.004 - a.drowsy * 0.003, 0.5, 1) * (this.inSwamp ? 0.5 : 1); }

  // ---- on the ground ----------------------------------------------------------------------------------------------
  _ground(dt, inp, g) {
    const P = CFG.player, S = CFG.stamina, sv = this.sv, F = this.flags;
    const wl = this._wish(inp, v2), has = wl > 0.05; F.moving = has;
    const canSprint = inp.sprint && has && sv.canExert && !this.crouching;
    F.sprinting = canSprint;
    const speed = (this.crouching ? P.crouch : canSprint ? P.sprint : P.walk) * this._speedMod() * (this.recover > 0 ? 0.5 + 0.5 * (1 - this.recover / 0.5) : 1);
    // steeper ground slows you more and more, until at 70 degrees you slip: up to 72% of your speed is lost going uphill, about half of that across or downhill
    const slopeDeg = Math.acos(Math.max(-1, Math.min(1, contact.gny))) * 57.2958, SL = P.slope, t = Math.max(0, Math.min(1, (slopeDeg - SL.from) / (SL.to - SL.from))), ts = t * t * (3 - 2 * t);
    const up = v2.length() > 1e-4 ? -(v2.x * contact.gnx + v2.z * contact.gnz) / v2.length() / Math.max(1e-4, Math.hypot(contact.gnx, contact.gnz)) : 0;
    const slopeMul = 1 - ts * (up > 0.25 ? SL.uphill : SL.level * SL.uphill); this.slopeMul = slopeMul;
    v2.multiplyScalar(speed * slopeMul);
    // follow the slope so you walk up and down hills at a steady pace
    const gn = v1.set(contact.gnx, contact.gny, contact.gnz); v2.addScaledVector(gn, -v2.dot(gn));
    if (has) {
      v3.copy(v2).sub(this.vel); const l = v3.length(), mx = P.accel * dt; if (l > mx) v3.multiplyScalar(mx / l); this.vel.add(v3);
      this.vel.y -= 1.2 * dt * 30 * 0; // contact is kept by the push below
    } else this.vel.set(0, 0, 0);
    this.vel.addScaledVector(gn, -1.0); // a gentle press straight into the ground keeps contact on slopes (straight into it, so you never creep downhill when standing still)
    if (F.sprinting) { sv.drain(S.sprint, dt); F.exert = true; }
    this.coyote = 0.12;
    if (this.jumpBuf > 0 && sv.canExert && this.recover < 0.28) {
      this.jumpBuf = 0; this.vel.y = P.jump * (this.inSwamp ? 0.71 : 1); sv.spend(S.jump + (F.sprinting ? 4 : 0)); this.mode = 'air'; this.fallStartY = this.pos.y; this.emit('jump', {}); this.coyote = 0; F.exert = true;
    }
    const was = this.pos.y; this._integrate(dt);
    if (!contact.ground && this.mode === 'ground') { this.mode = 'air'; this.fallStartY = Math.max(this.pos.y, was); this.airTime = 0; }
    else if (this.mode === 'ground') this.lastGround = this.pos.y;
    // too steep to stand on: slide
    if (this.mode === 'ground' && has) { this.stepDist += Math.hypot(this.vel.x, this.vel.z) * dt; const stride = F.sprinting ? 2.6 : 1.9; if (this.stepDist > stride) { this.stepDist = 0; this.emit('step', { sprint: F.sprinting }); } }
    if (inp.grab && this.regrabCd <= 0) this._tryGrab(inp, g);
  }

  // ---- in the air -------------------------------------------------------------------------------------------------
  _air(dt, inp, g) {
    const P = CFG.player, sv = this.sv, F = this.flags;
    this.airTime += dt;
    const wl = this._wish(inp, v2);
    if (wl > 0.05) { v2.multiplyScalar(P.airAccel * dt); const sp = Math.hypot(this.vel.x, this.vel.z); this.vel.x += v2.x; this.vel.z += v2.z; const cap = Math.max(P.sprint * 1.05, sp); const n = Math.hypot(this.vel.x, this.vel.z); if (n > cap) { this.vel.x *= cap / n; this.vel.z *= cap / n; } }
    const glide = this.lungeGlide > 0 ? 0.3 : 1; this.lungeGlide = Math.max(0, (this.lungeGlide || 0) - dt);
    this.vel.y = Math.max(-55, this.vel.y - P.gravity * glide * dt);
    const gust = this.world.weather.gust; if (gust > 0.01) { this.vel.x += Math.sin(this.world.time * 0.5) * gust * 2 * dt; }
    if (this.jumpBuf > 0 && this.coyote > 0 && sv.canExert) { this.jumpBuf = 0; this.vel.y = P.jump; sv.spend(CFG.stamina.jump); this.coyote = 0; this.emit('jump', {}); }
    this.coyote = Math.max(0, this.coyote - dt);
    const preVy = this.vel.y; this._integrate(dt);
    if (contact.ground && preVy <= 0.5) { this._land(preVy, g); return; }
    if (inp.grab && this.regrabCd <= 0) this._tryGrab(inp, g);
  }

  _land(vy, g) {
    const F = CFG.fall, fall = this.fallStartY - this.pos.y, sv = this.sv, wet = this.pos.y < CFG.seaLevel + 0.4 && this.pos.z > 5;
    this.mode = 'ground'; this.vel.set(this.vel.x * 0.5, 0, this.vel.z * 0.5);
    if (!wet && fall > F.safe) {
      const inj = (fall - F.safe) * F.perMetre + 2; sv.add('injury', inj);
      this.emit('hardLanding', { fall, injury: inj }); if (fall > F.tumble) this._startTumble(0.9 + Math.min(2, (fall - F.tumble) * 0.12), this.vel);
    } else if (fall > 1.2) this.emit('land', { fall });
    if (!wet && fall > 2.2) { this.recover = Math.min(0.5, 0.12 + fall * 0.035); this.dip = Math.min(1, 0.25 + fall * 0.06); }
    // a jump pressed in the last moments of the fall goes straight off the ground (the buffer is consumed on the next ground tick)
  }
  _startTumble(t, v) { this.mode = 'tumble'; this.tumbleT = t; this.tumbleMax = t; this.roll = 0; this.emit('tumble', { t }); }
  _tumble(dt, g) {
    this.tumbleT -= dt; const P = CFG.player; this.vel.y = Math.max(-40, this.vel.y - P.gravity * dt); this.vel.x *= 1 - Math.min(1, dt * 2.2); this.vel.z *= 1 - Math.min(1, dt * 2.2);
    this._integrate(dt); this.roll += dt * 7 * (this.tumbleT / this.tumbleMax + 0.2); this.flags.tumbling = true;
    if (this.tumbleT <= 0) { this.mode = contact.ground ? 'ground' : 'air'; this.roll = 0; this.fallStartY = this.pos.y; this.flags.tumbling = false; }
  }
  _down(dt, g) {
    this.downT += dt; this.vel.y -= CFG.player.gravity * dt; this.vel.x *= 0.8; this.vel.z *= 0.8; this._integrate(dt);
    this.eyeH += (0.45 - this.eyeH) * Math.min(1, dt * 4); this.flags.down = true;
  }
  goDown() { this.mode = 'down'; this.downT = 0; this.rope = null; this.emit('passedOut', {}); }
  wake() { this.mode = 'air'; this.fallStartY = this.pos.y; this.eyeH = CFG.player.eye; this.flags.down = false; }

  // ---- grabbing and climbing --------------------------------------------------------------------------------------------
  _tryGrab(inp, g) {
    const P = CFG.player, sv = this.sv, w = this.world; if (!sv.canExert) return false;
    const ch = this.chest, c0 = this.pos.y;
    const rr = w.ropeNear(this.pos, ch.y, 0.85);
    if (rr) { this.rope = rr.rope; this.ropeI = rr.i; this.mode = 'rope'; this.rope.hold = rr.i; this.emit('grab', { kind: 'rope' }); return true; }
    if (!w.nearest(ch.x, ch.y, ch.z, P.reach, near)) return false;
    this.look(v2); const facing = -(v2.x * near.nx + v2.y * near.ny + v2.z * near.nz);
    if (facing < 0.12) return false;
    if (near.ny > 0.86 && this.mode === 'ground') return false; // not worth grabbing: it is just the floor
    const carry = this.vel.clone(); this.mode = 'climb'; this.cn.set(near.nx, near.ny, near.nz); this.slipping = false; this.slipT = 0;
    // keep a little of the speed you arrived with: catching a wall mid-lunge carries you on for a moment instead of stopping dead
    this.cv.copy(carry).addScaledVector(this.cn, -carry.dot(this.cn)).clampLength(0, 3.2); this.vel.set(0, 0, 0);
    this.emit('grab', { kind: near.kind, x: near.x, y: near.y, z: near.z }); return true;
  }
  _release(vx = 0, vy = 0, vz = 0) { this.mode = 'air'; this.vel.set(vx, vy, vz); this.fallStartY = Math.max(this.fallStartY, this.pos.y); this.coyote = 0.08; this.regrabCd = 0.25; this.emit('release', {}); }

  _climb(dt, inp, g) {
    const P = CFG.player, S = CFG.stamina, sv = this.sv, w = this.world, F = this.flags;
    if (!inp.grab) return this._release(this.vel.x * 0.5, 0, this.vel.z * 0.5);
    const ch = this.chest;
    if (!w.nearest(ch.x, ch.y, ch.z, P.reach * 1.7, near)) return this._release();
    this.cn.lerp(v1.set(near.nx, near.ny, near.nz), Math.min(1, dt * 14)).normalize();
    const n = this.cn;
    const up = this.climbUp.copy(UP).addScaledVector(n, -n.y); if (up.lengthSq() < 0.02) { this._basis(); up.copy(fwd); } up.normalize();
    const right = this.climbRight.crossVectors(up, n).normalize();
    const iy = inp.move.z, ix = inp.move.x, mod = this._speedMod();
    const wetter = 1 + this.world.weather.rain * 0.4 + this.world.weather.gust * 0.25;
    const strain = 1 + this.sv.aff.injury * 0.004;           // being hurt makes everything cost more
    const piton = w.pitonNear(this.pos, ch.y); F.atPiton = !!piton;
    const wantMove = Math.abs(iy) > 0.05 || Math.abs(ix) > 0.05;
    F.hanging = true;

    // Out of stamina: the grip goes. You slide down the wall, faster and faster, for about a second before you let go.
    // (Hold on and lunge just before it hits zero and you can still re-grab: the "double grab".)
    let slip = false;
    if (!sv.canExert) {
      if (!this.slipping) { this.slipping = true; this.slipT = 0; this.emit('gripLost', {}); }
      this.slipT += dt; slip = true; F.exert = true;
      if (this.slipT > 1.05) { this.slipping = false; return this._release(this.cv.x, this.cv.y, this.cv.z); }
    }
    let target;
    if (slip) target = v2.copy(up).multiplyScalar(-(0.5 + this.slipT * 3.6));
    else {
      const speedY = (iy > 0 ? P.climbUp : P.climbDown) * mod, speedX = P.climbSide * mod;
      // diagonal input should not be faster than straight climbing
      const m = Math.hypot(iy, ix) > 1 ? 1 / Math.hypot(iy, ix) : 1;
      target = v2.set(0, 0, 0).addScaledVector(up, iy * speedY * m).addScaledVector(right, ix * speedX * m);
      // drain: moving costs more than hanging; a piton makes hanging free and lets stamina come back
      if (piton) { F.rest = true; F.exert = wantMove; if (wantMove) sv.drain(S.climbMove * 0.7 * wetter * strain, dt); }
      else { sv.drain((wantMove ? S.climbMove : S.climbHold) * wetter * strain * (iy < 0 ? 0.6 : 1), dt); F.exert = true; }
    }
    // Speed eases in and out (arms take a moment to get going and to stop), never a hard start or stop.
    const k = 1 - Math.exp(-dt * (wantMove || slip ? 11 : 15));
    this.cv.lerp(target, k);
    const moving = this.cv.lengthSq() > 0.0009;
    F.climbMoving = wantMove && !slip;

    // ledge: reach the top and pull over
    if (iy > 0.05 && !slip && this._startMantle(n)) return;
    // lunge: a quick leap along the wall, aimed by what you are pressing. Costs stamina; hold grab and you catch the wall again.
    if (inp.jumpPressed && this.lungeT <= 0 && sv.effective > S.lunge * 0.5 && !slip) {
      sv.spend(S.lunge * strain); this.lungeT = P.lungeCooldown;
      const sideOnly = Math.abs(ix) > 0.05 && iy <= 0.05, vy = sideOnly ? 0.4 : 1;
      this.vel.set(0, 0, 0).addScaledVector(up, P.lunge * vy * (iy < -0.05 ? -0.5 : 1)).addScaledVector(right, ix * P.lunge * (sideOnly ? 0.75 : 0.35)).addScaledVector(n, 0.5);
      this.mode = 'air'; this.regrabCd = 0.3; this.lungeGlide = 0.34; this.fallStartY = this.pos.y; this.emit('lunge', {}); return;
    }
    // Hanging still means exactly still. Only when moving do we advance along the wall and re-seat against it.
    this.fallStartY = this.pos.y;
    if (!moving) { this.vel.set(0, 0, 0); this.cv.set(0, 0, 0); this.climbMoveAmt = 0; return; }
    const nc = v3.copy(ch).addScaledVector(this.cv, dt);
    // keep the chest a fixed distance off the surface. Only the distance is corrected (along the real direction to the nearest
    // point), so sideways and upward motion along the wall is kept and corners and bumps are rounded rather than snapped to.
    for (let kk = 0; kk < 2; kk++) {
      if (!w.nearest(nc.x, nc.y, nc.z, 1.6, near2)) break;
      const dd = near2.dist;
      if (dd > 0.03) v1.set(nc.x - near2.x, nc.y - near2.y, nc.z - near2.z).divideScalar(dd); else v1.set(near2.nx, near2.ny, near2.nz);
      if (dd < P.hold) nc.addScaledVector(v1, Math.min(0.5, P.hold - dd));
      else if (dd > P.hold + 0.3) nc.addScaledVector(n, -Math.min(0.5, dd - P.hold - 0.3));
    }
    const px = this.pos.x, py = this.pos.y, pz = this.pos.z;
    this.pos.set(nc.x, nc.y - 1.05, nc.z); w.resolveBody(this.pos, contact);
    this.vel.set((this.pos.x - px) / dt, (this.pos.y - py) / dt, (this.pos.z - pz) / dt).clampLength(0, 6);
    this.climbMoveAmt = 1;
    this.stepDist += this.cv.length() * dt; if (this.stepDist > 0.8) { this.stepDist = 0; this.emit(slip ? 'scrape' : 'handhold', {}); }
  }

  // Can we pull ourselves over a lip within reach? If so, start the mantle.
  _startMantle(n) {
    const T = this.world.terrain, p = this.pos;
    m1.set(-n.x, 0, -n.z); if (m1.lengthSq() < 0.05) { this._basis(); m1.copy(fwd); } m1.normalize();
    for (const d of [0.75, 1.1, 1.5]) {
      const x = p.x + m1.x * d, z = p.z + m1.z * d, h = T.heightAt(x, z), rise = h - p.y;
      if (rise < 0.5 || rise > 1.75) continue;
      T.normalAt(x, z, m2); if (m2.y < 0.74) continue;
      T.normalAt(x + m1.x * 0.5, z + m1.z * 0.5, m3); if (m3.y < 0.7) continue;
      this.mantle = { from: p.clone(), to: new THREE.Vector3(x + m1.x * 0.15, h + 0.02, z + m1.z * 0.15), t: 0 }; this.mode = 'mantle'; this.sv.spend(3); this.emit('mantle', {}); return true;
    }
    return false;
  }
  _mantle(dt, g) {
    const m = this.mantle; m.t += dt / 0.5; const k = Math.min(1, m.t), e = k * k * (3 - 2 * k);
    this.pos.lerpVectors(m.from, m.to, e); this.pos.y += Math.sin(k * Math.PI) * 0.25; this.vel.set(0, 0, 0); this.flags.exert = true; this.flags.hanging = true;
    if (k >= 1) { this.mode = 'ground'; this.mantle = null; this.fallStartY = this.pos.y; this.regrabCd = 0.2; this.world.resolveBody(this.pos, contact); this.emit('mantleDone', {}); }
  }

  // ---- ropes --------------------------------------------------------------------------------------------------------------
  // On a rope you hang from a point of the simulated rope. W / S climb along it, A / D pump the swing,
  // Space jumps off with the swing's speed, letting go drops you with it.
  _rope(dt, inp, g) {
    const P = CFG.player, S = CFG.stamina, sv = this.sv, F = this.flags, r = this.rope, w = this.world;
    const letGo = (vx, vy, vz) => { r.hold = -1; r.push.set(0, 0, 0); this.rope = null; this._release(vx, vy, vz); };
    if (!r) return this._release();
    if (!inp.grab || !sv.canExert) return letGo(this.vel.x, this.vel.y, this.vel.z);
    F.hanging = true; const iy = inp.move.z, ix = inp.move.x; F.climbMoving = Math.abs(iy) > 0.05;
    sv.drain((F.climbMoving ? S.rope : S.ropeHold) * (1 + sv.aff.injury * 0.004), dt); F.exert = true;
    this.ropeI = Math.max(1, Math.min(r.n - 0.05, this.ropeI - iy * P.ropeSpeed * this._speedMod() * dt / r.seg));
    if (iy > 0.05 && this.ropeI <= 1.05) { this._basis(); if (this._startMantle(m1.copy(fwd).negate())) { r.hold = -1; this.rope = null; return; } }
    r.hold = this.ropeI; this._basis(); r.push.copy(rgt).multiplyScalar(ix * 30).addScaledVector(fwd, (inp.sprint ? 1 : 0) * 22);
    const pt = w.ropePoint(r, this.ropeI, v3), px = this.pos.x, py = this.pos.y, pz = this.pos.z;
    this.pos.set(pt.x - fwd.x * 0.32, pt.y - 1.05, pt.z - fwd.z * 0.32); w.resolveBody(this.pos, contact);
    this.vel.set((this.pos.x - px) / dt, (this.pos.y - py) / dt, (this.pos.z - pz) / dt).clampLength(0, 14);
    this.fallStartY = this.pos.y;
    if (inp.jumpPressed) { sv.spend(S.lunge * 0.6); const l = this.look(v2); this.emit('lunge', {}); return letGo(this.vel.x + l.x * 3, Math.max(this.vel.y, 0) + 5.5, this.vel.z + l.z * 3); }
    if (F.climbMoving) { this.stepDist += Math.abs(iy) * P.ropeSpeed * dt; if (this.stepDist > 0.7) { this.stepDist = 0; this.emit('handhold', {}); } }
  }
}
