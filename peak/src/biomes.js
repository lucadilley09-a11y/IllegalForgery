// Five stages of the mountain. Each one has its own colours, light, weather and dangers.
import { lerp, clamp, smoothstep } from './rng.js';

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

export const BIOMES = [
  { id: 'shore', name: 'Driftwood Shore', t0: 0, t1: 0.19, weather: 'clear',
    ground: 0xdb9f4e, ground2: 0x9fa83e, rock: 0x4f5e59, rock2: 0x37433f,
    fog: 0x9fc6c8, sky: 0x86bfcf, fogNear: 70, fogFar: 360, sun: 0xffe3b4, sunI: 2.2, hemiSky: 0xbddcdc, hemiGround: 0x35605a, hemiI: 1.25, amp: 1.6, rockAmp: 3.5, wind: 0.25 },
  { id: 'canopy', name: 'The Canopy', t0: 0.19, t1: 0.41, weather: 'rain',
    ground: 0x2f7d3b, ground2: 0x7b5b34, rock: 0x4b6058, rock2: 0x33453f,
    fog: 0x86b9a6, sky: 0x86bba8, fogNear: 28, fogFar: 230, sun: 0xf6efc4, sunI: 1.55, hemiSky: 0xb0d8c4, hemiGround: 0x1f4f46, hemiI: 1.2, amp: 6, rockAmp: 5, wind: 0.2 },
  { id: 'frost', name: 'Frostline', t0: 0.41, t1: 0.63, weather: 'blizzard',
    ground: 0xe9f3f7, ground2: 0xb7d2e2, rock: 0x5b6d80, rock2: 0x41526a,
    fog: 0xbed5e4, sky: 0xa6c6df, fogNear: 30, fogFar: 260, sun: 0xeaf1ff, sunI: 1.75, hemiSky: 0xd6e7f6, hemiGround: 0x4a6a8a, hemiI: 1.3, amp: 9, rockAmp: 8, wind: 0.6 },
  { id: 'ember', name: 'Ember Fields', t0: 0.63, t1: 0.83, weather: 'heat',
    ground: 0x3b2f2c, ground2: 0x6b4130, rock: 0x5b3d34, rock2: 0x2e2220,
    fog: 0x8a5a4c, sky: 0xb26c54, fogNear: 30, fogFar: 250, sun: 0xffb987, sunI: 1.85, hemiSky: 0xe0a488, hemiGround: 0x5a2e28, hemiI: 1.1, amp: 8, rockAmp: 9, wind: 0.35 },
  { id: 'crown', name: 'The Crown', t0: 0.83, t1: 1.0, weather: 'wind',
    ground: 0xcbc2c8, ground2: 0x9b94a4, rock: 0x7b768c, rock2: 0x55506a,
    fog: 0xcfc4d8, sky: 0xa8a6da, fogNear: 40, fogFar: 300, sun: 0xffe9d8, sunI: 1.95, hemiSky: 0xe2dbee, hemiGround: 0x6a6490, hemiI: 1.25, amp: 11, rockAmp: 10, wind: 1 },
];
for (const b of BIOMES) for (const k of ['ground', 'ground2', 'rock', 'rock2', 'fog', 'sky', 'sun', 'hemiSky', 'hemiGround']) b[k + 'F'] = hex(b[k]);

export const biomeIndex = (t) => { for (let i = BIOMES.length - 1; i >= 0; i--) if (t >= BIOMES[i].t0) return i; return 0; };

// A smooth blend of environment settings across the last stretch of each stage (so colours and fog drift, never pop).
const BLEND = 0.02;
export function envAt(t, out = {}) {
  const i = biomeIndex(t), a = BIOMES[i], b = BIOMES[Math.min(BIOMES.length - 1, i + 1)];
  const k = i === BIOMES.length - 1 ? 0 : smoothstep(a.t1 - BLEND, a.t1 + BLEND * 0.2, t);
  const mix3 = (key) => { const o = out[key] || (out[key] = [0, 0, 0]); for (let c = 0; c < 3; c++) o[c] = lerp(a[key][c], b[key][c], k); };
  for (const key of ['fogF', 'skyF', 'sunF', 'hemiSkyF', 'hemiGroundF']) mix3(key);
  out.fogNear = lerp(a.fogNear, b.fogNear, k); out.fogFar = lerp(a.fogFar, b.fogFar, k);
  out.sunI = lerp(a.sunI, b.sunI, k); out.hemiI = lerp(a.hemiI, b.hemiI, k); out.wind = lerp(a.wind, b.wind, k);
  out.biome = a; out.index = i; out.next = b; out.k = k;
  return out;
}
export const clampT = (t) => clamp(t, 0, 1);
