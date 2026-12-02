// Biome variants as data (from the map data pack, files 02 and 03). Each variant is a small override object:
//   w        relative selection weight, exactly as the community game-data pages report it (null = the sources gave none)
//   mul      prop weight multipliers by prop name or prefix ('*' = every plant of that biome); 0 means "none of these" (an absence rule)
//   dens     multiplier on how many props the biome gets overall
//   haz      multipliers on living hazards (jelly, urchin, bush, hive, scorpion)
//   half     'a' = the first half of the stage only, 'b' = the second half only (e.g. Clearcut only clears the approach)
//   done     false when the real variant has a part we cannot build yet (the part that is missing is named in `missing`)
// Nothing here is invented: where the pack gives no weight the pick is uniform and says so (`weightStatus`).
export const VARIANTS = {
  shore: [
    { n: 'Default', w: 100 },
    { n: 'Red Beach', w: 40, paint: { ground: 0xc4694a, ground2: 0xd98a5e, rock: 0x7a4a40, rock2: 0x573630 } },
    { n: 'Blue Beach', w: 20, paint: { ground: 0x9bafb8, ground2: 0xb3c4ca, rock: 0x5c6a78, rock2: 0x434f5c } },
    { n: 'Snake Beach', w: 20, mul: { 'stack_': 2.6, 'spire_': 2.6 } },
    { n: 'Black Sand', w: 10, paint: { ground: 0x2c2c31, ground2: 0x3c3c43, rock: 0x2e2d33, rock2: 0x1f1e24 }, haz: { urchin: 2.2 }, done: false, missing: 'bridges replaced by chains (our Shore has no bridges yet)' },
    { n: 'Jelly Hell', w: 10, haz: { jelly: 2.6 } },
  ],
  tropics: [
    { n: 'Default', w: 100 },
    { n: 'Bombs', w: 20, haz: { bush: 2.4 }, mul: { thorn: 0 }, done: false, missing: 'yellow-hued leaves' },
    { n: 'Pillars', w: 20, mul: { 'stack_': 2.4, 'spire_': 2.4 }, done: false, missing: 'extra fireflies' },
    { n: 'Lava', w: 20, done: false, missing: 'lava rivers (a river cannot be cut into our height grid yet)' },
    { n: 'Thorny', w: 20, mul: { jungle: 0, thorn: 3.2 }, done: false, missing: 'giant thorny ivy (only the thorn bushes and the missing big trees are built)' },
    { n: 'Ivy', w: 10, haz: { bush: 0 }, mul: { thorn: 2.4 }, done: false, missing: 'purple vegetation and poison spore bombs' },
    { n: 'Sky Jungle', w: 10, mul: { 'stack_': 1.8, 'spire_': 1.8, jungle: 0.5 }, done: false, missing: 'floating islands joined by giant ivy (a height grid cannot float)' },
  ],
  roots: [
    { n: 'Default', w: 100 },
    { n: 'Cave Mania', w: 10, mul: { 'stack_': 2.6, rootArch: 2.4, 'rock_': 1.6 }, done: false, missing: 'real caves' },
    { n: 'Clearcut', w: 25, half: 'a', mul: { twisted: 0, rootArch: 0.3, mushroom: 3 }, done: false, missing: 'evil bouncy mushrooms' },
    { n: 'Deep Water', w: 25, mul: { twisted: 0.6 }, done: false, missing: 'deeper red water, more waterfalls, spore water' },
    { n: 'Deep Woods', w: 25, dens: 1.6, mul: { twisted: 1.5 } },
  ],
  alpine: [
    { n: 'Default', w: null },
    { n: 'Lava', w: null, done: false, missing: 'lava waterfalls and tubes' },
    { n: 'Spiky', w: null, mul: { 'stack_': 2.2, ice: 2.4 }, done: false, missing: 'giant spikes (only more tall rocks and ice rocks)' },
    { n: 'Geyser Hell', w: null, done: false, missing: 'geysers (the game has none yet)' },
  ],
  mesa: [
    { n: 'No Variant', w: 10 },
    { n: 'Cactus Forest', w: 5, half: 'a', mul: { cactus: 2.4 } },
    { n: 'Cactus Hell', w: 5, half: 'b', mul: { cactus: 2.6 } },
    { n: 'Dynamite Hell', w: 5, done: false, missing: 'dynamite (the game has none yet)' },
    { n: 'Scorpions Hell', w: 5, haz: { scorpion: 2.5 } },
    { n: 'Tumbler Hell', w: 3, done: false, missing: 'tumbleweeds (the game has none yet)' },
  ],
};
// the stage a variant list belongs to, by the biome id used elsewhere ('canopy' is the Tropics, 'frost' the Alpine)
export const VARIANT_KEY = { shore: 'shore', canopy: 'tropics', roots: 'roots', frost: 'alpine', mesa: 'mesa' };
export const WEIGHT_STATUS = { alpine: 'no weights in the sources: picked uniformly (placeholder)' };

// Weighted pick; a list with no weights is picked uniformly. `r` is a number in [0, 1).
export function pickVariant(key, r) {
  const list = VARIANTS[key]; const ws = list.map((v) => (v.w == null ? 1 : v.w)); let x = r * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) { if ((x -= ws[i]) < 0) return list[i]; }
  return list[0];
}
const hash = (seed, salt) => (Math.imul(seed ^ salt, 2246822519) >>> 0) / 4294967296;

// The day's variants: one for every biome that can appear on this island. `slots` says which of the choosable biomes are in.
export function pickDay(seed, plain) {
  const out = {}; for (const key of Object.keys(VARIANTS)) out[key] = plain ? VARIANTS[key][0] : pickVariant(key, hash(seed, 0x51ed27 + key.length * 977 + key.charCodeAt(0) * 31));
  return out;
}
// the multiplier a variant puts on one prop name, given how far through the stage the chunk is (f in 0..1)
export function propMul(v, name, f) {
  if (!v || !v.mul) return 1;
  if (v.half === 'a' && f > 0.5) return 1; if (v.half === 'b' && f < 0.5) return 1;
  let m = 1; for (const k in v.mul) if (name === k || (k.endsWith('_') ? name.startsWith(k) : name.startsWith(k))) m *= v.mul[k]; return m;
}
