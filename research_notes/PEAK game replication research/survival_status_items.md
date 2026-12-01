# PEAK survival systems, status effects, food and items

COVERAGE WARNING: WebFetch could not resolve ANY external host in this session (peak.wiki.gg, deltiasgaming.com, allthings.how, bloxodes.com, destructoid.com all returned ENOTFOUND; they must be added to the session network allowlist). Only WebSearch result summaries (snippets, paraphrased by the search tool) were available. No page was read in full, so numbers below are snippet-level and several sources conflict. A re-run with fetch access is needed for a developer-grade spec. Version context: snippets mention patch 1.40.a; no confirmed "latest as of Dec 2026" version found.

## Status effects / afflictions

### Takeaway
Status effects shrink or drain the stamina bar; Hunger, Weight and Poison reduce max stamina. Exact per-second numbers are not reliably established; sources conflict.

### Cited Findings
- Poison: from bad berries/mushrooms and Ticks; one guide says 3 poison per second over several seconds, raises Poison affliction which lowers max stamina — [search summary of PEAK status guide](https://parrot-spinach-nd46.squarespace.com/articles/peak-game-status-effects-and-debuffs-guide); a French guide instead gives 0.4 damage per second — [booster-breakerz](https://booster-breakerz.fr/peak-tous-les-effets-de-statut-expliques). CONFLICT.
- Cold: does not wear off on its own; drains stamina; fixed by heat sources, Heat Pack, Cure-All, warm food; Orange Winterberry is a cold source — [deltiasgaming](https://deltiasgaming.com/?p=281080)
- Drowsy: builds from Napberries and Energy Drinks; too much knocks you out; Energy Drink or Cure-All fixes — [deltiasgaming](https://deltiasgaming.com/?p=281080)
- Curse: Cure-All is the only listed cure; Cursed Skull clears everything but kills you — same source.
- Napberry: clears everything except Curse but fills the stamina bar with Drowsy, knocking you out for a while — same source.
- Hunger: max stamina shrinks the longer you go without eating; one guide says each hunger point removes one point of max stamina — [gamerblurb](https://gamerblurb.com/articles/peak-game-status-effects-and-debuffs-guide)
- Weight: each carried item lowers total stamina — same sources.
- Poison/injury persist until cured — same sources.
- Cure All: 3 uses, removes all negative effects including Curse, explodes if dropped or cooked — [peak.wiki.gg/Cure-All](https://peak.wiki.gg/wiki/Cure-All) (via search snippet)

### Inferences
- Bar is a segmented max-stamina model: each affliction occupies a coloured segment that subtracts from usable stamina (INFERRED; colours not retrieved).

### Gaps
- Per-effect colours, tick rates, Injury (fall damage) numbers, Hot, Spore, Thorns, Weight per-item formula: not found. Hunger growth rate: not found.

## Hunger and food

### Takeaway
Cooking is done at any open flame (campfire or plane wreck); results vary by item and by source.

### Cited Findings
- Any open flame works for cooking — [Sportskeeda](https://www.sportskeeda.com/esports/peak-how-cook-food)
- Cooking doubles hunger restored and gives Reserve Stamina; items with none raw get flat +10 when cooked, items with some get +50% — [peak.wiki.gg Cooking](https://peak.wiki.gg/wiki/Cooking) (snippet via search)
- Burning: one guide says 1 cook gives 66% hunger bonus, 2 cooks remove bonus, 3 burns and can poison — [deltiasgaming cooked vs well done](https://deltiasgaming.com/?p=277292). Another says burnt food poisons. Sources disagree on whether cooking is net positive.
- Marshmallow: -15 hunger as of patch 1.40.a (previously 20); wiki cooked bonus -15 more hunger and +10 stamina — [peak.wiki.gg Marshmallow](https://peak.wiki.gg/wiki/Marshmallow)
- Green Crispberry: poisonous raw, cooking removes poison — [allthings.how](https://allthings.how/peak-food-sources-stats-effects-and-where-they-spawn/)
- Button Shroom: small hunger restore, heals negative effects except hunger/weight, grants random new effects — same.

### Gaps
- Hunger rate over time, full food table (hunger/stamina values, spawn biomes): not retrieved.

## Items

### Takeaway
Climbing tools exist as cannons/spools; details are thin.

### Cited Findings
- Rope Cannon: rope downward, 7.5 m, range up to 48 m; Anti-Rope Cannon: rope upward, 7.25 m, 48 m, spawns only from Ancient Statues/Ancient Luggage; Rope Spool 12.5 m down; Anti-Rope Spool up; Chain Cannon fires sideways chain; Scout Cannon launches players without damage — [allthings.how deployables](https://allthings.how/peak-how-to-use-all-14-deployables/). One source says Rope Cannon goes upward (likely error).
- Piton: stamina rest point on walls; sources disagree on durability (one use vs several) — [PC Gamer](https://www.pcgamer.com/games/sim/peak-items/), [Destructoid](https://www.destructoid.com/all-items-in-peak-and-what-they-do/)
- Weights (old patch): Rope Spool 0 to 1; Anti-Rope Spool and Anti-Rope Shooter set to -1 — [SteamDB patch](https://steamdb.info/patchnotes/19179295)

### Gaps
- Flare, ice axes, lanterns, bugle, compass, binoculars, rarity, spawn tables, other weights: not retrieved.

## Inventory, badges, persistence

### Cited Findings
- Hands/base 3 slots; starting backpack 4 slots; Fanny Pack gives 2 slots, found in Luggage, cannot be worn with a Backpack — [allthings.how fanny pack](https://allthings.how/peak-fanny-pack-what-it-does-and-where-to-find-it/)
- In Ascents, dying costs your Backpack — same search result set.
- Badges: 64 badges total, reward Ascendant Medal — [allthings.how](https://allthings.how/peak-the-reward-for-unlocking-all-64-badges-ascendant-medal/); some badges span runs, others need a single expedition — [Destructoid](https://www.destructoid.com/all-peak-badges-and-how-to-get-them/)

### Gaps
- Luggage loot distribution, throwing/giving mechanics, ascent level list: not retrieved.
