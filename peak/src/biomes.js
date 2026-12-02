// Five stages of the mountain. Each one has its own colours, light, weather and dangers.
import { lerp, clamp, smoothstep } from './rng.js';

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

export const BIOMES = [
  { id: 'shore', name: 'Driftwood Shore', t0: 0, t1: 0.19, weather: 'clear',
    ground: 0xb08246, ground2: 0xc1a85a, rock: 0x716650, rock2: 0x544d3e,
    fog: 0xaab9b0, sky: 0xb3c1bb, fogNear: 14, fogFar: 205, sun: 0xffe6bc, sunI: 1.9, hemiSky: 0xc8dcd6, hemiGround: 0x6a8a82, hemiI: 1.3, amp: 1.6, rockAmp: 3.5, wind: 0.25 },
  { id: 'canopy', name: 'The Canopy', t0: 0.19, t1: 0.41, weather: 'rain',
    ground: 0x4aa550, ground2: 0x946a3c, rock: 0x77705e, rock2: 0x4e4a40,
    fog: 0x8fbcab, sky: 0x92bdb0, fogNear: 10, fogFar: 170, sun: 0xfff0c8, sunI: 2.0, hemiSky: 0xc6e4d2, hemiGround: 0x3a7a6a, hemiI: 1.6, amp: 6, rockAmp: 5, wind: 0.2 },
  { id: 'frost', name: 'Frostline', t0: 0.41, t1: 0.63, weather: 'blizzard',
    ground: 0xe9f3f7, ground2: 0xb7d2e2, rock: 0x5b6d80, rock2: 0x41526a,
    fog: 0xc3d7e4, sky: 0xaec9df, fogNear: 12, fogFar: 190, sun: 0xeaf1ff, sunI: 1.9, hemiSky: 0xd6e7f6, hemiGround: 0x5a7a9a, hemiI: 1.5, amp: 9, rockAmp: 8, wind: 0.6 },
  { id: 'ember', name: 'Ember Fields', t0: 0.63, t1: 0.83, weather: 'heat',
    ground: 0x3a2d36, ground2: 0x6b3f30, rock: 0x5a3c3c, rock2: 0x2b2230,
    fog: 0x6e4038, sky: 0x8c4e3e, fogNear: 22, fogFar: 200, sun: 0xffa66a, sunI: 2.2, hemiSky: 0xd89a84, hemiGround: 0x8a4a3c, hemiI: 1.45, amp: 8, rockAmp: 9, wind: 0.35 },
  { id: 'crown', name: 'The Crown', t0: 0.83, t1: 1.0, weather: 'wind',
    ground: 0xcbc2c8, ground2: 0x9b94a4, rock: 0x7b768c, rock2: 0x55506a,
    fog: 0xd3c9dc, sky: 0xb0aedc, fogNear: 14, fogFar: 215, sun: 0xffe9d8, sunI: 1.95, hemiSky: 0xe2dbee, hemiGround: 0x6a6490, hemiI: 1.25, amp: 11, rockAmp: 10, wind: 1 },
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
