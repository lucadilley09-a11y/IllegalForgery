// Five stages of the mountain. Each one has its own colours, light, weather and dangers.
import { lerp, clamp, smoothstep } from './rng.js';
import { STAGE_T } from './layout.js';
import { pickDay, VARIANT_KEY } from './variants.js';

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

export const BIOMES = [
  { id: 'shore', name: 'Driftwood Shore', t0: STAGE_T.shore[0], t1: STAGE_T.shore[1], weather: 'clear',
    ground: 0xb08246, ground2: 0xc1a85a, rock: 0x716650, rock2: 0x544d3e,
    fog: 0xaab9b0, sky: 0xb3c1bb, fogNear: 14, fogFar: 205, sun: 0xffe6bc, sunI: 1.9, hemiSky: 0xc8dcd6, hemiGround: 0x6a8a82, hemiI: 1.3, amp: 1.6, rockAmp: 3.5, wind: 0.25 },
  { id: 'canopy', name: 'The Canopy', t0: STAGE_T.jungle[0], t1: STAGE_T.jungle[1], weather: 'rain',
    ground: 0x4aa550, ground2: 0x946a3c, rock: 0x77705e, rock2: 0x4e4a40,
    fog: 0x8fbcab, sky: 0x92bdb0, fogNear: 10, fogFar: 170, sun: 0xfff0c8, sunI: 2.0, hemiSky: 0xc6e4d2, hemiGround: 0x3a7a6a, hemiI: 1.6, amp: 6, rockAmp: 5, wind: 0.2 },
  { id: 'frost', name: 'Frostline', t0: STAGE_T.cold[0], t1: STAGE_T.cold[1], weather: 'blizzard',
    ground: 0xf1e8ee, ground2: 0xc6d4da, rock: 0x6b8d92, rock2: 0x4a6870,
    fog: 0xe3d6d2, sky: 0xd8ccd4, fogNear: 12, fogFar: 190, sun: 0xffe3d2, sunI: 1.9, hemiSky: 0xf0dcdc, hemiGround: 0x8a90a6, hemiI: 1.5, amp: 9, rockAmp: 8, wind: 0.6 },
  { id: 'ember', name: 'The Caldera', t0: STAGE_T.caldera[0], t1: STAGE_T.caldera[1], weather: 'heat',
    ground: 0x3a2d36, ground2: 0x6b3f30, rock: 0x5a3c3c, rock2: 0x2b2230,
    fog: 0x6e4038, sky: 0x8c4e3e, fogNear: 22, fogFar: 200, sun: 0xffa66a, sunI: 2.2, hemiSky: 0xd89a84, hemiGround: 0x8a4a3c, hemiI: 1.45, amp: 8, rockAmp: 9, wind: 0.35 },
  { id: 'kiln', name: 'The Kiln', t0: STAGE_T.kiln[0], t1: STAGE_T.kiln[1], weather: 'heat',
    ground: 0x26211f, ground2: 0x5a2a1e, rock: 0x302d36, rock2: 0x16141a,
    fog: 0x6a2a18, sky: 0x7a3018, fogNear: 10, fogFar: 140, sun: 0xff8a46, sunI: 1.9, hemiSky: 0xe0804a, hemiGround: 0x7a2c1a, hemiI: 1.55, amp: 7, rockAmp: 11, wind: 0.12 },
  { id: 'crown', name: 'The Peak', t0: STAGE_T.peak[0], t1: STAGE_T.peak[1], weather: 'wind',
    ground: 0xcbc2c8, ground2: 0x9b94a4, rock: 0x7b768c, rock2: 0x55506a,
    fog: 0xd3c9dc, sky: 0xb0aedc, fogNear: 14, fogFar: 215, sun: 0xffe9d8, sunI: 1.95, hemiSky: 0xe2dbee, hemiGround: 0x6a6490, hemiI: 1.25, amp: 11, rockAmp: 10, wind: 1 },
];
// ---- daily variants (like the real game, where each day picks one biome for some of the six stages) ------------------------------------------------------------------
// The second stage is the Tropics or the Roots; the third is the Alpine or the Mesa. Which one is decided by the day's seed (see applyDay).
const ROOTS = { id: 'roots', name: 'The Roots', weather: 'mist',
  ground: 0x5b4b34, ground2: 0x3f6a3f, rock: 0x5c5246, rock2: 0x3c352e,
  fog: 0x587a68, sky: 0x6a8d84, fogNear: 6, fogFar: 120, sun: 0xd8f0c8, sunI: 1.25, hemiSky: 0x9fc9b4, hemiGround: 0x2f4f44, hemiI: 1.15, amp: 4.5, rockAmp: 7, wind: 0.12 };
const MESA = { id: 'mesa', name: 'The Mesa', weather: 'heat',
  ground: 0xd88f4e, ground2: 0xb85f38, rock: 0xb35f3c, rock2: 0x7e3f2c,
  fog: 0xe9c79c, sky: 0xf0cf9e, fogNear: 30, fogFar: 260, sun: 0xfff0d0, sunI: 2.5, hemiSky: 0xf4dcb4, hemiGround: 0xa86a48, hemiI: 1.5, amp: 5, rockAmp: 11, wind: 0.3 };
// The last two stages come as a pair: Caldera then the Kiln, or the Gloom then the Citadel (the data pack: Gloom is only ever followed by the Citadel).
const GLOOM = { id: 'gloom', name: 'The Gloom', weather: 'mist',
  ground: 0x4d4c3f, ground2: 0x3a4a3e, rock: 0x4f4d5e, rock2: 0x33313f,
  fog: 0x6f5489, sky: 0x7d6296, fogNear: 4, fogFar: 78, sun: 0xd6c2ec, sunI: 1.15, hemiSky: 0xb7a0d6, hemiGround: 0x3b3056, hemiI: 1.15, amp: 2.2, rockAmp: 6, wind: 0.1 };
const CITADEL = { id: 'citadel', name: 'The Citadel', weather: 'mist',
  ground: 0x76726c, ground2: 0x55515a, rock: 0x857e72, rock2: 0x544e48,
  fog: 0x5d4d6c, sky: 0x66587a, fogNear: 8, fogFar: 125, sun: 0xf0d6a8, sunI: 1.5, hemiSky: 0xc9b6d0, hemiGround: 0x5a4a62, hemiI: 1.3, amp: 3, rockAmp: 9, wind: 0.08 };
const SLOTS = [null, BIOMES[1], BIOMES[2], BIOMES[3], BIOMES[4]], ALT = [null, ROOTS, MESA, GLOOM, CITADEL];
// the stage's range (t0, t1) always stays the slot's own, whichever biome is in it
for (const [v, slot] of [[ROOTS, 1], [MESA, 2], [GLOOM, 3], [CITADEL, 4]]) { v.t0 = BIOMES[slot].t0; v.t1 = BIOMES[slot].t1; }
export function dayPick(seed) {
  // ?classic=1 keeps the Tropics and the Alpine (the tests use it)
  if (typeof location !== 'undefined' && /[?&]classic=1/.test(location.search)) return { roots: false, mesa: false, gloom: false };
  const h = Math.imul(seed ^ 0x9e3779b9, 2654435761) >>> 0; return { roots: !!((h >>> 7) & 1), mesa: !!((h >>> 15) & 1), gloom: !!((h >>> 11) & 1) }; }
// The beach of the Shore comes in variants too (weights from the real game: default 100, red 40, blue 20, snake 20, black sand 10, jelly hell 10)
const SHORE0 = { ground: BIOMES[0].ground, ground2: BIOMES[0].ground2, rock: BIOMES[0].rock, rock2: BIOMES[0].rock2 };
export function applyDay(seed) {
  const d = dayPick(seed); BIOMES[1] = d.roots ? ALT[1] : SLOTS[1]; BIOMES[2] = d.mesa ? ALT[2] : SLOTS[2]; BIOMES[3] = d.gloom ? ALT[3] : SLOTS[3]; BIOMES[4] = d.gloom ? ALT[4] : SLOTS[4]; d.route = d.gloom ? 'Gloom, Citadel' : 'Caldera, Kiln';
  const plain = typeof location !== 'undefined' && /[?&]classic=1/.test(location.search);
  const all = pickDay(seed, plain), vs = (bi) => all[VARIANT_KEY[BIOMES[bi].id]];       // the variant of whichever biome is in slot bi today
  d.variants = [vs(0), vs(1), vs(2), null, null, null];
  const v = d.variants[0]; Object.assign(BIOMES[0], SHORE0, v.paint || {}); for (const k of ['ground', 'ground2', 'rock', 'rock2']) BIOMES[0][k + 'F'] = hex(BIOMES[0][k]);
  d.beach = v.n === 'Default' ? 'default' : v.n === 'Red Beach' ? 'red' : v.n === 'Blue Beach' ? 'blue' : v.n === 'Snake Beach' ? 'snake' : v.n === 'Black Sand' ? 'black' : 'jelly';
  d.variantNames = d.variants.map((x, i) => (x ? { slot: i + 1, biome: BIOMES[i].name, variant: x.n, weight: x.w, implemented: x.done !== false, missing: x.missing || null } : null)).filter(Boolean);
  return d;
}
for (const b of [ROOTS, MESA, GLOOM, CITADEL]) for (const k of ['ground', 'ground2', 'rock', 'rock2', 'fog', 'sky', 'sun', 'hemiSky', 'hemiGround']) b[k + 'F'] = hex(b[k]);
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
