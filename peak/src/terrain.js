// The mountain: one height grid that is the mesh, the collision and the thing you climb.
// Cliffs are built as terraces (a wall, a ledge to rest on, another wall) so every climb has places to stop.
import * as THREE from 'three';
import { CFG } from './config.js';
import { BIOMES, biomeIndex, applyDay } from './biomes.js';
import { makeNoise, mulberry32, smoothstep, lerp, clamp } from './rng.js';

const { X0, NX, Z0, NZ, CELL } = CFG.grid;
const W1 = NX + 1;
export const CHUNK = 40;
export const tOfZ = (z) => (40 - z) / 1000;
export const zOfT = (t) => 40 - t * 1000;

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
    this.cliffs = [];
    this.chunks = [];
    this._plan();
  }

  // Decide where camps, fog walls and cliffs go, before any height is computed.
  _plan() {
    const rnd = mulberry32(this.seed ^ 0x5eed), n = this.noise;
    // The day's character (its own random stream, so the rest of the layout is unchanged): how the mountain is shaped sideways, how tall it is, how many wall bands it has.
    const classic = typeof location !== 'undefined' && /[?&]classic=1/.test(location.search), sr = mulberry32(this.seed ^ 0x5ba9e);
    const pickShape = sr(), jr = sr(), ph1 = sr() * 100, ph2 = sr() * 100;
    this.shape = classic ? 'open' : pickShape < 0.34 ? 'open' : pickShape < 0.67 ? 'ridge' : 'gorge';       // a narrow exposed spine, a walled-in gorge, or the open slope
    this.rise = CFG.mountain.rise * (classic ? 1 : 0.92 + 0.2 * jr);
    this.bandJit = classic ? [0, 0, 0, 0, 0] : [0, 1, 2, 3, 4].map(() => (sr() < 0.3 ? -1 : sr() > 0.72 ? 1 : 0));
    const SA = this.shape === 'open' ? 0 : 14 + 10 * jr;
    this.spine = (z) => SA * (0.65 * Math.sin(z / 95 + ph1) + 0.35 * Math.sin(z / 41 + ph2));            // where the way up runs sideways at each height
    const campT = [0.02, 0.125, 0.325, 0.525, 0.705, 0.855, 0.985];
    const ids = ['base', 'shore', 'canopy', 'frost', 'ember', 'kiln', 'summit'];
    campT.forEach((t, k) => {
      const x = k === 0 ? 0 : Math.round((rnd() - 0.5) * 50 * (this.shape === 'open' ? 1 : 0.3) + (this.shape === 'open' ? 0 : this.spine(zOfT(t))));
      this.camps.push({ id: ids[k], x, z: Math.round(zOfT(t)), t, wallZ: k > 0 && k < 6 ? Math.round(zOfT(BIOMES[k - 1].t1 - 0.012)) : null, lit: k === 0 });
    });
    // lava lakes (the Caldera and the Kiln): bowls cut into the slope, flattened in generate(), each with a ledge of rock round it
    this.pools = []; { const pr = mulberry32(this.seed ^ 0x1a7a); let tries = 0;
      while (this.pools.length < 12 && tries++ < 400) {
        const t = 0.565 + pr() * (0.865 - 0.565), z = Math.round(zOfT(t)), r = 3 + pr() * pr() * 8, x = this.shape === 'open' ? (pr() - 0.5) * 150 : this.spine(z) + (pr() - 0.5) * 70;
        if (Math.abs(x) > 85 || this.camps.some((c) => Math.hypot(c.x - x, c.z - z) < r + 26 || (c.wallZ !== null && Math.abs(c.wallZ - z) < r + 8)) || this.pools.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + r + 14)) continue;
        this.pools.push({ x, z, r });
      } }
    const plan = CFG.mountain.bands.map((n, i) => [i, Math.max(1, n + (i === 0 ? 0 : this.bandJit[i]))]);
    for (const [bi, count] of plan) {
      const b = BIOMES[bi];
      const lo = b.t0 + (bi === 0 ? 0.045 : 0.045), hi = b.t1 - 0.085;
      for (let c = 0; c < count; c++) {
        const t = lo + (hi - lo) * ((c + 0.5 + (rnd() - 0.5) * 0.45) / count);
        const style = rnd();
        const mesa = b.id === 'mesa', total = (bi === 0 ? 7 : 9 + rnd() * 5) * (bi >= 3 && bi <= 4 ? 1.05 : 1) * (mesa ? 1.12 : 1) * (bi === 0 ? 1 : CFG.mountain.cliffMul);
        let steps;
        if (style < (mesa ? 0.42 : 0.22) && bi > 0) steps = [{ dz: 0, h: total * 0.95 }];                      // one sheer wall
        else if (style < 0.65) steps = [{ dz: 0, h: total * 0.5 }, { dz: -(3.5 + rnd() * 2), h: total * 0.5 }]; // two steps and a ledge
        else steps = [{ dz: 0, h: total * 0.36 }, { dz: -(3 + rnd() * 2), h: total * 0.34 }, { dz: -(7 + rnd() * 2.5), h: total * 0.3 }];
        const z0 = zOfT(t), lane = this.shape === 'open' ? (rnd() - 0.5) * 120 : this.spine(zOfT(t)) + (rnd() - 0.5) * 30;       // every cluster of walls has one lane where they are all low: a guaranteed way up
        for (const s of steps) {
          const k = this.cliffs.length;
          const ZC = new Float32Array(W1), HG = new Float32Array(W1);
          const ph = rnd() * 100;
          for (let i = 0; i < W1; i++) {
            const x = X0 + i;
            ZC[i] = z0 + s.dz + (n.fbm(x / 38 + ph, k * 3.1, 3) - 0.5) * 30;
            // Some stretches of every wall are lower: those are the easier routes.
            const g = Math.min(clamp((n.fbm(x / 46 + ph * 0.3, k * 7.7, 2) - 0.3) * 3.2, 0.3, 1), 0.3 + 0.7 * smoothstep(0, 26, Math.abs(x - lane)));
            HG[i] = s.h * g * (0.9 + 0.2 * n.n2(x / 6, k));
          }
          this.cliffs.push({ ZC, HG, w: 0.85 });
        }
      }
    }
  }

  async generate(onProgress) {
    const n = this.noise, H = this.H;
    for (let j = 0; j <= NZ; j++) {
      const z = Z0 + j, t = tOfZ(z), bi = biomeIndex(t), b = BIOMES[bi];
      const nb = BIOMES[Math.min(bi + 1, BIOMES.length - 1)], kb = bi < BIOMES.length - 1 ? smoothstep(b.t1 - 0.02, b.t1, t) : 0;
      const amp = lerp(b.amp, nb.amp, kb), ramp = lerp(b.rockAmp, nb.rockAmp, kb);
      const fade = smoothstep(0.0, 0.05, t);
      const base = -3 + this.rise * t;
      for (let i = 0; i < W1; i++) {
        const x = X0 + i;
        let h = base;
        h += fade * ((n.fbm(x / 70, z / 70, 4) - 0.5) * 2 * amp + (n.fbm(x / 17, z / 17, 3) - 0.5) * 2 * 2.6);
        const rk = smoothstep(0.58, 0.78, n.fbm(x / 26 + 40, z / 26 - 12, 3));
        h += fade * rk * ramp * (0.35 + n.ridged(x / 14, z / 14, 3));
        for (let c = 0; c < this.cliffs.length; c++) {
          const cl = this.cliffs[c], zc = cl.ZC[i];
          if (z < zc - cl.w) h += cl.HG[i];
          else if (z < zc + cl.w) h += cl.HG[i] * (1 - smoothstep(zc - cl.w, zc + cl.w, z));
        }
        if (this.shape !== 'open') { const d = Math.abs(x - this.spine(z)), f = fade * smoothstep(0.03, 0.1, t); h += f * (this.shape === 'ridge' ? -20 * smoothstep(22, 62, d) : 24 * smoothstep(24, 58, d)); }      // the spine sinks away at its sides, or the gorge rises around it
        const ax = Math.abs(x);
        h += 150 * smoothstep(80, 114, ax) * (0.75 + 0.5 * n.n2(x / 9, z / 9));
        const e = tOfZ(z) - 0.975; // the summit rolls over so there is a clear top
        if (e > 0) h -= 70 * smoothstep(0, 0.03, e);
        H[j * W1 + i] = h;
      }
      if (j % 40 === 0) { onProgress?.(j / NZ * 0.6); await new Promise((r) => setTimeout(r, 0)); }
    }
    // The lava bowls: level the ground under each pool (the slope above is cut back into a wall, the slope below is built up into a lip)
    for (const q of this.pools) {
      const ci = Math.round(q.x - X0), cj = Math.round(q.z - Z0); let sum = 0, cnt = 0;
      for (let a = 0; a < 16; a++) { const i = Math.round(ci + Math.cos(a * 0.3927) * (q.r + 1)), j = Math.round(cj + Math.sin(a * 0.3927) * (q.r + 1)); if (i >= 0 && i <= NX && j >= 0 && j <= NZ) { sum += H[j * W1 + i]; cnt++; } }
      q.y = sum / Math.max(1, cnt) - 0.4; const R1 = q.r + 5;
      for (let j = Math.max(0, cj - Math.ceil(R1)); j <= Math.min(NZ, cj + Math.ceil(R1)); j++) for (let i = Math.max(0, ci - Math.ceil(R1)); i <= Math.min(NX, ci + Math.ceil(R1)); i++) {
        const d = Math.hypot(i - ci, j - cj); if (d >= R1) continue; const w = 1 - smoothstep(q.r + 0.6, R1, d); H[j * W1 + i] = lerp(H[j * W1 + i], d < q.r + 0.6 ? q.y - 0.12 * (1 - d / (q.r + 0.6)) : q.y, w);
      }
    }
    // Flatten a clearing for every camp so there is room to rest, cook and set up.
    for (const c of this.camps) {
      const ci = c.x - X0, cj = c.z - Z0, R0 = 8, R1 = 15;
      const hc = H[cj * W1 + ci]; c.y = hc;
      for (let j = Math.max(0, cj - R1); j <= Math.min(NZ, cj + R1); j++) for (let i = Math.max(0, ci - R1); i <= Math.min(NX, ci + R1); i++) {
        const d = Math.hypot(i - ci, j - cj); if (d >= R1) continue;
        const w = 1 - smoothstep(R0, R1, d); H[j * W1 + i] = lerp(H[j * W1 + i], hc, w);
      }
    }
    onProgress?.(0.65);
  }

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

  // ---- meshes --------------------------------------------------------------------------------------------------
  buildMeshes(scene, material, onProgress) {
    const cols = NX / CHUNK, rows = NZ / CHUNK;
    const n = this.noise, H = this.H, c = new THREE.Color();
    const vOf = (i, j) => H[Math.min(NZ, Math.max(0, j)) * W1 + Math.min(NX, Math.max(0, i))];
    const camps = this.camps;
    const strideI = CHUNK + 1, base = strideI * strideI, SKIRT = 4;
    // Four levels of detail (full, half, quarter and eighth resolution) share one vertex buffer; each has its own index list, plus a skirt around the rim that hides
    // the cracks between neighbours drawn at different detail.
    const lodIdx = [1, 2, 4, 8].map((s) => {
      const a = [];
      for (let j = 0; j < CHUNK; j += s) for (let i = 0; i < CHUNK; i += s) { const v0 = j * strideI + i, v1 = v0 + s, v2 = v0 + s * strideI, v3 = v2 + s; a.push(v0, v2, v1, v1, v2, v3); }
      const edge = (get) => { for (let k = 0; k < CHUNK; k += s) { const [p, q] = [get(k), get(k + s)]; a.push(p, base + p, q, q, base + p, base + q); } };
      edge((k) => k); edge((k) => CHUNK * strideI + k); edge((k) => k * strideI); edge((k) => k * strideI + CHUNK);
      return new THREE.BufferAttribute(new Uint16Array(a), 1);
    });
    this.lodIdx = lodIdx; this.skirtBase = base;
    for (let cz = 0; cz < rows; cz++) for (let cx = 0; cx < cols; cx++) {
      const pos = new Float32Array(base * 2 * 3), nor = new Float32Array(base * 2 * 3), col = new Float32Array(base * 2 * 3);
      for (let j = 0; j <= CHUNK; j++) for (let i = 0; i <= CHUNK; i++) {
        const gi = cx * CHUNK + i, gj = cz * CHUNK + j, o = (j * strideI + i) * 3;
        const x = X0 + gi, z = Z0 + gj, h = vOf(gi, gj);
        pos[o] = x; pos[o + 1] = h; pos[o + 2] = z;
        let nx = vOf(gi - 1, gj) - vOf(gi + 1, gj), nz = vOf(gi, gj - 1) - vOf(gi, gj + 1), ny = 2;
        const nl = 1 / Math.hypot(nx, ny, nz); nx *= nl; ny *= nl; nz *= nl;
        nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
        // baked ambient occlusion: darker in hollows and at the foot of cliffs, a touch lighter on crests
        const mean = (vOf(gi - 3, gj) + vOf(gi + 3, gj) + vOf(gi, gj - 3) + vOf(gi, gj + 3) + vOf(gi - 2, gj - 2) + vOf(gi + 2, gj + 2) + vOf(gi - 2, gj + 2) + vOf(gi + 2, gj - 2)) / 8;
        this._color(c, x, z, h, ny, n, camps);
        const ao = clamp((mean - h) * 0.16, -0.12, 0.42); c.multiplyScalar(1 - ao);
        col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
      }
      for (let v = 0; v < base; v++) { const o = v * 3, q = (base + v) * 3; pos[q] = pos[o]; pos[q + 1] = pos[o + 1] - SKIRT; pos[q + 2] = pos[o + 2]; nor[q] = nor[o]; nor[q + 1] = nor[o + 1]; nor[q + 2] = nor[o + 2]; col[q] = col[o]; col[q + 1] = col[o + 1]; col[q + 2] = col[o + 2]; }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setIndex(lodIdx[0]);
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      const mesh = new THREE.Mesh(geo, material);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      mesh.userData.c = new THREE.Vector3(X0 + cx * CHUNK + CHUNK / 2, 0, Z0 + cz * CHUNK + CHUNK / 2); mesh.userData.lod = 0;
      scene.add(mesh); this.chunks.push(mesh);
    }
    onProgress?.(0.8);
  }

  // Pick each chunk's detail level from its distance to the camera, and hide chunks beyond the fog.
  // A chunk keeps its level until it is 8 m past a boundary, so the ground never flickers between two levels. Only nearby chunks cast shadows.
  updateLOD(cam, far, d1 = 70, d2 = 150, d3 = 250) {
    const B = [d1, d2, d3];
    for (const m of this.chunks) {
      const c = m.userData.c, dx = c.x - cam.x, dz = c.z - cam.z, d = Math.hypot(dx, dz) - CHUNK * 0.7;
      m.visible = d < far; if (!m.visible) continue;
      const cur = m.userData.lod; let lod = d < d1 ? 0 : d < d2 ? 1 : d < d3 ? 2 : 3;
      if (lod > cur && d < B[cur] + 8) lod = cur; else if (lod < cur && d > B[cur - 1] - 8) lod = cur;
      if (lod !== cur) { m.geometry.index = this.lodIdx[lod]; m.userData.lod = lod; }
      m.castShadow = d < d2;
    }
  }
  // counts for tests and the debug overlay: visible chunks per level
  lodStats() { const o = [0, 0, 0, 0]; let hidden = 0; for (const m of this.chunks) { if (m.visible) o[m.userData.lod]++; else hidden++; } return { levels: o, hidden }; }

  _color(out, x, z, h, ny, n, camps) {
    const t = tOfZ(z), bi = biomeIndex(t), b = BIOMES[bi], nb = BIOMES[Math.min(BIOMES.length - 1, bi + 1)];
    const k = bi < 4 ? smoothstep(b.t1 - 0.012, b.t1 + 0.004, t) : 0;
    const mixc = (key) => [lerp(b[key][0], nb[key][0], k), lerp(b[key][1], nb[key][1], k), lerp(b[key][2], nb[key][2], k)];
    const g1 = mixc('groundF'), g2 = mixc('ground2F'), r1 = mixc('rockF'), r2 = mixc('rock2F');
    const patch = smoothstep(0.4, 0.62, n.fbm(x / 22 + 9, z / 22 + 3, 3));
    let r = lerp(g1[0], g2[0], patch), g = lerp(g1[1], g2[1], patch), bl = lerp(g1[2], g2[2], patch);
    const rockMix = smoothstep(0.86, 0.6, ny);
    const strata = 0.86 + 0.14 * Math.sin(h * 2.3 + n.n2(x / 5, z / 5) * 4);
    const rv = n.n2(x / 3.2, z / 3.2);
    let rr = lerp(r1[0], r2[0], rv) * strata, rg = lerp(r1[1], r2[1], rv) * strata, rb = lerp(r1[2], r2[2], rv) * strata;
    const bid = (bi < 4 && k > 0.5) ? bi + 1 : bi;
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
    const j = 0.93 + 0.1 * n.n2(x * 0.9, z * 0.9);
    out.r *= j; out.g *= j; out.b *= j;
    for (const c of camps) { const d = Math.hypot(x - c.x, z - c.z); if (d < 9) { const w = 1 - smoothstep(4, 9, d); out.lerp(_trail, w * 0.45); } }
  }
}
const _vein = new THREE.Color().setRGB(1.0, 0.42, 0.1, THREE.SRGBColorSpace), _pale = new THREE.Color().setRGB(0.55, 0.52, 0.58, THREE.SRGBColorSpace);
const _trail = new THREE.Color().setRGB(0.62, 0.5, 0.36, THREE.SRGBColorSpace);
