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

// Today's mountain: the same for everyone, and it changes at 6:00 am US Central time every day (that one moment is the same wherever you play).
// A seed typed into the address (?seed=...) overrides it.
const RESET_ZONE = 'America/Chicago', RESET_HOUR = 6;
const RESET_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: RESET_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
export function dailySeedName(d = new Date()) {
  const o = {}; for (const p of RESET_FMT.formatToParts(d)) o[p.type] = p.value;
  let y = +o.year, m = +o.month, day = +o.day;
  if ((+o.hour % 24) < RESET_HOUR) { const t = new Date(Date.UTC(y, m - 1, day - 1)); y = t.getUTCFullYear(); m = t.getUTCMonth() + 1; day = t.getUTCDate(); }       // before 6 am it is still yesterday's mountain
  return y + '-' + String(m).padStart(2, '0') + '-' + String(day).padStart(2, '0');
}
// milliseconds until the next 6:00 am Central (found by halving the time until the date label changes)
export function msToNextMountain(d = new Date()) {
  const label = dailySeedName(d); let lo = d.getTime(), hi = lo + 26 * 3600e3;
  while (hi - lo > 500) { const mid = (lo + hi) / 2; if (dailySeedName(new Date(mid)) === label) lo = mid; else hi = mid; }
  return Math.max(0, hi - d.getTime());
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
