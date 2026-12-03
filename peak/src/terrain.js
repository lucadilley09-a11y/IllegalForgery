// The mountain: one height grid that is the mesh, the collision and the thing you climb.
// Cliffs are built as terraces (a wall, a ledge to rest on, another wall) so every climb has places to stop.
import * as THREE from 'three';
import { CFG } from './config.js';
import { BIOMES, biomeIndex, applyDay } from './biomes.js';
import { makeNoise, mulberry32, smoothstep, lerp, clamp } from './rng.js';
import { SC, LEN_U, tOfZ, zOfT, suOfZ, zOfSu, profile, slope, halfWidth, VOLC, volcanoHeight, CAMP_SU, varyLayout } from './layout.js';

const { X0, NX, Z0, NZ, CELL } = CFG.grid;
const W1 = NX + 1;
export const CHUNK = 40;                       // cells per chunk side
export const CHUNK_M = CHUNK * CELL;           // metres per chunk side
export { tOfZ, zOfT };

// Closest point on a triangle (Ericson). Result goes to module scratch so the hot path allocates nothing.
let qx = 0, qy = 0, qz = 0;
function cpt(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) { qx = ax; qy = ay; qz = az; return; }
  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) { qx = bx; qy = by; qz = bz; return; }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); qx = ax + abx * v; qy = ay + aby * v; qz = az + abz * v; return; }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) { qx = cx; qy = cy; qz = cz; return; }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); qx = ax + acx * w; qy = ay + acy * w; qz = az + acz * w; return; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); qx = bx + (cx - bx) * w; qy = by + (cy - by) * w; qz = bz + (cz - bz) * w; return; }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  qx = ax + abx * v + acx * w; qy = ay + aby * v + acy * w; qz = az + abz * v + acz * w;
}

export class Terrain {
  constructor(seed) {
    this.seed = seed; this.day = applyDay(seed);       // today's pick of biomes for the stages that have more than one
    this.noise = makeNoise(seed);
    this.H = new Float32Array(W1 * (NZ + 1));
    this.camps = []; // { id, x, z, y, t, wallZ }
    this.pools = []; this.towers = [];
    this.citadel = BIOMES[4].id === 'citadel';
    this.chunks = new Map(); this.shape = 'open'; this.rise = 1;
    varyLayout(/[?&]classic=1/.test(typeof location !== 'undefined' ? location.search : '') ? () => 0.5 : mulberry32(seed ^ 0x7a11));       // today's macro shape (plateau heights, island width)
    this._plan();
  }

  // Decide where camps, fog walls, lava lakes and rock towers go, before any height is computed.
  _plan() {
    const rnd = mulberry32(this.seed ^ 0x5eed), sr = mulberry32(this.seed ^ 0x5ba9e), n = this.noise;
    const ph1 = sr() * 100, ph2 = sr() * 100;
    // the way up wanders from side to side along the route (more on the long plateaus, none at the volcano gate)
    this.spine = (z) => { const su = suOfZ(z); return 70 * (0.65 * Math.sin(z / 420 + ph1) + 0.35 * Math.sin(z / 170 + ph2)) * (1 - smoothstep(VOLC.entry - 320, VOLC.entry, su)) * smoothstep(40, 300, su); };
    this.lane = (z) => this.spine(z);
    const ids = ['base', 'shore', 'canopy', 'frost', BIOMES[3].id, 'summit'];
    CAMP_SU.forEach((su, k) => {
      const z = Math.round(zOfSu(su)), x = k === 0 ? 0 : k === 5 ? 0 : Math.round(this.spine(z) + (rnd() - 0.5) * 24);
      this.camps.push({ id: ids[k], x, z, t: tOfZ(z), wallZ: k > 0 && k < 5 ? Math.round(zOfSu(su + 16)) : null, lit: k === 0 });
    });
    // the temple at the far end of the Caldera plateau (from the data pack): a stepped stone mountain on the way to the tunnel, built later by caldera.js
    { const zT = Math.round(zOfSu(2258)); this.temple = { x: Math.round(this.lane(zT)), z: zT, r: 26 }; }
    // the Mesa's oasis: a level hollow beside the route on the first plateau (only when the Mesa is today's third stage)
    if (BIOMES[2].id === 'mesa') { const zO = Math.round(zOfSu(1120 + rnd() * 120)), sd = rnd() < 0.5 ? -1 : 1; this.oasis = { x: Math.round(this.lane(zO) + sd * (40 + rnd() * 25)), z: zO, r: 13 }; }
    // lava lakes on the Caldera plateau, and the lake at the bottom of the Kiln; the route runs on the "causeway" (the lane) between them
    // The Citadel's ramps: floor k has ONE long ramp up to floor k+1. They zigzag like the switchbacks of a stair: even floors rise to the right, odd floors to the left, and each ramp starts just beside where the one below it ends, so you can always walk from one to the next (and never over the gorge that cuts every ring open at the back).
    const cs = this.citS = []; { const cr = mulberry32(this.seed ^ 0xc17a); cs[0] = -1.4 + cr() * 0.4; for (let k = 1; k < 16; k++) { cs[k] = k % 2 ? cs[k - 1] + 1.3 - 1.36 - 0.25 - cr() * 0.12 - 0.06 : cs[k - 1] + 0.31 + cr() * 0.3; } }
    const pr = mulberry32(this.seed ^ 0x1a7a); let tries = 0;
    const swamp = BIOMES[3].id === 'gloom', want = swamp ? 46 : 26;       // the Gloom floods the plateau: more and wider pools, and the way through wades across them
    while (this.pools.length < want && tries++ < 1800) {
      const su = 2030 + pr() * 360, z = zOfSu(su), r = swamp ? 16 + pr() * 34 : 14 + pr() * pr() * 38, W = halfWidth(su) * SC - r - 24, x = (pr() * 2 - 1) * W;
      if ((!swamp && Math.abs(x - this.lane(z)) < r + 16) || Math.hypot(this.temple.x - x, this.temple.z - z) < r + 46 || this.camps.some((c) => Math.hypot(c.x - x, c.z - z) < r + 30) || this.pools.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + r + 10)) continue;
      this.pools.push(swamp ? { x, z, r, water: true } : { x, z, r });
    }
    if (BIOMES[4].id === 'kiln') this.pools.push({ x: 0, z: zOfSu(VOLC.s), r: 46, kiln: true });       // (the Citadel has a stone floor instead of a lava lake)
    // competing peaks: big rock masses along the edges of the plateaus, so the skyline is never a smooth cone (like the real island's shoulders and buttresses)
    for (let i = 0, pk = mulberry32(this.seed ^ 0x9ea5); i < 600 && this.towers.length < 60; i++) {
      const su = 700 + pk() * 1560, z = zOfSu(su), W = halfWidth(su) * SC, side = pk() < 0.5 ? -1 : 1, x = side * (W - 70 - pk() * 70), r = 18 + pk() * 28;
      if (this.towers.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + r + 6) || Math.hypot(this.temple.x - x, this.temple.z - z) < r + 46 || this.camps.some((c) => Math.hypot(c.x - x, c.z - z) < r + 40)) continue;
      this.towers.push({ x, z, r, h: 45 + pk() * 85, peak: true });
    }
    // the tall rock towers of the Caldera (and a few on the other plateaus): columns that the terracing turns into stacked ledges
    for (let i = 0, k = 0; i < 400 && this.towers.length < 150; i++) {
      const su = 2040 + pr() * 360, z = zOfSu(su), W = halfWidth(su) * SC - 20, x = (pr() * 2 - 1) * W, r = 7 + pr() * 9;
      if (this.pools.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + r + 3) || Math.hypot(this.temple.x - x, this.temple.z - z) < r + 36 || this.camps.some((c) => Math.hypot(c.x - x, c.z - z) < r + 26)) continue;
      this.towers.push({ x, z, r, h: 16 + pr() * 34 });
    }
  }

  async generate(onProgress) {
    const n = this.noise, H = this.H, ph = (this.seed % 997) * 0.137;
    const lanes = new Float32Array(NZ + 1); for (let j = 0; j <= NZ; j++) lanes[j] = this.lane(Z0 + j * CELL);
    for (let j = 0; j <= NZ; j++) {
      const z = Z0 + j * CELL, su = suOfZ(z), t = tOfZ(z), bi = biomeIndex(clamp(t, 0, 0.999)), b = BIOMES[bi];
      const nb = BIOMES[Math.min(bi + 1, BIOMES.length - 1)], kb = bi < BIOMES.length - 1 ? smoothstep(b.t1 - 0.012, b.t1, t) : 0;
      const amp = lerp(b.amp, nb.amp, kb), ramp = lerp(b.rockAmp, nb.rockAmp, kb), fade = smoothstep(0.0, 0.03, t);
      const pu = profile(su), P = pu * SC, tfRow = smoothstep(0.1, 0.4, slope(su)), W = halfWidth(su) * SC, lane = lanes[j];
      const towers = this.towers.filter((q) => Math.abs(q.z - z) < q.r * 1.9 + 6);
      const vcs = suOfZ(z) - VOLC.s, inVol = Math.abs(vcs) < VOLC.rOut + 12;
      for (let i = 0; i <= NX; i++) {
        const x = X0 + i * CELL, ax = Math.abs(x);
        let h = P; const flat = 1 - tfRow;
        // the hills on top of the plateaus, and the grain of the ground
        // gentle rolling ground (the real island's base is smooth: hills of 10 to 25 degrees), with rocks added on top by props.js
        h += fade * ((n.fbm(x / 70, z / 70, 4) - 0.5) * 2 * amp * 0.7 + (n.fbm(x / 24, z / 24, 3) - 0.5) * 2 * 1.8 + (n.fbm(x / 170 + ph, z / 170, 3) - 0.5) * 2 * 15 * flat + (n.fbm(x / 90 + ph, z / 90 + 9, 3) - 0.5) * 2 * 7 * flat);
        const rk = smoothstep(0.58, 0.78, n.fbm(x / 26 + 40, z / 26 - 12, 3));
        h += fade * rk * ramp * 0.4 * (0.35 + n.ridged(x / 20, z / 20, 3));
        let lava = false;
        if (inVol) {      // the volcano: the outer slope, the crater wall inside, the floor, and a gorge cut through the rim for the way in
          const dx = x / SC, r = Math.hypot(dx, vcs);
          if (r < VOLC.rOut) {
            const base = pu, hv = volcanoHeight(r, base) * SC; h = hv + (h - P) * 0.5;
            if (this.citadel && r > VOLC.rIn + 1 && r < VOLC.rRim - 2) {      // the Citadel: the crater wall is cut into 14 floors, flat rings with a steep wall between them; each floor has one long ramp up to the next
              const u = clamp((volcanoHeight(r, base) - VOLC.floor) / (VOLC.rim - VOLC.floor), 0, 0.9999) * 14, k = Math.floor(u), fr = u - k, ang = Math.atan2(dx, vcs);
              const stepM = (VOLC.rim - VOLC.floor) / 14 * SC, sf = smoothstep(0.64, 0.98, fr), rampAt = (kk) => { const dir = kk % 2 ? -1 : 1, s0 = this.citS[Math.min(kk, 14)], u = dir > 0 ? ang - s0 : s0 + 1.36 - ang; return u > 0 && u < 1.3 ? stepM * u / 1.3 : u >= 1.3 && u < 1.36 ? stepM * (1 - (u - 1.3) / 0.06) : 0; };
              const hl = VOLC.floor * SC + (k + sf) * stepM + (1 - sf) * rampAt(k) + sf * rampAt(k + 1);
              h = hl + (h - hv) * 0.3 * 0.15;       // every floor is a complete flat ring; ONE sloped stretch per floor (a long walkable ramp along the wall) leads up to the next one
            }
            if (vcs < 0 && r > VOLC.rIn - 4) {        // the gorge through the outer wall: a floor that runs down to the crater, with the wall left standing on either side
              const ramp2 = lerp(base, VOLC.floor, smoothstep(VOLC.rOut, VOLC.rIn + 2, r)) * SC, ch = 1 - smoothstep(7, 16, ax);
              h = lerp(h, ramp2, ch);
            }
          }
        }
        // Steep faces get broken up like the real ones: buttresses and gullies running up the face, and ledges that appear and vanish (not a staircase): a shelf chain here, a smooth ramp there
        if (tfRow > 0.02) {
          h += tfRow * (n.ridged(x / 34 + ph, z / 70, 2) - 0.45) * 9;
          const mask = smoothstep(0.42, 0.62, n.fbm(x / 46 + ph, z / 52 + 17, 3)), warp = (n.fbm(x / 60 + ph, z / 60 + 31, 2) - 0.5) * 30, v = (h + warp) / 16, f = Math.floor(v), fr = v - f;
          h = lerp(h, (f + smoothstep(0.58, 1.0, fr)) * 16, mask * tfRow * 0.85);
        }
        for (let k = 0; k < towers.length; k++) { const q = towers[k], d = Math.hypot(x - q.x, z - q.z); if (d < q.r * 1.9) h += q.h * (1 - smoothstep(q.r * 0.7, q.r * 1.9, d)); }
        h -= 260 * smoothstep(W - 36, W + 30, ax);             // beyond the edge of the plateau the ground falls away (and at the Shore, into the sea)
        H[j * W1 + i] = h;
      }
      if (j % 60 === 0) { onProgress?.(j / NZ * 0.6); await new Promise((r) => setTimeout(r, 0)); }
    }
    // The lava lakes: level the ground under each (the slope above is cut back into a wall, the slope below is built up into a lip)
    for (const q of this.pools) {
      const ci = Math.round((q.x - X0) / CELL), cj = Math.round((q.z - Z0) / CELL), rc = q.r / CELL; let sum = 0, cnt = 0;
      for (let a = 0; a < 16; a++) { const i = Math.round(ci + Math.cos(a * 0.3927) * (rc + 1)), j = Math.round(cj + Math.sin(a * 0.3927) * (rc + 1)); if (i >= 0 && i <= NX && j >= 0 && j <= NZ) { sum += H[j * W1 + i]; cnt++; } }
      q.y = q.kiln ? VOLC.floor * SC - 1.5 : sum / Math.max(1, cnt) - 0.8; const R1 = rc + 6;
      for (let j = Math.max(0, cj - Math.ceil(R1)); j <= Math.min(NZ, cj + Math.ceil(R1)); j++) for (let i = Math.max(0, ci - Math.ceil(R1)); i <= Math.min(NX, ci + Math.ceil(R1)); i++) {
        const d = Math.hypot(i - ci, j - cj); if (d >= R1) continue; const w = 1 - smoothstep(rc + 0.6, R1, d); H[j * W1 + i] = lerp(H[j * W1 + i], d < rc + 0.6 ? q.y - 0.4 * (1 - d / (rc + 0.6)) : q.y, w);
      }
    }
    // a level footing for the temple (and the oasis)
    for (const q of [this.temple, this.oasis]) if (q) { const ci = Math.round((q.x - X0) / CELL), cj = Math.round((q.z - Z0) / CELL), R0 = q.r / CELL, R1 = (q.r + 16) / CELL, hc = H[cj * W1 + ci];
      for (let j = Math.max(0, Math.floor(cj - R1)); j <= Math.min(NZ, Math.ceil(cj + R1)); j++) for (let i = Math.max(0, Math.floor(ci - R1)); i <= Math.min(NX, Math.ceil(ci + R1)); i++) { const d = Math.hypot(i - ci, j - cj); if (d >= R1) continue; H[j * W1 + i] = lerp(H[j * W1 + i], hc, 1 - smoothstep(R0, R1, d)); } q.y = hc; }
    // Flatten a clearing for every camp so there is room to rest, cook and set up.
    for (const c of this.camps) {
      const ci = Math.round((c.x - X0) / CELL), cj = Math.round((c.z - Z0) / CELL), R0 = 8 / CELL, R1 = 17 / CELL;
      const hc = H[cj * W1 + ci]; c.y = hc;
      for (let j = Math.max(0, Math.floor(cj - R1)); j <= Math.min(NZ, Math.ceil(cj + R1)); j++) for (let i = Math.max(0, Math.floor(ci - R1)); i <= Math.min(NX, Math.ceil(ci + R1)); i++) {
        const d = Math.hypot(i - ci, j - cj); if (d >= R1) continue;
        const w = 1 - smoothstep(R0, R1, d); H[j * W1 + i] = lerp(H[j * W1 + i], hc, w);
      }
    }
    onProgress?.(0.65);
  }

  // Checks that today's mountain can be climbed from the crash site to the summit (the real game does not check; we do). Walks a 4 m grid, letting a step of at most 20 m per 4 m (a climbable face, up to about 78 degrees) and never entering lava.
  // Beyond the one-way check it also reports, for every stage: whether the leg between its two camps is connected, whether it still is with the main line (the lane) shut off (an alternate route),
  // how many 40 m bands of the leg hold a flat shelf a group could rest on, and the narrowest walkable width across the lane (for a group of four).
  validate() {
    const G = 4, x0 = -300, x1 = 300, nx = (x1 - x0) / G + 1, z0 = this.camps[5].z - 20, z1 = this.camps[0].z + 20, nz = Math.ceil((z1 - z0) / G) + 1, h = new Float32Array(nx * nz), lava = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * G, z = z0 + j * G; h[j * nx + i] = this.heightAt(x, z); if (Math.abs(x) > this.limitX(z) - 8) lava[j * nx + i] = 1; else for (const q of this.pools) if (Math.hypot(q.x - x, q.z - z) < q.r + 1.5) { lava[j * nx + i] = 1; break; } }
    const cell = (c) => [Math.round((c.x - x0) / G), Math.round((c.z - z0) / G)];
    const walk = (ca, cb, shut) => {
      const [sI, sJ] = cell(ca), [eI, eJ] = cell(cb), seen = new Uint8Array(nx * nz), stack = [sJ * nx + sI]; seen[stack[0]] = 1; let count = 0;
      while (stack.length) { const c = stack.pop(); count++; const ci = c % nx, cj = (c / nx) | 0; if (Math.abs(ci - eI) < 4 && Math.abs(cj - eJ) < 4) return { ok: true, count };
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = ci + di, nj = cj + dj; if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue; const n = nj * nx + ni; if (seen[n] || lava[n] || Math.abs(h[n] - h[c]) > 20 || (shut && shut(x0 + ni * G, z0 + nj * G))) continue; seen[n] = 1; stack.push(n); } }
      return { ok: false, count };
    };
    const main = walk(this.camps[0], this.camps[5]), legs = [];
    const names = ['Shore', 'Jungle stage', 'Cold stage', 'Caldera', 'Kiln and Peak'];
    for (let k = 0; k < 5; k++) {
      const ca = this.camps[k], cb = this.camps[k + 1], za = Math.min(ca.z, cb.z), zb = Math.max(ca.z, cb.z);
      const leg = walk(ca, cb);
      // an alternate route: the same leg with a 30 m wide strip around the lane shut off (except right at the camps)
      const alt = walk(ca, cb, (x, z) => z > za + 40 && z < zb - 40 && Math.abs(x - this.lane(z)) < 15);
      // rest shelves: 40 m bands of the leg that hold a patch of flat, walkable ground (a 3 x 3 block of 4 m cells with less than 2.2 m of rise between neighbours)
      const bands = new Set(); let minW = 1e9;
      for (let j = 1; j < nz - 1; j++) { const z = z0 + j * G; if (z < za || z > zb) continue;
        for (let i = 1; i < nx - 1; i++) { if (lava[j * nx + i]) continue; let flat = true; for (let dj = -1; dj <= 1 && flat; dj++) for (let di = -1; di <= 1; di++) { const o = (j + dj) * nx + i + di; if (lava[o] || Math.abs(h[o] - h[j * nx + i]) > 2.2) { flat = false; break; } } if (flat) bands.add(Math.floor(z / 40)); }
        if (j % 5 === 0) { const li = Math.round((this.lane(z) - x0) / G); let w = 1; for (const dir of [-1, 1]) for (let i = li + dir; i >= 0 && i < nx && !lava[j * nx + i] && Math.abs(h[j * nx + i] - h[j * nx + i - dir]) <= 7; i += dir) w++; minW = Math.min(minW, w * G); } }
      legs.push({ stage: names[k], connected: leg.ok, alternate_route: alt.ok, rest_bands: bands.size, rest_ok: bands.size > 0, min_lane_width_m: minW === 1e9 ? 0 : minW });
    }
    return { route_connected: main.ok, cells_reached: main.count, legs, all_legs_connected: legs.every((l) => l.connected), all_have_rest: legs.every((l) => l.rest_ok), alternates: legs.filter((l) => l.alternate_route).length };
  }
  // The map as data (like the field guide's schema): the seed, the stage order and today's variants, and the result of the route check.
  manifest(extra = {}) {
    const val = this.validate(), vn = this.day.variantNames || [];
    const VOL = { shore: ['open_exposed'], canopy: ['forest_canopy'], roots: ['forest_canopy', 'cave_enclosed'], frost: ['open_exposed', 'cave_enclosed'], mesa: ['open_exposed', 'overhang'], ember: ['lava_basin'], kiln: ['lava_basin', 'cave_enclosed'], crown: ['open_exposed'] };
    const ROLE = ['teach basic climbing and orientation', 'organic vertical network', 'weather or sun, canyon and cave challenge', 'separated towers across lava', 'committed vertical finale', 'quiet visual resolution'];
    const GRAPH = [{ start: 'wreck_backshore', main: ['low_spires', 'shore_cliff', 'upper_shelf'], exit: 'shore_campfire' }, { main: ['lower_base', 'mid_network', 'upper_platforms'], exit: 'biome_campfire' }, { main: ['entry_slope', 'cave_or_canyon_decision', 'upper_cliff'], exit: 'biome_campfire' }, { main: ['entry_landmark', 'tower_crossings', 'terminal_temple'], exit: 'transition_campfire' }, { main: ['entry_platform', 'central_vertical_route', 'upper_exit'], exit: 'peak_transition' }, { main: ['summit_slope', 'flag'], exit: 'rescue_end' }];
    const segments = BIOMES.map((b, i) => { const v = vn.find((x) => x.slot === i + 1); const leg = val.legs[Math.min(i, 4)];
      return { slot: i + 1, biome: b.name, id: b.id, variant: v ? v.variant : 'fixed', variant_weight: v ? v.weight : null, variant_fully_built: v ? v.implemented : true, variant_missing: v ? v.missing : null, route_role: ROLE[i],
        route_graph: { ...GRAPH[i], alternate_found: i < 5 ? leg.alternate_route : null, rest_bands: i < 5 ? leg.rest_bands : null, min_lane_width_m: i < 5 ? leg.min_lane_width_m : null }, environment_volumes: VOL[b.id] || [], environment_volume_status: 'proposed label, approximated from the stage (not baked from geometry)' }; });
    return { generator_version: '3.0.0', world_seed: this.seed, units: { u_in_game_metres: SC }, world_bounds: { length_game_m: Math.round(LEN_U * SC), height_game_m: Math.round(this.camps[5].y - this.camps[0].y) },
      route: BIOMES.map((b, i) => ({ slot: i, biome: b.name, id: b.id })), segments, camps: this.camps.map((c) => ({ id: c.id, x: Math.round(c.x), z: Math.round(c.z), y: Math.round(c.y) })), pools: this.pools.length, towers: this.towers.length,
      generation_metadata: { selected_biomes: BIOMES.map((b) => b.name), selected_variant_names: vn.map((x) => x.variant), spawn_pool_ruleset: '04_EXTRACTED_GAME_VALUES.json (luggage pools by height and z, rarity weights)', source_facts_version: '2026-12-02', unknown_values_must_be_tagged: true, slot_rules: 'Shore, Tropics or Roots, Alpine or Mesa, Caldera, Kiln, Peak; slots 4 and 5 are Caldera and Kiln, or Gloom and Citadel (see route)', route: this.day.route },
      spawner_passes: ['large landforms', 'rocks', 'biome objects', 'small clutter', 'hazards', 'luggage'], seed_streams: ['world', 'layout', 'spine', 'lava', 'peaks', 'props per chunk and pass', 'creatures', 'loot', 'ropes'], validation: val, ...extra };
  }

  // how far to either side the playable ground goes at a given z
  limitX(z) { return halfWidth(suOfZ(z)) * SC + 4; }

  // ---- queries -------------------------------------------------------------------------------------------------
  heightAt(x, z) {
    let fx = (x - X0) / CELL, fz = (z - Z0) / CELL;
    fx = clamp(fx, 0, NX - 1e-4); fz = clamp(fz, 0, NZ - 1e-4);
    const i = fx | 0, j = fz | 0; fx -= i; fz -= j;
    const H = this.H, o = j * W1 + i, h00 = H[o], h10 = H[o + 1], h01 = H[o + W1], h11 = H[o + W1 + 1];
    return fx + fz <= 1 ? h00 + fx * (h10 - h00) + fz * (h01 - h00) : h11 + (1 - fx) * (h01 - h11) + (1 - fz) * (h10 - h11);
  }
  normalAt(x, z, out) {
    const e = 1.1, hx = this.heightAt(x + e, z) - this.heightAt(x - e, z), hz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    const inv = 1 / Math.hypot(hx, 2 * e, hz);
    return out.set(-hx * inv, 2 * e * inv, -hz * inv);
  }

  // The closest bit of ground to a sphere. Fills out.{dist,x,y,z,nx,ny,nz}; dist is negative when the centre is inside the ground.
  closest(px, py, pz, r, out) {
    const i0 = Math.max(0, Math.floor((px - r - X0) / CELL)), i1 = Math.min(NX - 1, Math.floor((px + r - X0) / CELL));
    const j0 = Math.max(0, Math.floor((pz - r - Z0) / CELL)), j1 = Math.min(NZ - 1, Math.floor((pz + r - Z0) / CELL));
    const H = this.H;
    let bestAbs = 1e9, best = 0, bx = 0, by = 0, bz = 0, bnx = 0, bny = 1, bnz = 0, found = false;
    for (let j = j0; j <= j1; j++) {
      const z0 = Z0 + j * CELL, z1 = z0 + CELL;
      for (let i = i0; i <= i1; i++) {
        const x0 = X0 + i * CELL, x1 = x0 + CELL, o = j * W1 + i, h00 = H[o], h10 = H[o + 1], h01 = H[o + W1], h11 = H[o + W1 + 1];
        for (let k = 0; k < 2; k++) {
          let ax, ay, az, bx_, by_, bz_, cx, cy, cz;
          if (k === 0) { ax = x0; ay = h00; az = z0; bx_ = x0; by_ = h01; bz_ = z1; cx = x1; cy = h10; cz = z0; }
          else { ax = x1; ay = h10; az = z0; bx_ = x0; by_ = h01; bz_ = z1; cx = x1; cy = h11; cz = z1; }
          cpt(px, py, pz, ax, ay, az, bx_, by_, bz_, cx, cy, cz);
          const dx = px - qx, dy = py - qy, dz = pz - qz, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= bestAbs * bestAbs) continue;
          // face normal (always facing up)
          const ux = bx_ - ax, uy = by_ - ay, uz = bz_ - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
          let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          const nl = 1 / Math.hypot(nx, ny, nz); nx *= nl; ny *= nl; nz *= nl;
          const d = Math.sqrt(d2), side = dx * nx + dy * ny + dz * nz;
          const sd = side < 0 ? -d : d;
          bestAbs = d; best = sd; found = true; bx = qx; by = qy; bz = qz; bnx = nx; bny = ny; bnz = nz;
        }
      }
    }
    if (!found) return false;
    out.dist = best; out.x = bx; out.y = by; out.z = bz; out.nx = bnx; out.ny = bny; out.nz = bnz;
    return true;
  }

  // ---- meshes (built in pieces as you get near them: the island is far too big to draw whole) ------------------------
  setupMeshes(scene, material) {
    this.scene = scene; this.material = material;
    const strideI = CHUNK + 1, base = strideI * strideI;
    // Four levels of detail (full, half, quarter and eighth resolution) share one vertex buffer; each has its own index list, plus a skirt around the rim that hides
    // the cracks between neighbours drawn at different detail.
    this.lodIdx = [1, 2, 4, 8].map((s) => {
      const a = [];
      for (let j = 0; j < CHUNK; j += s) for (let i = 0; i < CHUNK; i += s) { const v0 = j * strideI + i, v1 = v0 + s, v2 = v0 + s * strideI, v3 = v2 + s; a.push(v0, v2, v1, v1, v2, v3); }
      const edge = (get) => { for (let k = 0; k < CHUNK; k += s) { const [p, q] = [get(k), get(k + s)]; a.push(p, base + p, q, q, base + p, base + q); } };
      edge((k) => k); edge((k) => CHUNK * strideI + k); edge((k) => k * strideI); edge((k) => k * strideI + CHUNK);
      return new THREE.BufferAttribute(new Uint16Array(a), 1);
    });
    this.skirtBase = base; this.cols = Math.floor(NX / CHUNK); this.rows = Math.floor(NZ / CHUNK);
  }
  _buildChunk(cx, cz) {
    const n = this.noise, H = this.H, c = new THREE.Color(), camps = this.camps, strideI = CHUNK + 1, base = strideI * strideI, SKIRT = 5;
    const vOf = (i, j) => H[Math.min(NZ, Math.max(0, j)) * W1 + Math.min(NX, Math.max(0, i))];
    const pos = new Float32Array(base * 2 * 3), nor = new Float32Array(base * 2 * 3), col = new Float32Array(base * 2 * 3);
    for (let j = 0; j <= CHUNK; j++) for (let i = 0; i <= CHUNK; i++) {
      const gi = cx * CHUNK + i, gj = cz * CHUNK + j, o = (j * strideI + i) * 3;
      const x = X0 + gi * CELL, z = Z0 + gj * CELL, h = vOf(gi, gj);
      pos[o] = x; pos[o + 1] = h; pos[o + 2] = z;
      let nx = vOf(gi - 1, gj) - vOf(gi + 1, gj), nz = vOf(gi, gj - 1) - vOf(gi, gj + 1), ny = 2 * CELL;
      const nl = 1 / Math.hypot(nx, ny, nz); nx *= nl; ny *= nl; nz *= nl;
      nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
      // baked ambient occlusion: darker in hollows and at the foot of cliffs, a touch lighter on crests
      const mean = (vOf(gi - 2, gj) + vOf(gi + 2, gj) + vOf(gi, gj - 2) + vOf(gi, gj + 2) + vOf(gi - 1, gj - 1) + vOf(gi + 1, gj + 1) + vOf(gi - 1, gj + 1) + vOf(gi + 1, gj - 1)) / 8;
      this._color(c, x, z, h, ny, n, camps);
      const ao = clamp((mean - h) * 0.12, -0.12, 0.42); c.multiplyScalar(1 - ao);
      col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
    }
    for (let v = 0; v < base; v++) { const o = v * 3, q = (base + v) * 3; pos[q] = pos[o]; pos[q + 1] = pos[o + 1] - SKIRT; pos[q + 2] = pos[o + 2]; nor[q] = nor[o]; nor[q + 1] = nor[o + 1]; nor[q + 2] = nor[o + 2]; col[q] = col[o]; col[q + 1] = col[o + 1]; col[q + 2] = col[o + 2]; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(this.lodIdx[0]); geo.computeBoundingSphere(); geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    mesh.userData.c = new THREE.Vector3(X0 + (cx + 0.5) * CHUNK_M, 0, Z0 + (cz + 0.5) * CHUNK_M); mesh.userData.lod = 0; mesh.userData.cx = cx; mesh.userData.cz = cz;
    this.scene.add(mesh); this.chunks.set(cx * 8192 + cz, mesh); return mesh;
  }
  // Keep the chunks within `radius` metres of the camera built (a few per call, nearest first) and drop the ones that are far behind. Returns the chunks built.
  stream(cam, radius = 340, budget = 2, keep = 1.6) {
    const ccx = Math.floor((cam.x - X0) / CHUNK_M), ccz = Math.floor((cam.z - Z0) / CHUNK_M), R = Math.ceil(radius / CHUNK_M); let built = 0;
    const want = [];
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const cx = ccx + dx, cz = ccz + dz; if (cx < 0 || cz < 0 || cx >= this.cols || cz >= this.rows) continue;
      const mx = X0 + (cx + 0.5) * CHUNK_M, mz = Z0 + (cz + 0.5) * CHUNK_M, d = Math.hypot(mx - cam.x, mz - cam.z) - CHUNK_M * 0.7; if (d > radius) continue;
      if (!this.chunks.has(cx * 8192 + cz)) want.push([d, cx, cz]);
    }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, cx, cz] of want) { if (built >= budget) break; this._buildChunk(cx, cz); this.onChunk?.(cx, cz, true); built++; }
    for (const [k, m] of this.chunks) { const c = m.userData.c; if (Math.hypot(c.x - cam.x, c.z - cam.z) > radius * keep + CHUNK_M) { this.scene.remove(m); m.geometry.dispose(); this.chunks.delete(k); this.onChunk?.(m.userData.cx, m.userData.cz, false); } }
    return built;
  }
  // build everything around a spot right now (used at the start and after a teleport)
  preload(x, z, radius = 300) { let n = 0; while (this.stream({ x, z }, radius, 64) > 0) n++; }

  // Pick each chunk's detail level from its distance to the camera, and hide chunks beyond the fog.
  // A chunk keeps its level until it is 8 m past a boundary, so the ground never flickers between two levels. Only nearby chunks cast shadows.
  updateLOD(cam, far, d1 = 90, d2 = 190, d3 = 320) {
    const B = [d1, d2, d3];
    for (const m of this.chunks.values()) {
      const c = m.userData.c, dx = c.x - cam.x, dz = c.z - cam.z, d = Math.hypot(dx, dz) - CHUNK_M * 0.7;
      m.visible = d < far; if (!m.visible) continue;
      const cur = m.userData.lod; let lod = d < d1 ? 0 : d < d2 ? 1 : d < d3 ? 2 : 3;
      if (lod > cur && d < B[cur] + 8) lod = cur; else if (lod < cur && d > B[cur - 1] - 8) lod = cur;
      if (lod !== cur) { m.geometry.index = this.lodIdx[lod]; m.userData.lod = lod; }
      m.castShadow = d < d2;
    }
  }
  // counts for tests and the debug overlay: visible chunks per level
  lodStats() { const o = [0, 0, 0, 0]; let hidden = 0; for (const m of this.chunks.values()) { if (m.visible) o[m.userData.lod]++; else hidden++; } return { levels: o, hidden }; }

  _color(out, x, z, h, ny, n, camps) {
    const t = tOfZ(z), bi = biomeIndex(t), b = BIOMES[bi], nb = BIOMES[Math.min(BIOMES.length - 1, bi + 1)];
    const k = bi < BIOMES.length - 1 ? smoothstep(b.t1 - 0.012, b.t1 + 0.004, t) : 0;
    const mixc = (key) => [lerp(b[key][0], nb[key][0], k), lerp(b[key][1], nb[key][1], k), lerp(b[key][2], nb[key][2], k)];
    const g1 = mixc('groundF'), g2 = mixc('ground2F'), r1 = mixc('rockF'), r2 = mixc('rock2F');
    const patch = smoothstep(0.4, 0.62, n.fbm(x / 22 + 9, z / 22 + 3, 3));
    let r = lerp(g1[0], g2[0], patch), g = lerp(g1[1], g2[1], patch), bl = lerp(g1[2], g2[2], patch);
    const rockMix = smoothstep(0.86, 0.6, ny);
    const strata = 0.86 + 0.14 * Math.sin(h * 2.3 + n.n2(x / 5, z / 5) * 4);
    const rv = n.n2(x / 3.2, z / 3.2);
    let rr = lerp(r1[0], r2[0], rv) * strata, rg = lerp(r1[1], r2[1], rv) * strata, rb = lerp(r1[2], r2[2], rv) * strata;
    const bid = (bi < BIOMES.length - 1 && k > 0.5) ? bi + 1 : bi;
    if (bid === 2) { // frost: snow sits on anything gentle, rock shows through on steeps
      const snow = smoothstep(0.74, 0.88, ny) * 0.9; rr = lerp(rr, 0.94, snow); rg = lerp(rg, 0.96, snow); rb = lerp(rb, 1.0, snow);
    }
    if (bid === 0 && h < 1.4) { const wet = smoothstep(1.4, 0.2, h); r *= 1 - wet * 0.3; g *= 1 - wet * 0.28; bl *= 1 - wet * 0.2; }
    if (bid === 0 && h > 3 && patch > 0.5) { g = Math.min(1, g * 1.05); }
    // moss: soft green growing on the gentler parts of the rock (not on snow or ash)
    if (bid !== 2 && bid !== 3 && bid !== 4) {
      const moss = smoothstep(0.5, 0.78, n.fbm(x / 9 + 3, z / 9 - 5, 3)) * smoothstep(0.62, 0.88, ny) * rockMix;
      rr = lerp(rr, 0.20, moss * 0.75); rg = lerp(rg, 0.46, moss * 0.75); rb = lerp(rb, 0.26, moss * 0.75);
    }
    out.setRGB(lerp(r, rr, rockMix), lerp(g, rg, rockMix), lerp(bl, rb, rockMix), THREE.SRGBColorSpace);
    if (BIOMES[bid].id === 'mesa') { const band = Math.floor(h / 5.5) % 4, wob = Math.sin(x * 0.05 + z * 0.03 + h * 0.4) * 0.04; const m = [1.0, 0.84, 1.12, 0.94][band] + wob; out.r *= m; out.g *= m * (band === 1 ? 0.95 : 1); out.b *= m * (band === 2 ? 1.08 : 0.97); }       // stratified sandstone: bands of sediment
    const j = 0.93 + 0.1 * n.n2(x * 0.9, z * 0.9);
    out.r *= j; out.g *= j; out.b *= j;
    for (const c of camps) { const d = Math.hypot(x - c.x, z - c.z); if (d < 9) { const w = 1 - smoothstep(4, 9, d); out.lerp(_trail, w * 0.45); } }
  }
}
const _vein = new THREE.Color().setRGB(1.0, 0.42, 0.1, THREE.SRGBColorSpace), _pale = new THREE.Color().setRGB(0.55, 0.52, 0.58, THREE.SRGBColorSpace);
const _trail = new THREE.Color().setRGB(0.62, 0.5, 0.36, THREE.SRGBColorSpace);
