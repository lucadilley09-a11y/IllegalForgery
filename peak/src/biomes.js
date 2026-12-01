// Five stages of the mountain. Each one has its own colours, light, weather and dangers.
import { lerp, clamp, smoothstep } from './rng.js';

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

export const BIOMES = [
  { id: 'shore', name: 'Driftwood Shore', t0: 0, t1: 0.19, weather: 'clear',
    ground: 0xcdb882, ground2: 0x9db062, rock: 0x8f877b, rock2: 0x6f685e,
    fog: 0xbfe0ee, sky: 0x86c6ee, fogNear: 70, fogFar: 360, sun: 0xfff0d0, sunI: 2.1, hemiSky: 0xcfe6f2, hemiGround: 0xa09070, hemiI: 1.15, amp: 1.6, rockAmp: 3.5, wind: 0.25 },
  { id: 'canopy', name: 'The Canopy', t0: 0.19, t1: 0.41, weather: 'rain',
    ground: 0x3f6b2e, ground2: 0x6a5a38, rock: 0x6c7560, rock2: 0x4d5646,
    fog: 0x9cc0ab, sky: 0x8fb9a4, fogNear: 28, fogFar: 230, sun: 0xf3f0c8, sunI: 1.5, hemiSky: 0xb6d8c0, hemiGround: 0x4a5a38, hemiI: 1.1, amp: 6, rockAmp: 5, wind: 0.2 },
  { id: 'frost', name: 'Frostline', t0: 0.41, t1: 0.63, weather: 'blizzard',
    ground: 0xeaf0f6, ground2: 0xc2d2e0, rock: 0x7d8794, rock2: 0x5a6472,
    fog: 0xcfdbe6, sky: 0xaec7dd, fogNear: 30, fogFar: 260, sun: 0xe8f0ff, sunI: 1.7, hemiSky: 0xdbe8f5, hemiGround: 0x8f9fb2, hemiI: 1.25, amp: 9, rockAmp: 8, wind: 0.6 },
  { id: 'ember', name: 'Ember Fields', t0: 0.63, t1: 0.83, weather: 'heat',
    ground: 0x2d2827, ground2: 0x4a3a30, rock: 0x4d3830, rock2: 0x2c211e,
    fog: 0x6c3d36, sky: 0x8a4b3c, fogNear: 30, fogFar: 250, sun: 0xffb27a, sunI: 1.8, hemiSky: 0xd89c80, hemiGround: 0x4a2a22, hemiI: 1.0, amp: 8, rockAmp: 9, wind: 0.35 },
  { id: 'crown', name: 'The Crown', t0: 0.83, t1: 1.0, weather: 'wind',
    ground: 0xb7b2b8, ground2: 0x908a94, rock: 0x7b7682, rock2: 0x58535f,
    fog: 0xd8cfdc, sky: 0x9b9bd0, fogNear: 40, fogFar: 300, sun: 0xffe9d8, sunI: 1.9, hemiSky: 0xe2dbee, hemiGround: 0x8a8498, hemiI: 1.2, amp: 11, rockAmp: 10, wind: 1 },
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
