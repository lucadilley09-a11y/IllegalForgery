// The AI guard. It plays by the same rules as a player guard: it can only catch a forger it has seen doing
// something, it can search people, and it can take down a fake it has looked at for long enough.
// It knows nothing it could not see: no through-wall sight, no peeking at hidden paintings.
// Pure logic. The caller supplies what the guard can see and applies what it decides.

export const NODES = {
  a1: [-10, -1.9], a2: [0, -1.9], a3: [10, -1.9],
  b1: [-10.5, 1.9], b2: [0, 1.9], b3: [10.5, 1.9],
  w0: [-8.6, -5], w1: [-8, -9], w2: [-8.6, -12.5], w4: [-5, -9],
  c0: [0, -5], cw: [-3.6, -5.8], ce: [3.6, -5.8], cw3: [-3.6, -9], ce3: [3.6, -9], cw2: [-3.6, -12.2], ce2: [3.6, -12.2], cs: [0, -12.8],
  e0: [8.6, -5], e1: [8, -9], e2: [8.6, -12.5], e4: [5, -9],
  l0: [0, 5], l1: [0, 8], l2: [0, 12.5],
};
export const EDGES = [
  ['a1', 'a2'], ['a2', 'a3'], ['b1', 'b2'], ['b2', 'b3'], ['a2', 'b2'], ['a1', 'b1'], ['a3', 'b3'],
  ['a1', 'w0'], ['w0', 'w1'], ['w1', 'w2'], ['w1', 'w4'],
  ['a2', 'c0'], ['c0', 'cw'], ['c0', 'ce'], ['cw', 'w4'], ['ce', 'e4'], ['w4', 'cw3'], ['cw3', 'cw'], ['cw3', 'cw2'], ['cw2', 'cs'], ['cs', 'ce2'], ['ce2', 'ce3'], ['ce3', 'e4'], ['ce3', 'ce'],
  ['a3', 'e0'], ['e0', 'e1'], ['e1', 'e2'], ['e1', 'e4'],
  ['b2', 'l0'], ['l0', 'l1'], ['l1', 'l2'],
];
function makeAdj(nodes, edges) {
  const adj = {};
  for (const k of Object.keys(nodes)) adj[k] = [];
  for (const [a, b] of edges) { adj[a].push(b); adj[b].push(a); }
  return adj;
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Shortest walk along the graph between two nodes.
function route(NODES, ADJ, from, to) {
  const d = { [from]: 0 }, prev = {}, open = new Set([from]);
  while (open.size) {
    let u = null;
    for (const k of open) if (u === null || d[k] < d[u]) u = k;
    open.delete(u);
    if (u === to) break;
    for (const v of ADJ[u]) {
      const nd = d[u] + dist(NODES[u], NODES[v]);
      if (d[v] === undefined || nd < d[v]) { d[v] = nd; prev[v] = u; open.add(v); }
    }
  }
  const path = [];
  for (let k = to; k; k = prev[k]) { path.unshift(k); if (k === from) break; }
  return path[0] === from ? path : [];
}

const LEVELS = {
  easy: { react: 0.9, chase: 4.4, patrol: 2.6, search: 0.25, memory: 3 },
  normal: { react: 0.55, chase: 5.2, patrol: 3.1, search: 0.5, memory: 5 },
  hard: { react: 0.3, chase: 5.9, patrol: 3.5, search: 0.8, memory: 8 },
};

export class AiGuard {
  constructor(handlers) {
    this.h = handlers;         // { onCatch(id, what), onSearch(id), onFound(slot) }
    this.x = 8; this.z = 10.5; this.yaw = Math.PI / 2; this.fl = 0;
    this.nodes = NODES; this.adj = makeAdj(NODES, EDGES);
    this.moving = false;
    this.mode = 'patrol';
    this.path = [];            // node ids still to walk
    this.goal = null;          // a free point to walk to once the path is done
    this.dwell = 0;
    this.seeing = new Map();   // forger id -> seconds spent watching them do something
    this.target = null;        // { id, x, z, lastSeen }
    this.searchedAt = new Map();
    this.hold = null;          // { kind, id|slot, t, need }
    this.lastPost = null;
  }

  // The walking graph of the map in play: node id -> [x, z, floor], and the pairs of nodes joined by a walkable line.
  setGraph(nodes, edges) { this.nodes = nodes; this.adj = makeAdj(nodes, edges); }

  hear(x, z, fl = 0) { if (this.mode === 'patrol' && (fl | 0) === this.fl) this.noise = { x, z, fl: fl | 0 }; }
  // A noise while on patrol: drop everything and hurry over (runs, instead of the usual walk).

  reset(spawn = [8, 10.5]) {
    this.x = spawn[0]; this.z = spawn[1]; this.yaw = Math.PI / 2; this.fl = 0;
    this.mode = 'patrol'; this.path = []; this.goal = null; this.dwell = 1; this.seeing.clear();
    this.target = null; this.searchedAt.clear(); this.hold = null;
  }

  nearestNode(ctx) {
    let best = null, bd = 1e9;
    for (const [k, p] of Object.entries(this.nodes)) {
      if ((p[2] | 0) !== this.fl) continue;
      const d = Math.hypot(p[0] - this.x, p[1] - this.z);
      if (d < bd && (d < 1.2 || ctx.los(this.x, this.z, p[0], p[1], this.fl))) { bd = d; best = k; }
    }
    return best;
  }

  goTo(nodeId, ctx, point) {
    const from = this.nearestNode(ctx);
    if (!from) return;
    this.path = route(this.nodes, this.adj, from, nodeId);
    this.goal = point || null;
  }

  pickPatrolGoal(ctx) {
    // Half the time, go and look at a painting; otherwise wander between rooms.
    if (ctx.slots.length && Math.random() < 0.5) {
      const s = ctx.slots[Math.floor(Math.random() * ctx.slots.length)];
      const px = s.x + s.nx * 2.2, pz = s.z + s.nz * 2.2;
      let best = null, bd = 1e9;
      for (const [k, p] of Object.entries(this.nodes)) {
        if ((p[2] | 0) !== (s.fl | 0)) continue;
        const d = Math.hypot(p[0] - px, p[1] - pz);
        if (d < bd && ctx.los(px, pz, p[0], p[1], s.fl | 0)) { bd = d; best = k; }
      }
      if (best) { this.goTo(best, ctx, [px, pz]); this.faceSlot = s; return; }
    }
    const keys = Object.keys(this.nodes);
    this.goTo(keys[Math.floor(Math.random() * keys.length)], ctx);
    this.faceSlot = null;
  }

  walkToward(tx, tz, speed, dt) {
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
    if (d < 0.05) return true;
    const s = Math.min(d, speed * dt);
    this.x += (dx / d) * s; this.z += (dz / d) * s;
    this.yaw = Math.atan2(-dx, -dz);
    this.moving = true;
    return d - s < 0.08;
  }

  // ctx: { forgers: [{id,x,z,fl,doing,hidden}], slots: [{x,z,nx,nz,fl,state}], los(ax,az,bx,bz,fl), level }
  step(dt, ctx, now) {
    const L = LEVELS[ctx.level] || LEVELS.normal;
    this.moving = false;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);

    // --- what can the guard see right now?
    let spotted = null;
    for (const f of ctx.forgers) {
      const dx = f.x - this.x, dz = f.z - this.z, d = Math.hypot(dx, dz);
      const seen = (f.fl | 0) === this.fl && d < 14 && d > 0.01 && (dx * fx + dz * fz) / d > 0.5 && ctx.los(this.x, this.z, f.x, f.z, this.fl);
      f.seen = seen; f.d = d;
      if (seen && f.doing) {
        const t = (this.seeing.get(f.id) || 0) + dt;
        this.seeing.set(f.id, t);
        if (t >= L.react && (!spotted || d < spotted.d)) spotted = f;
      } else this.seeing.set(f.id, Math.max(0, (this.seeing.get(f.id) || 0) - dt * 2));
    }
    if (spotted) { this.target = { id: spotted.id, x: spotted.x, z: spotted.z, fl: spotted.fl | 0, lastSeen: now }; this.mode = 'chase'; this.hold = null; }

    // --- a search or an inspection in progress
    if (this.hold) {
      this.hold.t += dt;
      if (this.hold.t >= this.hold.need) {
        if (this.hold.kind === 'search') { this.h.onSearch(this.hold.id); this.searchedAt.set(this.hold.id, now); }
        else this.h.onFound(this.hold.slot);
        this.hold = null; this.dwell = 1.2;
      }
      return;
    }

    if (this.mode === 'chase') {
      const f = ctx.forgers.find((q) => q.id === this.target.id);
      if (f && f.seen) { this.target.x = f.x; this.target.z = f.z; this.target.fl = f.fl | 0; this.target.lastSeen = now; }
      if (f && f.seen && f.d < 2.3 && (f.doing || (now - (this.target.lastDoing || 0)) < 6000)) {
        this.h.onCatch(f.id, f.doingWhat || 'something'); this.mode = 'patrol'; this.target = null; this.dwell = 2; this.seeing.clear();
        return;
      }
      if (f && f.doing) this.target.lastDoing = now;
      if (now - this.target.lastSeen > L.memory * 1000) { this.mode = 'patrol'; this.target = null; this.dwell = 1; return; }
      // go straight at them while they are in view, otherwise to where they were last seen
      if (f && f.seen) this.walkToward(f.x, f.z, L.chase, dt);
      else if (this.target.fl === this.fl && ctx.los(this.x, this.z, this.target.x, this.target.z, this.fl)) this.walkToward(this.target.x, this.target.z, L.chase, dt);
      else {
        if (!this.path.length) this.goTo(this.nearestNodeTo(this.target.x, this.target.z, ctx, this.target.fl), ctx, this.target.fl === this.fl ? [this.target.x, this.target.z] : null);
        this.follow(L.chase, dt, ctx);
      }
      return;
    }

    // --- patrol: pat down anyone who lingers close, look over paintings, wander
    for (const f of ctx.forgers) {
      if (f.seen && f.d < 2.6 && now - (this.searchedAt.get(f.id) || -1e9) > 20000 && Math.random() < L.search * dt * 0.6) {
        this.hold = { kind: 'search', id: f.id, t: 0, need: 1.6 };
        this.yaw = Math.atan2(-(f.x - this.x), -(f.z - this.z));
        return;
      }
    }
    if (this.noise) {
      const n = this.noise; this.noise = null;
      this.goTo(this.nearestNodeTo(n.x, n.z, ctx, n.fl), ctx, [n.x, n.z]);
      this.faceSlot = null; this.dwell = 0; this.listening = 2.5; this.hurry = true;
    }
    if (this.dwell > 0) {
      this.dwell -= dt;
      // glance about while waiting
      this.yaw += Math.sin(now / 700) * dt * 0.8;
      return;
    }
    if (!this.path.length && !this.goal) {
      // arrived somewhere: if it was a painting, check it
      if (this.faceSlot) {
        const s = this.faceSlot;
        this.yaw = Math.atan2(-(s.x - this.x), -(s.z - this.z));
        this.faceSlot = null;
        if (s.state === 'fake') { this.hold = { kind: 'inspect', slot: s.i, t: 0, need: 3 }; return; }
        this.dwell = 1.5 + Math.random() * 1.5;
        return;
      }
      this.hurry = false;
      this.pickPatrolGoal(ctx);
      return;
    }
    this.follow(this.hurry ? L.chase * 0.95 : L.patrol, dt, ctx);
  }

  nearestNodeTo(x, z, ctx, fl = this.fl) {
    let best = null, bd = 1e9;
    for (const [k, p] of Object.entries(this.nodes)) {
      if ((p[2] | 0) !== (fl | 0)) continue;
      const d = Math.hypot(p[0] - x, p[1] - z);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }

  follow(speed, dt, ctx) {
    // Safety net: if something blocks the way for a while, drop the plan and pick a new one.
    if (this.lastX !== undefined && Math.hypot(this.x - this.lastX, this.z - this.lastZ) < speed * dt * 0.2) this.stuck = (this.stuck || 0) + dt; else this.stuck = 0;
    this.lastX = this.x; this.lastZ = this.z;
    if (this.stuck > 1.2) { this.path = []; this.goal = null; this.faceSlot = null; this.stuck = 0; this.dwell = 0.3; return; }
    if (this.path.length) {
      const p = this.nodes[this.path[0]];
      if (this.walkToward(p[0], p[1], speed, dt)) this.path.shift();
    } else if (this.goal) {
      if (this.walkToward(this.goal[0], this.goal[1], speed, dt)) this.goal = null;
    }
  }
}
