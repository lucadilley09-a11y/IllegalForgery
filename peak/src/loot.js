// What luggage can hold, from the map data pack (file 04): luggage picks its item pool by height and distance along the island,
// and the item inside by rarity weight. The gates and the rarity weights are the game's reported numbers (Unity metres, as in the file);
// the item lists and which of our items is "Common" or "Epic" are our own choices (calibration: tuned_by_design).
import { SC, suOfZ } from './layout.js';

export const RARITY = { Common: 100, Uncommon: 50, Rare: 30, Epic: 20, Legendary: 15, Mythic: 5, RidiculouslyRare: 1 };
export const ITEM_RARITY = { trailberry: 'Common', bandage: 'Common', marshmallow: 'Common', sunfruit: 'Uncommon', sourberry: 'Uncommon', glowcap: 'Uncommon', sparkdrink: 'Uncommon', antidote: 'Uncommon', piton: 'Uncommon', warmstone: 'Rare', rope: 'Rare', medkit: 'Epic' };
// the height-based pools: biomeRequirement (our biome ids), minimumHeight, minimumZ, pool (from "HideAndDontSave/LuggageSmall.Spawner.heightBasedSpawnPools")
export const HEIGHT_POOLS = [
  { biome: null, slot: 0, minH: 0, minZ: -1000, pool: 'LuggageBeach' },
  { biome: 'canopy', slot: 1, minH: 200, minZ: 100, pool: 'LuggageJungle' }, { biome: 'roots', slot: 1, minH: 200, minZ: 100, pool: 'LuggageRoots' },
  { biome: 'frost', slot: 2, minH: 470, minZ: 550, pool: 'LuggageTundra' }, { biome: 'mesa', slot: 2, minH: 470, minZ: 550, pool: 'LuggageMesa' },
  { biome: 'ember', slot: 3, minH: 740, minZ: 1300, pool: 'LuggageCaldera' }, { biome: 'gloom', slot: 3, minH: 740, minZ: 1300, pool: 'LuggageCaldera' }, { biome: 'citadel', slot: 3, minH: 740, minZ: 1300, pool: 'LuggageCaldera' }, { biome: 'kiln', slot: 3, minH: 740, minZ: 1300, pool: 'LuggageCaldera' }, { biome: 'crown', slot: 3, minH: 740, minZ: 1300, pool: 'LuggageCaldera' },
];
export const POOL_ITEMS = {
  LuggageBeach: ['trailberry', 'sunfruit', 'marshmallow', 'bandage', 'sparkdrink', 'rope'],
  LuggageJungle: ['trailberry', 'sourberry', 'sunfruit', 'glowcap', 'bandage', 'rope', 'piton', 'antidote'],
  LuggageRoots: ['trailberry', 'sourberry', 'glowcap', 'bandage', 'rope', 'piton', 'antidote', 'sparkdrink'],
  LuggageTundra: ['marshmallow', 'warmstone', 'sparkdrink', 'bandage', 'piton', 'rope', 'antidote', 'sunfruit'],
  LuggageMesa: ['sunfruit', 'sparkdrink', 'bandage', 'piton', 'rope', 'antidote', 'marshmallow'],
  LuggageCaldera: ['sunfruit', 'medkit', 'antidote', 'warmstone', 'rope', 'piton', 'sparkdrink', 'marshmallow', 'bandage'],
};
// The route position the pack's z gates are measured on: the real island runs from z = -474 at the start of the beach, so z = su - 474.
export const zUnity = (z) => suOfZ(z) - 474;

// The pool a piece of luggage uses: its biome's pool, unless it is too low or too early for that pool, then the pool of the stage before.
export function poolFor(biomeId, y, z) {
  const hU = y / SC, zU = zUnity(z); let rec = HEIGHT_POOLS.find((r) => r.biome === biomeId) || HEIGHT_POOLS[0];
  while (rec.slot > 0 && (hU < rec.minH || zU < rec.minZ)) { const prev = rec.slot - 1; rec = HEIGHT_POOLS.find((r) => r.slot === prev) || HEIGHT_POOLS[0]; }
  return rec.pool;
}
// One item from a pool, weighted by rarity
export function rollItem(rnd, pool) {
  const ids = POOL_ITEMS[pool] || POOL_ITEMS.LuggageBeach; const ws = ids.map((id) => RARITY[ITEM_RARITY[id] || 'Common']); let r = rnd() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ids.length; i++) if ((r -= ws[i]) <= 0) return ids[i]; return ids[0];
}
