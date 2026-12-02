// One continuous limb: a single smooth tube that follows a curve through three points (shoulder, elbow, wrist; or hip, knee, ankle) and tapers gradually,
// with rounded ends. It is rebuilt every frame as the joints move, so an arm or leg bends like one surface instead of looking like separate ovals joined together.
import * as THREE from 'three';

const _T = new THREE.Vector3(), _N = new THREE.Vector3(), _B = new THREE.Vector3();
const sm = (x) => x * x * (3 - 2 * x);

export class Tube {
  constructor(material, body = 12, radial = 14, cap = 3) {
    this.geo = new THREE.BufferGeometry(); this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
    this.mesh = new THREE.Mesh(this.geo, material); this.mesh.frustumCulled = false; this.first = true; this.setDetail(body, radial, cap);
  }
  // fewer rings and sides for a distant limb (rebuilds the buffers; the shape is the same)
  setDetail(body, radial, cap) {
    this.nB = body; this.nR = radial; this.nC = cap; const rings = cap + (body + 1) + cap; this.rings = rings;
    // each ring: where along the body (t), how much of the full radius (f) and how far past the end it sits (o, in radii): the end rings form a rounded cap
    this.ring = [];
    for (let c = 0; c < cap; c++) { const a = Math.PI / 2 * (cap - c) / cap; this.ring.push({ t: 0, f: Math.cos(a), o: -Math.sin(a) }); }
    for (let i = 0; i <= body; i++) this.ring.push({ t: i / body, f: 1, o: 0 });
    for (let c = 1; c <= cap; c++) { const a = Math.PI / 2 * c / cap; this.ring.push({ t: 1, f: Math.cos(a), o: Math.sin(a) }); }
    const n = rings * radial; this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3);
    const idx = []; for (let r = 0; r < rings - 1; r++) for (let j = 0; j < radial; j++) { const a = r * radial + j, b = r * radial + (j + 1) % radial, c = (r + 1) * radial + j, d = (r + 1) * radial + (j + 1) % radial; idx.push(a, b, c, b, d, c); }
    if (this.colorFn) this._paint();
    const g = this.geo; g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3)); g.setIndex(idx); this.dirty = true;
  }
  // Paint colours along the limb: fn(t) -> [r, g, b] for t from 0 (the shoulder/hip end) to 1 (the wrist/ankle end). Used for sleeves and shorts.
  setColors(fn) { this.colorFn = fn; this._paint(); this.mesh.material.vertexColors = true; this.mesh.material.needsUpdate = true; }
  _paint() { const col = new Float32Array(this.pos.length), nR = this.nR; for (let ri = 0; ri < this.ring.length; ri++) { const c = this.colorFn(this.ring[ri].t); for (let k = 0; k < nR; k++) { const o = (ri * nR + k) * 3; col[o] = c[0]; col[o + 1] = c[1]; col[o + 2] = c[2]; } } this.geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
  // a, j, b: the three joint positions (Vector3). r0, r1, r2: the radius at each.
  // The centre line is two straight bones (upper and lower) meeting at the middle joint with a small rounded corner, and the tube is a little fuller right at the joint
  // (the elbow or the knee), so the limb reads as an upper arm, an elbow and a forearm rather than one rubbery bent tube.
  update(a, j, b, r0, r1, r2) {
    const { nR, ring } = this, pos = this.pos, nor = this.nor;
    const d1x = j.x - a.x, d1y = j.y - a.y, d1z = j.z - a.z, d2x = b.x - j.x, d2y = b.y - j.y, d2z = b.z - j.z, L1 = Math.hypot(d1x, d1y, d1z) || 1e-6, L2 = Math.hypot(d2x, d2y, d2z) || 1e-6;
    const u1x = d1x / L1, u1y = d1y / L1, u1z = d1z / L1, u2x = d2x / L2, u2y = d2y / L2, u2z = d2z / L2, tot = L1 + L2, w = Math.min(this.soft ? 0.34 : 0.19, L1 * 0.5, L2 * 0.5);
    let prevT = false;
    for (let ri = 0; ri < ring.length; ri++) {
      const R = ring[ri], uAbs = R.t * tot; let px, py, pz, tx, ty, tz;
      if (uAbs <= L1 - w) { px = a.x + u1x * uAbs; py = a.y + u1y * uAbs; pz = a.z + u1z * uAbs; tx = u1x; ty = u1y; tz = u1z; }
      else if (uAbs >= L1 + w) { const q = uAbs - L1; px = j.x + u2x * q; py = j.y + u2y * q; pz = j.z + u2z * q; tx = u2x; ty = u2y; tz = u2z; }
      else {      // the rounded corner at the joint: a small quadratic curve between the two straight bones
        const s2 = (uAbs - (L1 - w)) / (2 * w), o = 1 - s2, p0x = j.x - u1x * w, p0y = j.y - u1y * w, p0z = j.z - u1z * w, p2x = j.x + u2x * w, p2y = j.y + u2y * w, p2z = j.z + u2z * w;
        px = o * o * p0x + 2 * o * s2 * j.x + s2 * s2 * p2x; py = o * o * p0y + 2 * o * s2 * j.y + s2 * s2 * p2y; pz = o * o * p0z + 2 * o * s2 * j.z + s2 * s2 * p2z;
        tx = 2 * o * (j.x - p0x) + 2 * s2 * (p2x - j.x); ty = 2 * o * (j.y - p0y) + 2 * s2 * (p2y - j.y); tz = 2 * o * (j.z - p0z) + 2 * s2 * (p2z - j.z);
      }
      _T.set(tx, ty, tz); if (_T.lengthSq() < 1e-10) _T.set(0, 0, 1); _T.normalize();
      // parallel-transported frame: no twisting along the limb
      if (!prevT) { _N.set(0, 1, 0); if (Math.abs(_T.y) > 0.9) _N.set(1, 0, 0); } else _N.set(this._nx, this._ny, this._nz);
      _N.addScaledVector(_T, -_N.dot(_T)); if (_N.lengthSq() < 1e-10) _N.set(1, 0, 0).addScaledVector(_T, -_T.x); _N.normalize(); _B.crossVectors(_T, _N);
      this._nx = _N.x; this._ny = _N.y; this._nz = _N.z; prevT = true;
      const t = R.t, base = t < L1 / tot ? r0 + (r1 - r0) * (t / (L1 / tot)) : r1 + (r2 - r1) * ((t - L1 / tot) / (1 - L1 / tot)), dj = (uAbs - L1) / 0.12, rad = base * (1 + (this.soft ? 0 : 0.09) * Math.exp(-dj * dj)), rr = rad * R.f, off = R.o * rad;
      for (let k = 0; k < nR; k++) {
        const ang = k / nR * 6.283185, ca = Math.cos(ang), sa = Math.sin(ang), dx = _N.x * ca + _B.x * sa, dy = _N.y * ca + _B.y * sa, dz = _N.z * ca + _B.z * sa, o = (ri * nR + k) * 3;
        pos[o] = px + dx * rr + _T.x * off; pos[o + 1] = py + dy * rr + _T.y * off; pos[o + 2] = pz + dz * rr + _T.z * off;
        let nx = dx * R.f + _T.x * R.o, ny = dy * R.f + _T.y * R.o, nz = dz * R.f + _T.z * R.o; const l = 1 / (Math.hypot(nx, ny, nz) || 1); nor[o] = nx * l; nor[o + 1] = ny * l; nor[o + 2] = nz * l;
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true;
  }
}
