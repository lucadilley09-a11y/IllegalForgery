// Seeded randomness and value noise. Everything the mountain is made of comes from here, so one seed = one mountain.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// Today's mountain: same for everyone on the same UTC day, unless a seed is typed into the address (?seed=...).
export function dailySeedName(d = new Date()) {
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
}

export function makeNoise(seed) {
  const hash = (x, y) => {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + seed) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
  };
  const n2 = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm = (x, y, oct = 4) => {
    let s = 0, a = 0.5, f = 1, tot = 0;
    for (let i = 0; i < oct; i++) { s += a * n2(x * f + i * 17.3, y * f + i * 9.1); tot += a; a *= 0.5; f *= 2.03; }
    return s / tot;
  };
  const ridged = (x, y, oct = 3) => {
    let s = 0, a = 0.5, f = 1, tot = 0;
    for (let i = 0; i < oct; i++) { s += a * (1 - Math.abs(2 * n2(x * f + i * 5.7, y * f + i * 3.3) - 1)); tot += a; a *= 0.5; f *= 2.1; }
    return s / tot;
  };
  return { n2, fbm, ridged, hash };
}
