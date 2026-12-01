// Maps: where everything stands, where people start, where visitors walk and where the AI guard may go.
// Every map has the same 30 by 30 footprint and the same front door at the south, so the yard and vans are shared.
import { NODES as MUSEUM_NODES, EDGES as MUSEUM_EDGES } from './ai.js';
import { ZONES as MUSEUM_ZONES } from './crowd.js';

const guardSpawnDefault = (i) => [8 + i * 1.2, 10.5, Math.PI / 2];
const forgerSpawnDefault = (i, n) => [(i - (n - 1) / 2) * 1.0, 13, 0];


// ---------------------------------------------------------------------------
// Helpers shared by the new maps
// ---------------------------------------------------------------------------

const PI = Math.PI;
const FACE = { S: 0, N: PI, E: PI / 2, W: -PI / 2 }; // the way a painting faces: toward +z, -z, +x, -x

function canvasTex(THREE, size, draw, rx, rz) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, rz);
  t.magFilter = THREE.NearestFilter;
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// A patterned carpet: a base colour, a darker border stripe and a pale diamond, tiled.
function carpetTex(THREE, base, stripe, diamond, rx, rz) {
  return canvasTex(THREE, 64, (g, S) => {
    g.fillStyle = base; g.fillRect(0, 0, S, S);
    g.fillStyle = stripe; g.fillRect(0, 0, S, 5); g.fillRect(0, S - 5, S, 5);
    g.fillStyle = diamond;
    g.beginPath(); g.moveTo(S / 2, 14); g.lineTo(S - 16, S / 2); g.lineTo(S / 2, S - 14); g.lineTo(16, S / 2); g.closePath(); g.fill();
    g.fillStyle = base;
    g.beginPath(); g.moveTo(S / 2, 24); g.lineTo(S - 26, S / 2); g.lineTo(S / 2, S - 24); g.lineTo(26, S / 2); g.closePath(); g.fill();
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(0,0,0,${0.04 + (i % 5) * 0.012})`; g.fillRect((i * 37) % S, (i * 53) % S, 1, 1); }
  }, rx, rz);
}

// Herringbone-ish parquet in two tones.
function parquetTex(THREE, a, b, rx, rz) {
  return canvasTex(THREE, 64, (g, S) => {
    for (let y = 0; y < S; y += 8) for (let x = 0; x < S; x += 16) {
      const alt = ((x / 16) + (y / 8)) % 2;
      g.fillStyle = alt ? a : b; g.fillRect(x + (y / 8 % 2) * 8 - 8, y, 16, 8);
      g.fillStyle = 'rgba(20,10,4,0.55)'; g.fillRect(x + (y / 8 % 2) * 8 - 8, y, 16, 1); g.fillRect(x + (y / 8 % 2) * 8 - 8, y, 1, 8);
    }
  }, rx, rz);
}

// Pale stone slabs with joints.
function slabTex(THREE, base, joint, rx, rz) {
  return canvasTex(THREE, 64, (g, S) => {
    g.fillStyle = base; g.fillRect(0, 0, S, S);
    g.fillStyle = joint; g.fillRect(0, 0, S, 1); g.fillRect(0, 32, S, 1); g.fillRect(0, 0, 1, S); g.fillRect(32, 0, 1, 32); g.fillRect(16, 32, 1, 32);
    for (let i = 0; i < 80; i++) { g.fillStyle = `rgba(255,255,255,${0.03 + (i % 4) * 0.01})`; g.fillRect((i * 41) % S, (i * 29) % S, 2, 1); }
  }, rx, rz);
}

// Place a painting on an interior wall. axis 'x': the wall runs along x at z = w; axis 'z': along z at x = w.
// side +1 means the room is on the positive side of the wall. The wall centre line is passed; the painting sits on its face.
function onWall(api, axis, w, side, along, pw, ph, fl = 0, y = 2.3) {
  const off = 0.21 * side;
  if (axis === 'x') api.hang(along, w + off, side > 0 ? FACE.S : FACE.N, pw, ph, y, fl);
  else api.hang(w + off, along, side > 0 ? FACE.E : FACE.W, pw, ph, y, fl);
}

// The open front door in the south wall, with its exit sign (same as the museum's).
function frontDoor(api) {
  const { THREE, lambert, ROOM } = api;
  const doorFrame = lambert(0x6a4a2b);
  const w = (m) => api.world.add(m);
  for (const x of [-1.1, 1.1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.3, 0.3), doorFrame); p.position.set(x, 1.65, ROOM - 0.12); w(p); }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 0.3), doorFrame); lintel.position.set(0, 3.3, ROOM - 0.12); w(lintel);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.38), new THREE.MeshBasicMaterial({ map: api.exitTexture() }));
  sign.position.set(0, 3.8, ROOM - 0.08); sign.rotation.y = PI; w(sign);
}

// A straight stair. s = { x0, x1, z0, z1, axis: 'z', lo, hi }. Steps, a handrail on the open side, and the end blocks
// that keep people on the right floor from walking into the ramp from the wrong end.
function buildStair(api, s, color, railColor, openSide) {
  const { THREE, FH, lambert, at, bx, block } = api;
  const len = Math.abs(s.hi - s.lo), dir = Math.sign(s.hi - s.lo), n = Math.round(len / 0.5);
  const cx = (s.x0 + s.x1) / 2, wdt = s.x1 - s.x0;
  for (let i = 0; i < n; i++) {
    const top = (i + 1) * (FH / n), zc = s.lo + dir * (i + 0.5) * (len / n);
    bx(at(cx, zc), wdt, top, len / n, i % 2 ? color : color + 0x0a0a0a, 0, top / 2, 0);
  }
  const sides = openSide === 0 ? [-1, 1] : [openSide];
  for (const sd of sides) {
    const rx = sd < 0 ? s.x0 + 0.05 : s.x1 - 0.05;
    const g = at(rx, (s.lo + s.hi) / 2);
    const L = Math.hypot(len, FH);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, L), lambert(railColor));
    g.position.y = FH / 2; rail.position.y = 0.95; g.add(rail);
    g.rotation.x = dir < 0 ? Math.atan2(FH, len) : -Math.atan2(FH, len);
    g.rotation.order = 'YXZ';
    const posts = Math.round(len / 1.5);
    for (let i = 0; i <= posts; i++) {
      const t = i / posts, pz = s.lo + dir * len * t, py = t * FH;
      bx(at(rx, pz), 0.07, 0.95, 0.07, railColor, 0, py + 0.475, 0);
    }
    block(rx, (s.lo + s.hi) / 2, 0.08, len / 2);
  }
  // the ramp's top end is closed to people on the lower floor
  const topZ = s.hi - dir * 0.2;
  block(cx, topZ + dir * 0.35, wdt / 2, 0.15, 0);
  // and its bottom end is closed to people on the upper floor
  block(cx, s.lo - dir * 0.2, wdt / 2, 0.15, 1);
}

// A railing: a collider for the floor given plus a brass rail and posts for the eye.
function railing(api, axis, fixed, a, b, fl, color = 0xb08d4b) {
  const { FH, bx, at, block } = api;
  const y0 = fl * FH, len = b - a, mid = (a + b) / 2;
  if (axis === 'x') { bx(at(mid, fixed), len, 0.07, 0.07, color, 0, y0 + 1.0, 0); bx(at(mid, fixed), len, 0.05, 0.05, color, 0, y0 + 0.5, 0); block(mid, fixed, len / 2, 0.1, fl); }
  else { bx(at(fixed, mid), 0.07, 0.07, len, color, 0, y0 + 1.0, 0); bx(at(fixed, mid), 0.05, 0.05, len, color, 0, y0 + 0.5, 0); block(fixed, mid, 0.1, len / 2, fl); }
  const posts = Math.max(1, Math.round(len / 1.5));
  for (let i = 0; i <= posts; i++) {
    const t = a + (len * i) / posts;
    if (axis === 'x') bx(at(t, fixed), 0.06, 1.0, 0.06, color, 0, y0 + 0.5, 0); else bx(at(fixed, t), 0.06, 1.0, 0.06, color, 0, y0 + 0.5, 0);
  }
}

const bench = (api, x, z, ry = 0, len = 3.0, fl = 0) => {
  const { FH, at, bx, block } = api;
  const g = at(x, z, ry), y0 = fl * FH;
  bx(g, len + 0.2, 0.14, 0.9, 0x2d2a2e, 0, y0 + 0.52, 0);
  bx(g, len, 0.42, 0.55, 0x4a3524, 0, y0 + 0.21, 0);
  if (Math.abs(Math.sin(ry)) > 0.5) block(x, z, 0.5, len / 2 + 0.1, fl); else block(x, z, len / 2 + 0.1, 0.5, fl);
};

const plant = (api, x, z, fl = 0, s = 1) => {
  const { THREE, FH, at, part, lambert, round } = api;
  const g = at(x, z), y0 = fl * FH;
  part(g, new THREE.CylinderGeometry(0.34 * s, 0.26 * s, 0.55 * s, 7), lambert(0x7a4a34), 0, y0 + 0.28 * s, 0);
  part(g, new THREE.IcosahedronGeometry(0.58 * s, 0), lambert(0x3f6b44), 0, y0 + 1.05 * s, 0);
  part(g, new THREE.IcosahedronGeometry(0.38 * s, 0), lambert(0x4f7d4f), 0.18, y0 + 1.55 * s, 0.06);
  round(x, z, 0.4 * s, fl);
};

// A statue on a plinth, roped off: the kind of thing a visitor stops and looks at.
const sculpture = (api, x, z, fl = 0, kind = 0, color = 0x9a6b3a) => {
  const { THREE, FH, at, bx, part, lambert, block } = api;
  const y0 = fl * FH, g = at(x, z);
  bx(g, 1.2, 0.9, 1.2, 0xcfc8b8, 0, y0 + 0.45, 0);
  bx(g, 1.34, 0.12, 1.34, 0x8d8778, 0, y0 + 0.06, 0);
  if (kind === 0) {          // stacked turning blocks
    [[0.62, 0.34, 0], [0.5, 0.36, 0.42], [0.36, 0.34, 0.85], [0.2, 0.3, 1.3]].forEach(([sz, hh, rot], i) => {
      const m = part(g, new THREE.BoxGeometry(sz, hh, sz), lambert(color), 0, y0 + 1.07 + i * 0.32, 0); m.rotation.y = rot;
    });
  } else if (kind === 1) {   // a ring and a sphere
    const ring = part(g, new THREE.TorusGeometry(0.5, 0.09, 5, 10), lambert(color), 0, y0 + 1.6, 0); ring.rotation.x = 0.5;
    part(g, new THREE.IcosahedronGeometry(0.28, 1), lambert(0xd9c27a), 0, y0 + 1.6, 0);
  } else {                   // a tall twisted spire
    for (let i = 0; i < 6; i++) { const m = part(g, new THREE.BoxGeometry(0.5 - i * 0.07, 0.3, 0.5 - i * 0.07), lambert(color), 0, y0 + 1.1 + i * 0.28, 0); m.rotation.y = i * 0.5; }
  }
  block(x, z, 0.75, 0.75, fl);
};

const lampPost = (api, x, z, fl = 0) => {
  const { FH, at, bx, glow, part, THREE, round } = api;
  const g = at(x, z), y0 = fl * FH;
  bx(g, 0.2, 0.08, 0.2, 0x2a2a32, 0, y0 + 0.04, 0);
  bx(g, 0.06, 1.7, 0.06, 0x2a2a32, 0, y0 + 0.9, 0);
  part(g, new THREE.BoxGeometry(0.3, 0.3, 0.3), glow(0xffe1a6), 0, y0 + 1.85, 0);
  round(x, z, 0.2, fl);
};


// A vase on a slim stand and a glass case with a jewel inside: small things for a visitor to stop and look at.
const vase = (api, x, z, fl = 0, color = 0x4f7aa8) => {
  const { THREE, FH, at, bx, part, lambert, round } = api;
  const y0 = fl * FH, g = at(x, z);
  bx(g, 0.5, 0.95, 0.5, 0xcfc8b8, 0, y0 + 0.48, 0);
  part(g, new THREE.CylinderGeometry(0.2, 0.14, 0.42, 8), lambert(color), 0, y0 + 1.16, 0);
  part(g, new THREE.CylinderGeometry(0.1, 0.2, 0.2, 8), lambert(color), 0, y0 + 1.47, 0);
  round(x, z, 0.38, fl);
};
const showcase = (api, x, z, ry = 0, fl = 0) => {
  const { THREE, FH, at, bx, part, lambert, glow, block } = api;
  const y0 = fl * FH, g = at(x, z, ry);
  bx(g, 0.9, 0.85, 0.9, 0x3a2f2a, 0, y0 + 0.43, 0);
  bx(g, 0.78, 0.7, 0.78, 0xa8c8d8, 0, y0 + 1.2, 0).material = glow(0x9bbad0);
  part(g, new THREE.OctahedronGeometry(0.16, 0), glow(0xd9c27a), 0, y0 + 1.2, 0);
  bx(g, 0.96, 0.06, 0.96, 0x2a2a32, 0, y0 + 1.58, 0);
  block(x, z, 0.5, 0.5, fl);
};


// A bookcase or a glass-fronted cabinet standing flat against a wall, facing into the room.
const wallCase = (api, x, z, dx, dz, fl, kind, rnd) => {
  const { THREE, FH, at, bx, glow, block } = api;
  if (typeof window !== 'undefined') (window.__cases = window.__cases || []).push([x, z, dx, dz, fl, kind]);
  const y0 = fl * FH, g = at(x, z, Math.atan2(-dx, -dz));
  const W = kind === 0 ? 1.8 : 1.3, H = kind === 0 ? 2.3 : 1.9, WOOD = kind === 0 ? 0x4a3222 : 0x2f2a34;
  // an open frame (back, two sides, top, plinth) so nothing inside shares a plane with it
  bx(g, W, H, 0.04, WOOD, 0, y0 + H / 2, -0.17);
  bx(g, 0.07, H, 0.42, WOOD, -(W / 2 - 0.035), y0 + H / 2, 0);
  bx(g, 0.07, H, 0.42, WOOD, W / 2 - 0.035, y0 + H / 2, 0);
  bx(g, W, 0.08, 0.44, WOOD, 0, y0 + H + 0.0, 0);
  bx(g, W - 0.02, 0.14, 0.36, 0x2f2016, 0, y0 + 0.07, 0.01);
  if (kind === 0) {
    const cols = [0x8c2f39, 0x2f5e5a, 0xb08d4b, 0x3f4f78, 0x6a4a7a, 0xa5683a, 0x4f6f46];
    for (let r = 0; r < 4; r++) {
      const sy = 0.34 + r * 0.52;
      bx(g, W - 0.2, 0.04, 0.34, 0x2f2016, 0, y0 + sy, -0.01);
      let cx = -W / 2 + 0.2;
      while (cx < W / 2 - 0.26) { const bw = 0.07 + rnd() * 0.08, bh = 0.3 + rnd() * 0.14; bx(g, bw, bh, 0.24, cols[Math.floor(rnd() * cols.length)], cx + bw / 2, y0 + sy + 0.02 + bh / 2, -0.04); cx += bw + 0.025; }
    }
  } else {
    bx(g, W - 0.14, 0.04, 0.34, 0x2f2016, 0, y0 + 0.62, -0.01);
    bx(g, W - 0.14, 0.04, 0.34, 0x2f2016, 0, y0 + 1.3, -0.01);
    bx(g, 0.28, 0.4, 0.2, 0xd9c27a, -0.3, y0 + 0.84, -0.02).material = glow(0xd9c27a);
    bx(g, 0.22, 0.3, 0.2, 0x8c2f39, 0.25, y0 + 0.79, -0.02);
    bx(g, 0.3, 0.3, 0.2, 0x5f8a62, -0.1, y0 + 1.5, -0.02);
    bx(g, 0.2, 0.36, 0.2, 0xb08d4b, 0.3, y0 + 1.53, -0.02).material = glow(0xb08d4b);
    const pane = bx(g, W - 0.16, H - 0.2, 0.02, 0xcfe6f2, 0, y0 + H / 2 + 0.02, 0.19);
    pane.material = new THREE.MeshBasicMaterial({ color: 0xcfe6f2, transparent: true, opacity: 0.16, depthWrite: false });
    pane.renderOrder = 3;
  }
  const alongX = Math.abs(dx) > 0.5;
  block(x, z, alongX ? 0.26 : W / 2, alongX ? W / 2 : 0.26, fl);
};

function wallDressing(api, ctx, placed, rnd, nearRoute, onFloor) {
  const { free, walls, slots, floors } = ctx;
  let n = 0;
  // every spot along every wall run, on both sides, in random order
  const cand = [];
  for (const c of walls) {
    const alongX = c.hw > c.hd, half = alongX ? c.hw : c.hd, thick = alongX ? c.hd : c.hw;
    if (half < 1.2) continue;
    for (let t = -half + 1.0; t <= half - 1.0 + 1e-6; t += 0.5) for (const side of [-1, 1]) {
      const off = thick + 0.27;
      const x = alongX ? c.x + t : c.x + side * off, z = alongX ? c.z + side * off : c.z + t;
      cand.push({ x, z, dx: alongX ? 0 : -side, dz: alongX ? -side : 0, f: c.f, r: rnd() });
    }
  }
  cand.sort((p, q) => p.r - q.r);
  for (let fl = 0; fl < floors; fl++) {
    let got = 0;
    for (const k of cand) {
      if (got >= 16) break;
      if (k.f !== undefined && k.f !== fl) continue;
      const { x: px, z: pz, dx, dz } = k, tx = -dz, tz = dx;
      if (!onFloor(px, pz, fl, -0.3)) continue;
      let ok = true;
      for (const m of [-0.9, -0.45, 0, 0.45, 0.9]) {
        if (!free(px + tx * m, pz + tz * m, 0.08, fl)) ok = false;                          // nothing else where the case stands
        if (!free(px - dx * 0.85 + tx * m, pz - dz * 0.85 + tz * m, 0.25, fl)) ok = false;  // and clear floor in front of it
      }
      if (!ok) continue;
      if (nearRoute(px, pz, fl, 0.75)) continue;
      if (placed.some((p) => p.fl === fl && Math.hypot(p.x - px, p.z - pz) < 3.2)) continue;
      if (slots.some((s) => (s.fl | 0) === fl && Math.hypot(s.x - px, s.z - pz) < 1.9)) continue;
      placed.push({ x: px, z: pz, fl });
      wallCase(api, px, pz, dx, dz, fl, rnd() < 0.62 ? 0 : 1, rnd);
      got++; n++;
    }
  }
  return n;
}

// Decorate the corners of rooms on every map: plants, lamps, vases, glass cases, little benches.
// Only spots that are clear all round, tucked in a corner, off the guard's routes and away from paintings are used, so nothing ever blocks a door or a painting.
export function scatterDecor(api, ctx) {
  if (typeof window !== 'undefined') window.__cases = [];
  const { free, rects, nodes, edges, slots, floors, seed } = ctx;
  let st = seed >>> 0;
  const rnd = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; };
  const segs = [];
  for (const [a, b] of edges) { const A = nodes[a], B = nodes[b]; if (A && B) segs.push([A[0], A[1], B[0], B[1], A[2] | 0, B[2] | 0]); }
  const nearRoute = (x, z, fl, R = 1.7) => {
    for (const [ax, az, bx2, bz, fa, fb] of segs) {
      if (fa !== fl && fb !== fl) continue;
      const dx = bx2 - ax, dz = bz - az, L = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
      if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < R) return true;
    }
    return false;
  };
  const onFloor = (x, z, fl, mg = 0.7) => rects.some((r) => r.fl === fl && x > r.x1 + mg && x < r.x2 - mg && z > r.z1 + mg && z < r.z2 - mg);
  const placed = [];
  const kinds = [(x, z, fl) => plant(api, x, z, fl, 1 + rnd() * 0.3), (x, z, fl) => lampPost(api, x, z, fl), (x, z, fl) => vase(api, x, z, fl, [0x4f7aa8, 0xa8503a, 0x5f8a62, 0x8a6aa8][Math.floor(rnd() * 4)]), (x, z, fl) => showcase(api, x, z, rnd() * 3, fl)];
  let n = 0;
  for (let fl = 0; fl < floors; fl++) {
    let tries = 0, got = 0;
    while (got < 30 && tries++ < 3000) {
      const x = Math.round((rnd() * 29 - 14.5) * 2) / 2, z = Math.round((rnd() * 29 - 14.5) * 2) / 2;
      if (!onFloor(x, z, fl) || !free(x, z, 0.8, fl)) continue;
      const cx = !free(x - 2.0, z, 0.2, fl) || !free(x + 2.0, z, 0.2, fl), cz = !free(x, z - 2.0, 0.2, fl) || !free(x, z + 2.0, 0.2, fl);
      if (!(cx && cz)) continue;                      // a corner: blocked on one side in x and one in z
      if (nearRoute(x, z, fl)) continue;
      if (placed.some((p) => p.fl === fl && Math.hypot(p.x - x, p.z - z) < 3.0)) continue;
      if (slots.some((s) => (s.fl | 0) === fl && Math.hypot(s.x - x, s.z - z) < 2.3)) continue;
      placed.push({ x, z, fl });
      kinds[Math.floor(rnd() * kinds.length)](x, z, fl);
      got++; n++;
    }
  }
  n += wallDressing(api, ctx, placed, rnd, nearRoute, onFloor);
  return n;
}

const cornerCam = (api, cx, cz, tx, tz, fl = 0) => {
  const { THREE, FH, WALL_H, lambert } = api;
  const mat = lambert(0x20222a), g = new THREE.Group();
  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.1), mat); bracket.position.y = 0.15;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.4, 8), mat); body.rotation.x = PI / 2;
  g.add(bracket, body);
  g.position.set(cx, fl * FH + WALL_H - 0.5, cz); g.lookAt(tx, fl * FH + 1.2, tz); api.world.add(g);
};

const ceilLight = (api, x, z, w, d, fl = 0, color = 0xfff0d0) => {
  const { THREE, FH, WALL_H, glow } = api;
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), glow(color));
  m.position.set(x, fl * FH + WALL_H - 0.12, z); api.world.add(m);
};

const skylight = (api, x, z, w, d, y, color = 0x34456e) => {
  const { THREE, lambert, glow } = api;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.1, d + 0.4), lambert(0x15161b)); frame.position.set(x, y - 0.05, z);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), glow(color)); glass.position.set(x, y - 0.12, z);
  api.world.add(frame, glass);
};

// ---------------------------------------------------------------------------
// Map: Meridian Atrium. Two floors around a tall marble atrium with a fountain.
// Ground: lobby, the atrium, a hall under the bridge and four wing rooms. Up the twin stairs: a bridge and four more rooms.
// ---------------------------------------------------------------------------

const ATRIUM_STAIRS = [
  { x0: -5.8, x1: -3.4, z0: -8, z1: 4, axis: 'z', lo: 4, hi: -8 },
  { x0: 3.4, x1: 5.8, z0: -8, z1: 4, axis: 'z', lo: 4, hi: -8 },
];

const ATRIUM_NODES = {
  l0: [0, 12.5, 0], lw: [-10.5, 11, 0], le: [10.5, 11, 0], a0: [0, 6.5, 0],
  aw: [-2.4, 2.5, 0], ae: [2.4, 2.5, 0], awn: [-2.4, -6, 0], aen: [2.4, -6, 0], nn: [0, -11.5, 0],
  swd: [-4.6, 6.5, 0], sed: [4.6, 6.5, 0], swc: [-10.5, 4, 0], sec: [10.5, 4, 0],
  nwc: [-10.5, -9, 0], nec: [10.5, -9, 0], nwd: [-4.8, -11.5, 0], ned: [4.8, -11.5, 0], nwx: [-8, -11.5, 0], nex: [8, -11.5, 0],
  sbw: [-4.6, 5.4, 0], sbe: [4.6, 5.4, 0],
  stw: [-4.6, -9.8, 1], ste: [4.6, -9.8, 1], b0: [0, -11.5, 1], bwd: [-4.8, -11.5, 1], bed: [4.8, -11.5, 1],
  uwx: [-8, -11.5, 1], uex: [8, -11.5, 1], unwc: [-10.5, -9, 1], unec: [10.5, -9, 1], uswc: [-10.5, 3, 1], usec: [10.5, 3, 1],
};
const ATRIUM_EDGES = [
  ['l0', 'lw'], ['l0', 'le'], ['l0', 'a0'], ['lw', 'swc'], ['le', 'sec'],
  ['a0', 'aw'], ['a0', 'ae'], ['aw', 'awn'], ['ae', 'aen'], ['awn', 'nn'], ['aen', 'nn'],
  ['a0', 'swd'], ['a0', 'sed'], ['swd', 'swc'], ['sed', 'sec'],
  ['swc', 'nwc'], ['sec', 'nec'], ['nn', 'nwd'], ['nn', 'ned'], ['nwd', 'nwx'], ['ned', 'nex'], ['nwx', 'nwc'], ['nex', 'nec'],
  ['swd', 'sbw'], ['sed', 'sbe'], ['sbw', 'stw'], ['sbe', 'ste'],
  ['stw', 'bwd'], ['ste', 'bed'], ['bwd', 'b0'], ['bed', 'b0'], ['bwd', 'uwx'], ['bed', 'uex'], ['uwx', 'unwc'], ['uex', 'unec'], ['unwc', 'uswc'], ['unec', 'usec'],
];

const ATRIUM_ZONES = [
  { x0: -2.7, x1: 2.7, z0: -3, z1: 4.5, w: 2 },
  { x0: -1.8, x1: 1.8, z0: -13.2, z1: -10, w: 1 },
  { x0: -2, x1: 2, z0: 10.3, z1: 13.7, w: 1 },
  { x0: -9.8, x1: -7, z0: -1.6, z1: 4.5, w: 1 }, { x0: 7, x1: 9.8, z0: -1.6, z1: 4.5, w: 1 },
  { x0: -10.2, x1: -7.2, z0: -13, z1: -7.2, w: 1 }, { x0: 7.2, x1: 10.2, z0: -13, z1: -7.2, w: 1 },
  { x0: -10, x1: -7.2, z0: -12.5, z1: -7.2, w: 1, fl: 1 }, { x0: 7.2, x1: 10, z0: -12.5, z1: -7.2, w: 1, fl: 1 },
  { x0: -3, x1: 3, z0: -13.5, z1: -10.3, w: 1, fl: 1 },
  { x0: -9.5, x1: -7.2, z0: -1.5, z1: 4.5, w: 1, fl: 1 }, { x0: 7.2, x1: 9.5, z0: -1.5, z1: 4.5, w: 1, fl: 1 },
];

function buildAtrium(api, buildBooths) {
  const { THREE, FH, WALL_H, ROOM, lambert, glow, pool, part, at, bx, block, round, wall, floorPatch, rug, ceilingAt } = api;
  const O = ROOM + 0.2;
  const POL = 0xd8d0c0, SAGE = 0x4f6f66, PLUM = 0x5a3f55, SAND = 0xb59a6a, NAVY = 0x2f3f5e, BRICK = 0x7a3a40, HALLW = 0xc9b998;

  // ---- Floors and ceilings ----
  floorPatch(-15, 9, 15, 15, 'marble');
  rug(-10.5, 3, 5, 7, 0); rug(10.5, 3, 5, 7, 0, '#2f4a52'); rug(0, 0, 6, 4, 0, '#3b5a46');
  floorPatch(-6, -15, 6, 9, 'marble', 0, slabTex(THREE, '#cfc6b2', 'rgba(70,62,50,0.6)', 6, 12));
  floorPatch(-15, -15, -6, -3, 'wood', 0, carpetTex(THREE, '#6a2f3a', '#3b1820', '#c9a24a', 2.5, 3));
  floorPatch(-15, -3, -6, 9, 'wood', 0, parquetTex(THREE, '#8a6238', '#765128', 2.5, 3));
  floorPatch(6, -15, 15, -3, 'wood', 0, carpetTex(THREE, '#2f4a52', '#162a30', '#d9c27a', 2.5, 3));
  floorPatch(6, -3, 15, 9, 'wood', 0, parquetTex(THREE, '#8a6238', '#765128', 2.5, 3));
  ceilingAt(-15, 9, 15, 15, WALL_H);
  // the second floor is a slab with a hole where the atrium is
  floorPatch(-15, -15, -6, 9, 'wood', 1, carpetTex(THREE, '#34475f', '#1b2736', '#c9b27a', 2.5, 6));
  floorPatch(6, -15, 15, 9, 'wood', 1, carpetTex(THREE, '#4c3a52', '#271c2b', '#c9b27a', 2.5, 6));
  floorPatch(-6, -15, 6, -8, 'marble', 1, slabTex(THREE, '#cfc6b2', 'rgba(70,62,50,0.6)', 3, 2));
  // roof over the atrium, with long skylights
  ceilingAt(-6, -15, 6, 9, FH + WALL_H, 0xc9c2cf);
  skylight(api, 0, -3, 4, 14, FH + WALL_H, 0x4a5f93);
  skylight(api, 0, -11.5, 8, 2.4, FH + WALL_H, 0x4a5f93);
  for (const x of [-10.5, 10.5]) for (const z of [-9, 3]) { ceilingAt(x - 4.5, z - 6, x + 4.5, z + 6, FH + WALL_H, 0xc0b8c8); }
  skylight(api, -10.5, -9, 2.2, 4.4, FH + WALL_H, 0x3a4a78); skylight(api, 10.5, -9, 2.2, 4.4, FH + WALL_H, 0x3a4a78);

  // ---- Outer walls (two floors high) ----
  const g0 = { fl: 0, h: FH };
  const tall = { both: true, h: FH * 2 };
  wall('x', -O, -15.6, 15.6, 0x6e4a56, [], true, tall);
  wall('x', O, -15.6, -6, 0x6e8b80, [], false, tall);
  wall('x', O, -6, 6, NAVY, [[0, 2.2]], true, g0);
  wall('x', O, -6, 6, NAVY, [], true, { fl: 1 });
  wall('x', O, 6, 15.6, 0x6e8b80, [], false, tall);
  wall('z', -O, -15, 15, 0x7a3a40, [], true, tall);
  wall('z', O, -15, 15, 0x9a7433, [], true, tall);

  // ---- Ground floor interior ----
  wall('x', 9, -15, 15, HALLW, [[0, 8], [-10.5, 3.2], [10.5, 3.2]], true, g0);
  wall('z', -6, -15, 9, SAGE, [[-11.5, 3.4], [6.5, 3.4]], true, g0);
  wall('z', 6, -15, 9, SAGE, [[-11.5, 3.4], [6.5, 3.4]], true, g0);
  wall('x', -3, -15, -6, BRICK, [[-10.5, 3]], true, g0);
  wall('x', -3, 6, 15, 0x9a7433, [[10.5, 3]], true, g0);
  // ---- Upper floor interior ----
  wall('x', 9, -15, 15, HALLW, [], true, { fl: 1 });
  wall('z', -6, -15, 9, SAGE, [[-11.5, 3.4], [3, 3.4]], true, { fl: 1 });
  wall('z', 6, -15, 9, SAGE, [[-11.5, 3.4], [3, 3.4]], true, { fl: 1 });
  wall('x', -3, -15, -6, BRICK, [[-10.5, 3]], true, { fl: 1 });
  wall('x', -3, 6, 15, 0x9a7433, [[10.5, 3]], true, { fl: 1 });
  // the bridge looks over the atrium; the stair tops are the only gaps
  railing(api, 'x', -8, -3.4, 3.4, 1);
  for (const sx of [-1, 1]) railing(api, 'z', sx * 6, 1.3, 4.7, 1);   // window rails in the wing walls
  frontDoor(api);

  // ---- Stairs ----
  for (const st of ATRIUM_STAIRS) buildStair(api, st, 0xcfc6b2, 0xb08d4b, st.x0 < 0 ? 1 : -1);
  // the underside of the bridge deck above the hall is the slab already; bright spots for the stair landings
  pool('warm', -4.6, -9.8, 3, 3, 0, 1); pool('warm', 4.6, -9.8, 3, 3, 0, 1);

  // ---- The fountain ----
  {
    const g = at(0, 0.5);
    part(g, new THREE.CylinderGeometry(1.7, 1.8, 0.55, 10), lambert(0xcfc6b2), 0, 0.28, 0);
    part(g, new THREE.CylinderGeometry(1.5, 1.5, 0.12, 10), glow(0x5c8fb8), 0, 0.5, 0);
    part(g, new THREE.CylinderGeometry(0.28, 0.4, 1.7, 8), lambert(0xe3dccb), 0, 1.3, 0);
    part(g, new THREE.CylinderGeometry(0.75, 0.2, 0.28, 8), lambert(0xcfc6b2), 0, 2.2, 0);
    part(g, new THREE.IcosahedronGeometry(0.34, 1), lambert(0xd9c27a), 0, 2.55, 0);
    round(0, 0.5, 1.95, 0);
    pool('cold', 0, 0.5, 6, 6);
  }
  for (const [x, z] of [[-2.6, 7.6], [2.6, 7.6]]) bench(api, x, z, 0, 2.4);
  for (const [x, z] of [[-4.9, 8.2], [4.9, 8.2]]) plant(api, x, z, 0, 1.15);

  // ---- Lobby ----
  {
    const d = at(9.6, 13.3);
    bx(d, 4.2, 0.1, 1.1, 0x2d2a2e, 0, 1.05, 0); bx(d, 4.0, 1.05, 0.95, 0x4a3524, 0, 0.52, 0);
    bx(d, 0.6, 0.35, 0.05, 0x2a9d7a, -1.2, 1.3, -0.2);
    block(9.6, 13.3, 2.1, 0.6, 0);
    bx(at(-9.6, 13.4), 3.0, 1.4, 0.4, 0xcfc8b8, 0, 0.7, 0);   // a map of the building on a stand
    bx(at(-9.6, 13.4), 2.7, 1.1, 0.06, 0x2f5e5a, 0, 0.95, -0.22);
    block(-9.6, 13.4, 1.55, 0.25, 0);
  }
  plant(api, -4.8, 14.1); plant(api, 4.8, 14.1); plant(api, -13.6, 10.3); plant(api, 13.6, 10.3);
  bench(api, -4, 10.6, 0, 2.6); bench(api, 4, 10.6, 0, 2.6);
  ceilLight(api, 0, 12, 2.2, 0.5); ceilLight(api, -9, 12, 1.8, 0.5); ceilLight(api, 9, 12, 1.8, 0.5);
  pool('warm', 0, 12, 5, 4.4); pool('warm', 0, 6.5, 5, 4);

  // ---- The hall under the bridge ----
  sculpture(api, -3.2, -13.5, 0, 1, 0x7a8f9a); sculpture(api, 3.2, -13.5, 0, 2, 0xb08d4b);
  for (const x of [-4.2, 4.2]) bench(api, x, -9, PI / 2, 2.2);
  ceilLight(api, 0, -11.5, 6, 0.5); pool('warm', 0, -11.5, 8, 3.6);

  // ---- SW "Impressionists": a long room of benches and pedestals ----
  bench(api, -12.5, 3.6, 0, 2.4); sculpture(api, -9, 6.2, 0, 0, 0xa5503a);
  plant(api, -14, 7.8); plant(api, -14, -1.6);
  ceilLight(api, -10.5, 2, 2, 0.5); ceilLight(api, -10.5, 6.5, 2, 0.5);
  // ---- NW "Reds": a freestanding wall with art both sides ----
  {
    const g = at(-12.6, -9);
    bx(g, 0.4, 3.7, 5, 0x6e4a56, 0, 1.85, 0); bx(g, 0.52, 0.3, 5.12, 0x4a3524, 0, 0.15, 0); bx(g, 0.48, 0.1, 5.08, 0xcfc8b8, 0, 3.75, 0);
    block(-12.6, -9, 0.26, 2.56, 0);
  }
  bench(api, -8.2, -5.2, 0, 2.2); plant(api, -8.1, -13.9); ceilLight(api, -10.5, -9, 2, 0.5);
  // ---- SE "Greens" ----
  bench(api, 12.5, 3.6, 0, 2.4); sculpture(api, 9, 6.2, 0, 1, 0x5d7a8a);
  plant(api, 14, 7.8); plant(api, 14, -1.6);
  ceilLight(api, 10.5, 2, 2, 0.5); ceilLight(api, 10.5, 6.5, 2, 0.5);
  // ---- NE "Bronzes" ----
  {
    const g = at(12.6, -9);
    bx(g, 0.4, 3.7, 5, 0x9a7433, 0, 1.85, 0); bx(g, 0.52, 0.3, 5.12, 0x4a3524, 0, 0.15, 0); bx(g, 0.48, 0.1, 5.08, 0xcfc8b8, 0, 3.75, 0);
    block(12.6, -9, 0.26, 2.56, 0);
  }
  bench(api, 8.2, -5.2, 0, 2.2); plant(api, 8.1, -13.9); ceilLight(api, 10.5, -9, 2, 0.5);
  for (const [x, z] of [[-10.5, 1], [10.5, 1], [-10.5, 7], [10.5, 7], [-10.5, -9], [10.5, -9]]) pool('warm', x, z, 4.6, 4.2);

  // ---- Upper floor furnishing ----
  for (const sx of [-1, 1]) {
    const x = sx * 10.5;
    bench(api, x - sx * 1.2, 7, 0, 2.2, 1);                 // south room
    sculpture(api, x + sx * 2.6, 6, 1, sx < 0 ? 2 : 0, 0xc9a24a);
    plant(api, x + sx * 3.6, -1.4, 1);
    bench(api, x - sx * 2.1, -5.6, 0, 2.2, 1);              // north room
    sculpture(api, x + sx * 3, -13, 1, 1, 0x7a8f9a);
    ceilLight(api, x, 2, 2, 0.5, 1); ceilLight(api, x, 6.5, 2, 0.5, 1); ceilLight(api, x, -9, 2, 0.5, 1);
    pool('warm', x, 3, 4.6, 5, 0, 1); pool('warm', x, -9, 4.6, 5, 0, 1);
  }
  for (const x of [-4, 4]) plant(api, x, -13.8, 1, 0.9);
  bench(api, 0, -9.2, 0, 2.6, 1);
  ceilLight(api, 0, -11.5, 6, 0.5, 1);
  pool('moon', 0, -3, 5, 13); pool('moon', 0, -11.5, 8, 3);

  // ---- Paintings: ground floor ----
  onWall(api, 'x', 9, 1, -6.5, 2.4, 1.9); onWall(api, 'x', 9, 1, 6.5, 2.4, 1.9);
  onWall(api, 'x', 9, -1, -3.5, 2.0, 1.8); onWall(api, 'x', 9, -1, 3.5, 2.0, 1.8);
  onWall(api, 'x', O, -1, -12, 2.6, 2.0); onWall(api, 'x', -O, 1, -2.5, 2.8, 2.0); onWall(api, 'x', -O, 1, 2.5, 2.8, 2.0); // hall under the bridge uses the north wall
  onWall(api, 'x', -O, 1, -11, 2.2, 1.9); onWall(api, 'x', -O, 1, 11, 2.2, 1.9);
  // SW
  onWall(api, 'z', -O, 1, 5, 2.8, 2.0); onWall(api, 'z', -O, 1, -0.5, 2.0, 1.8); onWall(api, 'x', 9, -1, -13.6, 1.8, 1.7); onWall(api, 'x', -3, 1, -13.4, 1.8, 1.7);
  // NW
  onWall(api, 'z', -O, 1, -11.5, 2.6, 2.0); onWall(api, 'z', -O, 1, -6, 2.0, 1.8);
  onWall(api, 'z', -12.6, 1, -9, 3.0, 2.2); onWall(api, 'z', -12.6, -1, -9, 3.0, 2.2);
  onWall(api, 'x', -3, -1, -13.4, 1.8, 1.7);
  // SE
  onWall(api, 'z', O, -1, 5, 2.8, 2.0); onWall(api, 'z', O, -1, -0.5, 2.0, 1.8); onWall(api, 'x', 9, -1, 13.6, 1.8, 1.7); onWall(api, 'x', -3, 1, 13.4, 1.8, 1.7);
  // NE
  onWall(api, 'z', O, -1, -11.5, 2.6, 2.0); onWall(api, 'z', O, -1, -6, 2.0, 1.8);
  onWall(api, 'z', 12.6, 1, -9, 3.0, 2.2); onWall(api, 'z', 12.6, -1, -9, 3.0, 2.2);
  onWall(api, 'x', -3, -1, 13.4, 1.8, 1.7);
  // ---- Paintings: upper floor ----
  onWall(api, 'x', -O, 1, -10.5, 2.6, 2.0, 1); onWall(api, 'x', -O, 1, -1.5, 2.4, 1.9, 1); onWall(api, 'x', -O, 1, 1.5, 2.4, 1.9, 1); onWall(api, 'x', -O, 1, 10.5, 2.6, 2.0, 1);
  onWall(api, 'z', -O, 1, -11.5, 2.8, 2.0, 1); onWall(api, 'z', -O, 1, -6.5, 2.0, 1.8, 1); onWall(api, 'z', -O, 1, 1, 2.8, 2.0, 1); onWall(api, 'z', -O, 1, 6, 2.0, 1.8, 1);
  onWall(api, 'z', O, -1, -11.5, 2.8, 2.0, 1); onWall(api, 'z', O, -1, -6.5, 2.0, 1.8, 1); onWall(api, 'z', O, -1, 1, 2.8, 2.0, 1); onWall(api, 'z', O, -1, 6, 2.0, 1.8, 1);
  onWall(api, 'x', 9, -1, -12.5, 1.8, 1.7, 1); onWall(api, 'x', 9, -1, 12.5, 1.8, 1.7, 1);
  onWall(api, 'x', -3, -1, -13, 1.8, 1.7, 1); onWall(api, 'x', -3, 1, -13, 1.8, 1.7, 1); onWall(api, 'x', -3, -1, 13, 1.8, 1.7, 1); onWall(api, 'x', -3, 1, 13, 1.8, 1.7, 1);
  onWall(api, 'z', -6, -1, -3.5, 2.0, 1.8, 1); onWall(api, 'z', 6, 1, -3.5, 2.0, 1.8, 1);
  onWall(api, 'z', -6, 1, 7, 2.2, 1.9, 1); onWall(api, 'z', 6, -1, 7, 2.2, 1.9, 1);

  for (const [x, z, tx, tz, f] of [[-14.6, -14.6, -10, -9, 0], [14.6, -14.6, 10, -9, 0], [-14.6, 14.6, 0, 9, 0], [14.6, 14.6, 0, 9, 0], [-5.6, 8.5, 0, -2, 0], [5.6, 8.5, 0, -2, 0], [-14.6, -14.6, -10, -9, 1], [14.6, -14.6, 10, -9, 1]]) cornerCam(api, x, z, tx, tz, f);
  buildBooths(api, [[-13.4, 13.2, PI * 0.75], [13.4, 13.2, -PI * 0.75]]);
}


// ---------------------------------------------------------------------------
// Map: Hawthorne Manor. A grand house on two floors: foyer, hall and a central stair, library, dining room,
// kitchen and ballroom below; bedroom, gallery, study and music room above.
// ---------------------------------------------------------------------------

const MANOR_STAIRS = [{ x0: -1.3, x1: 1.3, z0: -9, z1: 3, axis: 'z', lo: 3, hi: -9 }];

const MANOR_NODES = {
  fo: [0, 12.5, 0], fd: [0, 7.6, 0], hd: [0, 4.9, 0], hw0: [-3.2, 4.4, 0], he0: [3.2, 4.4, 0],
  hw: [-3.6, 0, 0], he: [3.6, 0, 0], hwn: [-3.6, -8, 0], hen: [3.6, -8, 0], hn: [0, -12.3, 0],
  libd: [-4.4, 9, 0], libc: [-10.5, 9, 0], dind: [4.4, 9, 0], dinc: [10.5, 9, 0],
  kd: [-4.4, -6, 0], kc: [-10.5, -6, 0], bd: [4.4, -6, 0], bc: [10.5, -6, 0],
  sb: [0, 4.5, 0], st: [0, -11, 1],
  udw1: [-4.4, -9, 1], udw2: [-4.4, 4.4, 1], ude1: [4.4, -9, 1], ude2: [4.4, 4.4, 1],
  unw: [-10.5, -9, 1], usw: [-10.5, 9, 1], une: [10.5, -9, 1], use: [10.5, 9, 1],
};
const MANOR_EDGES = [
  ['fo', 'fd'], ['fd', 'hd'], ['hd', 'hw0'], ['hd', 'he0'], ['hw0', 'hw'], ['he0', 'he'], ['hw', 'hwn'], ['he', 'hen'], ['hwn', 'hn'], ['hen', 'hn'],
  ['fo', 'libd'], ['libd', 'libc'], ['fo', 'dind'], ['dind', 'dinc'], ['libc', 'kc'], ['dinc', 'bc'],
  ['hw', 'kd'], ['kd', 'kc'], ['he', 'bd'], ['bd', 'bc'], ['hd', 'sb'], ['sb', 'st'],
  ['st', 'udw1'], ['st', 'ude1'], ['udw1', 'udw2'], ['ude1', 'ude2'], ['udw1', 'unw'], ['ude1', 'une'], ['udw2', 'usw'], ['ude2', 'use'], ['unw', 'usw'], ['une', 'use'],
];
const MANOR_ZONES = [
  { x0: -2, x1: 2, z0: 9.8, z1: 13.5, w: 1 },
  { x0: -4.6, x1: -2.6, z0: -12, z1: 1.5, w: 1 }, { x0: 2.6, x1: 4.6, z0: -12, z1: 1.5, w: 1 },
  { x0: -9, x1: -7, z0: 4.5, z1: 13, w: 1 }, { x0: 7, x1: 9, z0: 4.5, z1: 13, w: 1 },
  { x0: -9, x1: -7.2, z0: -13, z1: -1, w: 1 }, { x0: 7.2, x1: 10, z0: -13, z1: -1, w: 1 },
  { x0: -4.8, x1: -2.6, z0: -12.5, z1: 2, w: 1, fl: 1 }, { x0: 2.6, x1: 4.8, z0: -12.5, z1: 2, w: 1, fl: 1 },
  { x0: -9, x1: -7.2, z0: -12, z1: 0, w: 1, fl: 1 }, { x0: 7.2, x1: 9, z0: -12, z1: 0, w: 1, fl: 1 },
  { x0: -9, x1: -7.2, z0: 5, z1: 13, w: 1, fl: 1 }, { x0: 7.2, x1: 9, z0: 5, z1: 13, w: 1, fl: 1 },
];

const bookcase = (api, x, z, len, ry, fl = 0) => {
  const { FH, at, bx, block } = api;
  const g = at(x, z, ry), y0 = fl * FH, cols = [0x7a3a40, 0x2f5e5a, 0x9a7433, 0x5d7a8a, 0x6a4f9a, 0xa5503a];
  bx(g, len, 2.9, 0.5, 0x4a3020, 0, y0 + 1.45, 0);
  for (let r = 0; r < 4; r++) for (let i = 0; i < Math.floor(len / 0.32); i++) {
    bx(g, 0.22, 0.5, 0.06, cols[(i * 3 + r * 5) % cols.length], -len / 2 + 0.2 + i * 0.32, y0 + 0.5 + r * 0.62, 0.26);
  }
  if (Math.abs(Math.sin(ry)) > 0.5) block(x, z, 0.35, len / 2, fl); else block(x, z, len / 2, 0.35, fl);
};

const table = (api, x, z, w, d, fl = 0, color = 0x6b4a2a, h = 0.85) => {
  const { FH, at, bx, block } = api;
  const g = at(x, z), y0 = fl * FH;
  bx(g, w, 0.1, d, color, 0, y0 + h, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, 0.12, h, 0.12, 0x3a2818, sx * (w / 2 - 0.15), y0 + h / 2, sz * (d / 2 - 0.15));
  block(x, z, w / 2, d / 2, fl);
};

const chairAt = (api, x, z, ry, fl = 0) => {
  const { FH, at, bx } = api;
  const g = at(x, z, ry), y0 = fl * FH;
  bx(g, 0.5, 0.08, 0.5, 0x7a3a40, 0, y0 + 0.5, 0); bx(g, 0.5, 0.6, 0.07, 0x5a2a2e, 0, y0 + 0.82, -0.23);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, 0.06, 0.5, 0.06, 0x3a2818, sx * 0.2, y0 + 0.25, sz * 0.2);
};

const sofa = (api, x, z, ry, len = 2.4, color = 0x6a3f4a, fl = 0) => {
  const { FH, at, bx, block } = api;
  const g = at(x, z, ry), y0 = fl * FH;
  bx(g, len, 0.45, 0.9, color, 0, y0 + 0.3, 0); bx(g, len, 0.6, 0.25, color, 0, y0 + 0.7, -0.33);
  bx(g, 0.25, 0.65, 0.9, color, -len / 2 + 0.1, y0 + 0.5, 0); bx(g, 0.25, 0.65, 0.9, color, len / 2 - 0.1, y0 + 0.5, 0);
  if (Math.abs(Math.sin(ry)) > 0.5) block(x, z, 0.5, len / 2, fl); else block(x, z, len / 2, 0.5, fl);
};

const chandelier = (api, x, z, y, r = 1.0) => {
  const { THREE, glow, lambert, part, at } = api;
  const g = at(x, z);
  part(g, new THREE.CylinderGeometry(0.03, 0.03, 1.4, 5), lambert(0x2a2a32), 0, y + 0.7, 0);
  const ring = part(g, new THREE.TorusGeometry(r, 0.05, 4, 10), lambert(0xb08d4b), 0, y, 0); ring.rotation.x = PI / 2;
  const ring2 = part(g, new THREE.TorusGeometry(r * 0.55, 0.04, 4, 8), lambert(0xb08d4b), 0, y - 0.25, 0); ring2.rotation.x = PI / 2;
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; part(g, new THREE.BoxGeometry(0.1, 0.2, 0.1), glow(0xffe1a6), Math.cos(a) * r, y + 0.12, Math.sin(a) * r); }
  part(g, new THREE.IcosahedronGeometry(0.2, 0), glow(0xffe1a6), 0, y - 0.35, 0);
};

const armor = (api, x, z, ry = 0) => {
  const { THREE, at, part, lambert, bx, round } = api;
  const g = at(x, z, ry);
  bx(g, 0.7, 0.2, 0.7, 0x3a3a3e, 0, 0.1, 0);
  part(g, new THREE.CylinderGeometry(0.16, 0.2, 0.9, 6), lambert(0x9aa0a8), 0, 0.65, 0);
  part(g, new THREE.CylinderGeometry(0.28, 0.2, 0.6, 6), lambert(0xaab0b8), 0, 1.4, 0);
  part(g, new THREE.IcosahedronGeometry(0.21, 0), lambert(0x9aa0a8), 0, 1.9, 0);
  bx(g, 0.05, 1.8, 0.05, 0x6b4a2a, 0.38, 1.0, 0); bx(g, 0.15, 0.3, 0.05, 0xc9c2b0, 0.38, 2.0, 0);
  round(x, z, 0.4);
};

function buildManor(api, buildBooths) {
  const { THREE, FH, WALL_H, ROOM, lambert, glow, pool, part, at, bx, block, round, wall, floorPatch, rug, ceilingAt } = api;
  const O = ROOM + 0.2, g0 = { fl: 0, h: FH };
  const PANEL = 0x5a2f3a, GREEN = 0x3a5a48, CREAM = 0xd2c3a2, WINE = 0x6e2f3a, TEAL = 0x2f5e5a, OCHRE = 0x9a7433, SLATE = 0x4a5870;

  // ---- Floors ----
  floorPatch(-6, 6, 6, 15, 'marble');
  floorPatch(-6, -15, 6, 6, 'wood', 0, parquetTex(THREE, '#7a5230', '#68431f', 3, 10.5));
  rug(0, -4, 4, 8, 0); rug(-10.5, 9, 5, 7, 0, '#2f4a52'); rug(10.5, 9, 5, 7, 0);
  floorPatch(-15, 3, -6, 15, 'wood', 0, carpetTex(THREE, '#3b5a46', '#1d3326', '#c9a24a', 2.25, 3));       // library
  floorPatch(-15, -15, -6, 3, 'wood', 0, slabTex(THREE, '#a8a090', 'rgba(60,54,46,0.7)', 4.5, 9));          // kitchen
  floorPatch(6, 3, 15, 15, 'wood', 0, carpetTex(THREE, '#6a2f3a', '#3b1820', '#d9c27a', 2.25, 3));          // dining
  floorPatch(6, -15, 15, 3, 'marble');                                                                       // ballroom
  // upper floor: the hall deck has a hole for the stair, the foyer is open
  floorPatch(-6, -15, 6, -9, 'wood', 1, parquetTex(THREE, '#7a5230', '#68431f', 3, 3));
  floorPatch(-6, -9, -1.3, 3, 'wood', 1, parquetTex(THREE, '#7a5230', '#68431f', 2.4, 6));
  floorPatch(1.3, -9, 6, 3, 'wood', 1, parquetTex(THREE, '#7a5230', '#68431f', 2.4, 6));
  floorPatch(-6, 3, 6, 6, 'wood', 1, parquetTex(THREE, '#7a5230', '#68431f', 3, 1.5));
  floorPatch(-15, -15, -6, 3, 'wood', 1, carpetTex(THREE, '#34475f', '#1b2736', '#c9b27a', 2.25, 4.5));
  floorPatch(-15, 3, -6, 15, 'wood', 1, carpetTex(THREE, '#5a3f2a', '#2e1f14', '#c9b27a', 2.25, 3));
  floorPatch(6, -15, 15, 3, 'wood', 1, carpetTex(THREE, '#4c3a52', '#271c2b', '#c9b27a', 2.25, 4.5));
  floorPatch(6, 3, 15, 15, 'wood', 1, carpetTex(THREE, '#2f4a52', '#162a30', '#c9b27a', 2.25, 3));
  ceilingAt(-6, -15, 6, 15, FH + WALL_H, 0xb9aebb);
  for (const [x, z] of [[-10.5, -6], [-10.5, 9], [10.5, -6], [10.5, 9]]) ceilingAt(x - 4.5, z - 9, x + 4.5, z + 9, FH + WALL_H, 0xb9aebb);
  skylight(api, 0, 10.5, 3, 4, FH + WALL_H, 0x4a5f93); skylight(api, 0, -3, 1.8, 8, FH + WALL_H, 0x4a5f93);

  // ---- Walls ----
  const tall = { both: true, h: FH * 2 };
  wall('x', -O, -15.6, 15.6, WINE, [], true, tall);
  wall('x', O, -15.6, -6, 0x6e8b80, [], false, tall);
  wall('x', O, -6, 6, SLATE, [[0, 2.2]], true, g0);
  wall('x', O, -6, 6, SLATE, [], true, { fl: 1 });
  wall('x', O, 6, 15.6, 0x6e8b80, [], false, tall);
  wall('z', -O, -15, 15, 0x7a3a40, [], true, tall);
  wall('z', O, -15, 15, OCHRE, [], true, tall);
  // x = +-6: kitchen and library doors on the west, ballroom and dining on the east
  wall('z', -6, -15, 15, GREEN, [[-6, 3.4], [9, 3.4]], true, g0);
  wall('z', 6, -15, 15, GREEN, [[-6, 3.4], [9, 3.4]], true, g0);
  wall('x', 3, -15, -6, WINE, [[-10.5, 3]], true, g0);
  wall('x', 3, 6, 15, TEAL, [[10.5, 3]], true, g0);
  wall('x', 6, -6, 6, CREAM, [[0, 4]], true, g0);
  // upper floor
  wall('z', -6, -15, 15, GREEN, [[-9, 3.4], [4.4, 2.8], [10.5, 3.4]], true, { fl: 1 });
  wall('z', 6, -15, 15, GREEN, [[-9, 3.4], [4.4, 2.8], [10.5, 3.4]], true, { fl: 1 });
  wall('x', 3, -15, -6, WINE, [[-10.5, 3]], true, { fl: 1 });
  wall('x', 3, 6, 15, TEAL, [[10.5, 3]], true, { fl: 1 });
  // balustrade over the foyer, and around the stair well
  railing(api, 'x', 6, -6, 6, 1);
  railing(api, 'z', -1.3, -9, 3, 1); railing(api, 'z', 1.3, -9, 3, 1); railing(api, 'x', 3, -1.3, 1.3, 1);
  for (const sx of [-1, 1]) railing(api, 'z', sx * 6, 9, 12, 1);   // the foyer-side windows of the south rooms
  frontDoor(api);
  buildStair(api, MANOR_STAIRS[0], 0xb59a6a, 0x4a3020, 0);
  pool('warm', 0, -10.5, 4, 3.4, 0, 1);

  // ---- Foyer ----
  chandelier(api, 0, 10.5, FH * 2 - 3.4, 1.5);
  plant(api, -4.8, 14.2, 0, 1.2); plant(api, 4.8, 14.2, 0, 1.2);
  table(api, -3, 14.4, 1.8, 0.7); table(api, 3, 14.4, 1.8, 0.7);
  bx(at(0, 11), 2.0, 0.02, 6.5, 0x7a1f26, 0, 0.02, 0);   // a long red runner
  pool('warm', 0, 11, 6, 6); pool('warm', 0, 11, 5, 5, 0, 1);
  // ---- Hall ----
  armor(api, -4.8, -13.6); armor(api, 4.8, -13.6);
  bx(at(0, -13.9), 0.9, 2.6, 0.5, 0x4a3020, 0, 1.3, 0); block(0, -13.9, 0.5, 0.3, 0);   // grandfather clock
  bx(at(0, -13.9), 0.55, 0.55, 0.06, 0xe8dcc0, 0, 2.0, 0.28);
  bx(at(0, -1.5), 0.01, 0.01, 0.01, 0x000000, 0, 0, 0);
  bench(api, -4.9, -4, PI / 2, 2.2); bench(api, 4.9, -4, PI / 2, 2.2);
  ceilLight(api, -3.6, -5, 0.5, 2.2); ceilLight(api, 3.6, -5, 0.5, 2.2); pool('warm', -3.6, -5, 3, 4); pool('warm', 3.6, -5, 3, 4);
  // ---- Library ----
  bookcase(api, -14.55, 6, 5.6, F2); bookcase(api, -14.55, 12, 5.6, F2);
  bookcase(api, -8.4, 14.55, 4.4, 0);
  table(api, -10.5, 12.6, 3.0, 1.2, 0, 0x5a3a20); for (const x of [-11.5, -9.5]) { chairAt(api, x, 11.6, 0); chairAt(api, x, 13.6, PI); }
  sofa(api, -8.0, 5.4, 0, 2.0, 0x2f5e5a); lampPost(api, -6.9, 4.0); plant(api, -14, 3.9);
  pool('warm', -10.5, 9, 5, 5);
  // ---- Dining room ----
  table(api, 11, 12.4, 5.2, 1.4, 0, 0x4a2a18);
  for (const x of [8.8, 10, 11.2, 12.4, 13.4]) { chairAt(api, x, 11.2, 0); chairAt(api, x, 13.6, PI); }
  bx(at(14.6, 7), 0.7, 0.95, 4.6, 0x4a3020, 0, 0.48, 0); block(14.6, 7, 0.45, 2.3, 0);   // sideboard
  chandelier(api, 11, 12.4, FH - 1.9, 1.2); plant(api, 7.2, 14.2); pool('warm', 11, 12.4, 6, 4);
  // ---- Kitchen ----
  bx(at(-14.5, -6), 1.2, 0.95, 8, 0x8a8a86, 0, 0.48, 0); block(-14.5, -6, 0.65, 4, 0);
  bx(at(-14.5, -6), 0.9, 0.12, 8, 0x4a4a48, 0, 0.98, 0);
  bx(at(-14.5, -11), 1.0, 2.2, 1.4, 0x2d2d30, 0, 1.1, 0); block(-14.5, -11, 0.55, 0.75, 0);   // stove
  table(api, -11.2, -12.4, 3.4, 1.4, 0, 0x9a9a96, 0.95);
  for (const [x, z] of [[-8.4, -13.8], [-14.3, -13.9]]) { const g = at(x, z); part(g, new THREE.CylinderGeometry(0.4, 0.4, 0.9, 8), lambert(0x6b6f6a), 0, 0.45, 0); round(x, z, 0.45, 0); }
  for (let i = 0; i < 5; i++) { const g = at(-11.2 + (i - 2) * 0.55, -12.4); bx(g, 0.04, 1.0, 0.04, 0x2a2a32, 0, FH - 1.7, 0); part(g, new THREE.CylinderGeometry(0.17, 0.12, 0.2, 6), lambert(0x9a6b3a), 0, FH - 2.2, 0); }
  ceilLight(api, -10.5, -4, 2, 0.5); ceilLight(api, -10.5, -11, 2, 0.5); pool('cold', -10.5, -6, 5, 6);
  // ---- Ballroom ----
  {
    const g = at(12.6, -10);
    bx(g, 2.2, 0.9, 1.8, 0x15161b, 0, 0.9, 0); bx(g, 2.0, 0.08, 1.6, 0x15161b, 0, 1.4, 0);
    for (const [lx, lz] of [[-0.9, -0.7], [0.9, -0.7], [0.9, 0.7]]) bx(g, 0.1, 0.9, 0.1, 0x15161b, lx, 0.45, lz);
    bx(g, 2.0, 0.6, 0.06, 0x15161b, 0, 1.8, -0.8);
    block(12.6, -10, 1.15, 0.95, 0);
  }
  chandelier(api, 10.5, -6, FH - 1.9, 1.5); chandelier(api, 10.5, -11.5, FH - 1.9, 1.0);
  bench(api, 8.6, -14.3, 0, 2.6); bench(api, 12.4, -14.3, 0, 2.6); plant(api, 14, 1.6); plant(api, 7.2, 1.6);
  pool('warm', 10.5, -6, 6, 6); pool('warm', 10.5, -12, 5, 4);

  // ---- Upper rooms ----
  // NW bedroom
  { const g = at(-13.2, -9); bx(g, 2.2, 0.5, 2.6, 0x5a3f2a, 0, FH + 0.4, 0); bx(g, 2.0, 0.3, 2.4, 0xcfc8b8, 0, FH + 0.75, 0.05); bx(g, 2.2, 1.6, 0.15, 0x5a3f2a, 0, FH + 1.2, -1.3);
    for (const [px, pz] of [[-1.05, 1.2], [1.05, 1.2]]) bx(g, 0.12, 2.2, 0.12, 0x5a3f2a, px, FH + 1.1, pz); block(-13.2, -9, 1.2, 1.4, 1); }
  bx(at(-14.4, -3.8), 1.0, 2.2, 1.6, 0x4a3020, 0, FH + 1.1, 0); block(-14.4, -3.8, 0.55, 0.85, 1);   // wardrobe
  table(api, -13.5, -13.6, 2.0, 0.8, 1, 0x5a3a20); plant(api, -7.2, -14, 1);
  // NE gallery
  sculpture(api, 12.6, -11, 1, 1, 0xc9a24a); sculpture(api, 12.6, -5, 1, 2, 0x7a8f9a); bench(api, 8.4, -2.2, 0, 2.2, 1); plant(api, 7.2, -14, 1);
  // SW study
  table(api, -12.6, 12.6, 2.8, 1.2, 1, 0x4a2a18); chairAt(api, -12.6, 11.3, 0, 1); bookcase(api, -14.55, 7, 3.4, F2, 1); bookcase(api, -8.4, 14.55, 3.4, 0, 1);
  { const g = at(-8.2, 4.3); part(g, new THREE.SphereGeometry(0.4, 8, 6), lambert(0x3f6b9a), 0, FH + 1.2, 0); bx(g, 0.1, 0.9, 0.1, 0x4a3020, 0, FH + 0.45, 0); round(-8.2, 4.3, 0.45, 1); }
  // SE music room
  sofa(api, 12.8, 6, -PI / 2, 2.4, 0x2f4a52, 1); sculpture(api, 9, 12.5, 1, 0, 0xa5503a); plant(api, 14, 13.9, 1); plant(api, 7.2, 4, 1);
  for (const [x, z] of [[-10.5, -8], [-10.5, 9], [10.5, -8], [10.5, 9]]) { ceilLight(api, x, z, 2, 0.5, 1); pool('warm', x, z, 5, 5, 0, 1); }
  ceilLight(api, 0, -12, 3, 0.5, 1);

  // ---- Paintings (portraits, landscapes) ----
  const row = (axis, w, side, list, fl = 0, pw = 2.0, ph = 1.8) => { for (const a of list) onWall(api, axis, w, side, a, pw, ph, fl); };
  // foyer + hall
  row('x', -O, 1, [-3, 3], 0, 2.2, 1.9); row('z', -6, 1, [10, 12.8], 0, 1.6, 1.8); row('z', 6, -1, [10, 12.8], 0, 1.6, 1.8);
  row('z', -6, 1, [-12.5, -2, 1.5], 0, 1.8, 1.8); row('z', 6, -1, [-12.5, -2, 1.5], 0, 1.8, 1.8);
  onWall(api, 'x', 6, -1, -3.2, 2.2, 1.9); onWall(api, 'x', 6, -1, 3.2, 2.2, 1.9);
  // library, dining, kitchen, ballroom
  row('z', -O, 1, [9.5], 0, 2.4, 1.9); row('x', 3, 1, [-13.3, -7.8], 0, 1.8, 1.7); row('x', 15.2, -1, [-13, -8], 0, 1.8, 1.7);
  row('z', O, -1, [12, 7, 3.5], 0, 2.2, 1.9); row('x', 3, 1, [13.2, 7.8], 0, 1.8, 1.7); row('x', 15.2, -1, [13, 8.5], 0, 1.8, 1.7);
  row('z', -O, 1, [-12.5, -9, -1.5], 0, 2.0, 1.8); row('x', -O, 1, [-13, -8], 0, 1.8, 1.7);
  row('z', O, -1, [-12.5, -9.5, -2], 0, 2.4, 2.0); row('x', -O, 1, [13, 8.6], 0, 1.8, 1.7);
  // upper floor
  row('x', -O, 1, [-13, -9, -3, 3, 8.6, 13], 1, 1.8, 1.7);
  row('z', -O, 1, [-12, -6.5, -1.5, 5, 11], 1, 2.2, 1.9); row('z', O, -1, [-12, -6.5, -1.5, 5, 11], 1, 2.2, 1.9);
  row('x', 3, -1, [-13.4, -7.8, 7.8, 13.4], 1, 1.8, 1.7); row('x', 3, 1, [7.8, 13.4], 1, 1.8, 1.7);
  row('x', 15.2, -1, [-13, -8, 8, 13], 1, 1.8, 1.7);
  row('z', -6, -1, [-13, -4], 1, 1.8, 1.7); row('z', 6, 1, [-13, -4], 1, 1.8, 1.7);
  row('z', -6, 1, [-12, -2], 1, 1.8, 1.7); row('z', 6, -1, [-12, -2], 1, 1.8, 1.7);

  for (const [x, z, tx, tz, f] of [[-14.6, -14.6, -10, -9, 0], [14.6, -14.6, 10, -6, 0], [-14.6, 14.6, -10, 9, 0], [14.6, 14.6, 10, 9, 0], [-5.4, 14.6, 0, 8, 0], [5.4, 14.6, 0, 8, 0], [-14.6, -14.6, -10, -9, 1], [14.6, 14.6, 10, 9, 1]]) cornerCam(api, x, z, tx, tz, f);
  buildBooths(api, [[-4.7, 12.6, PI * 0.75], [4.7, 12.6, -PI * 0.75]]);
}
const F2 = PI / 2;

export const MAPS = {
  museum: {
    id: 'museum', name: 'The Old Museum', blurb: 'One long floor: three galleries, a hall and the back rooms.', floors: 1,
    lights: [[-10, 3.5, -9, 0xffae78, 34], [0, 3.5, -9, 0xffd08e, 38], [10, 3.5, -9, 0xffb97a, 34], [0, 3.5, 5, 0xffd09a, 30]],
    guardSpawn: guardSpawnDefault, forgerSpawn: forgerSpawnDefault,
    zones: MUSEUM_ZONES, nodes: MUSEUM_NODES, edges: MUSEUM_EDGES, stairs: [],
  },
  atrium: {
    id: 'atrium', name: 'Meridian Atrium', blurb: 'Two floors around a marble atrium. Twin stairs, a bridge, a fountain.', floors: 2,
    night: 0x121523, fog: 52, hemi: 1.0,
    lights: [[0, 3.6, 8, 0xffd2a0, 34], [0, 7.6, -2, 0xc9d6ff, 46], [-10.5, 3.6, 2, 0xffb97a, 32], [10.5, 3.6, 2, 0xffc08a, 32]],
    guardSpawn: (i) => [9 + i * 1.2, 12.5, PI / 2], forgerSpawn: (i, n) => [(i - (n - 1) / 2) * 1.0, 13, 0],
    zones: ATRIUM_ZONES, nodes: ATRIUM_NODES, edges: ATRIUM_EDGES, stairs: ATRIUM_STAIRS, build: buildAtrium,
  },
  manor: {
    id: 'manor', name: 'Hawthorne Manor', blurb: 'A grand house on two floors: a central staircase, a library, a ballroom and a quiet upstairs.', floors: 2,
    night: 0x161018, fog: 48, hemi: 1.0,
    lights: [[0, 3.6, 11, 0xffd2a0, 36], [0, 7.4, -3, 0xffcf98, 40], [-10.5, 3.6, 8, 0xffb97a, 32], [10.5, 3.6, -6, 0xffc08a, 34]],
    guardSpawn: (i) => [8.6 + i * 1.2, 12.5, PI / 2], forgerSpawn: (i, n) => [(i - (n - 1) / 2) * 1.0, 13, 0],
    zones: MANOR_ZONES, nodes: MANOR_NODES, edges: MANOR_EDGES, stairs: MANOR_STAIRS, build: buildManor,
  },
};

export const MAP_LIST = Object.values(MAPS);
