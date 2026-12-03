# Project guide for Claude Code

This repo holds browser games by one student who is **not a programmer** and works on a **school Chromebook** (Intel UHD 600, 1366x768), and also a PC with an RTX 3060 Ti. Explain things in plain words, and never assume they can run commands for you.

## Games and layout

- `index.html` + `hub.js`: a very simple game hub at the site root (links to each game).
- `artforger/index.html` + `src/`: **Art Forger**, finished (v1.0.1). Multiplayer museum-heist party game. Do not change it unless asked.
- `peak/` (`index.html`, `main.js`, `scout.js`): **PEAK AI**, in progress. A first-person co-op climbing game modelled on the real game PEAK (Aggro Crab and Landfall). Goal: as close to PEAK as we can get in look, feel and animation, with our own art and code (never copy its assets).
- `docs/` is the **built site** that GitHub Pages serves. Never edit it by hand. After any change run `npm run build` and commit the result, or the live site will not update.
- `tests/` holds browser tests (see below). `PATCHNOTES.md` and `src/news.js` hold the Art Forger changelog.

## Stack

Vite static build, three.js (flat or soft Lambert shading, no shadows), PeerJS peer-to-peer networking (`src/core/room-net.js`, `src/net.js`), no backend. Merge static geometry into few draw calls (`mergeScene` in `src/core/render.js`).

## Hard requirements

- **60 fps minimum on the Chromebook.** Budget about 200 draw calls and 40k triangles on screen. Check draw calls and triangles after visual changes.
- Must run from GitHub Pages with relative paths (`base: './'` in `vite.config.js`). No server code.
- No bugs shipped: run the tests before every push.

## Quality rules for any UI or 3D model (the user insists on these)

Every choice intentional; avoid defaults. Restraint over decoration. One visual direction. Imperfect on purpose (variation, wear). Hierarchy first. Finished, no placeholders.
- UI: at most two typefaces (we use Nunito), a real type scale, a spacing scale of multiples of 4 or 8, one accent colour used sparingly, tinted neutrals (no pure black or white), full states on every control (hover, pressed, focus, disabled), subtle short motion, specific natural copy, no purple gradients, glassmorphism, neon, emoji icons or generic card grids.
- 3D: purposeful shapes (not bare primitives), bevels or recesses so edges catch light, believable wear and colour variation, varied copies, real-world scale, a clear key light with a soft fill, no pure-black shadows.
- Before delivering: would a professional believe a skilled person made it? Anything default or placeholder gets fixed. Look zoomed in and out.

## How the user wants you to work

1. **Do not build until told to.** When they give a new game idea or feature, first make or update a plan and roadmap and ask questions if needed. They have been upset when work started without a go-ahead.
2. Work one phase at a time. Finish a phase, test it, push it, then wait.
3. When you finish, always say: what changed, what was added, anything you did that they did not ask for, what is not done, and what is next.
4. Be honest about what you could not test (the real Chromebook, real hands-on feel). Never claim it feels right.

## Running and testing

```
npm install
npm run dev          # local dev server
npm run build        # writes docs/  (required before commit)
cd tests && npm install && node run-all.mjs     # browser tests; needs Chrome (set CHROME_PATH if not /usr/bin/google-chrome)
node run-all.mjs peakclimb                       # run one test
```
The tests serve `docs/` themselves, so build first. `guard` and `cans` are known to be flaky: rerun once before treating a failure as real. Tests that open pages use software rendering flags that are fine on any machine.

Useful debug URL flags for Art Forger: `?safe=1`, `?scale=0.6`, `?lobbies=1`, `?stage=0`, `?decor=0`. PEAK AI exposes `window.__peak` (player, stamina) for tests.

## PEAK AI status and plan

Done (phase 1): gray baseplate, climbable stone wall, hold mouse or E to grab, stamina with fall injury (lost max shows as an orange hatched block), a yellow scout model with procedural idle, walk, climb and fall animations, first-person hands, PEAK-style stamina bar (top-left) and item slots (bottom-right, 1-4, slot 4 is the backpack).
Known weak points: the user says it still does not feel like PEAK. First-person arms look like long poles; hands have no fingers; climbing numbers (speed, drain, fall damage) are first guesses; no sound.
Decided with the user: first-person, 1-4 players, a run ends when all alive players reach the summit, keep the map very simple (baseplate and a wall) until the core systems are done, map-building tools come after, biomes last. Roadmap order: setup, climb, items (food, weight, healing, backpack), multiplayer with ropes and revive, core polish, map building, mountain and biomes. Full plan doc: https://claude.ai/artifact/DWGefMgwrJYp4dtVp6D88C
Later backlog: Meccha Chameleon, Phasmophobia, plus several ideas in the user's notes.


## PEAK AI island (rebuilt to the real island's size)

Measured from the real game's level files and the wiki (see the research notes the user was sent): the island is a long staircase of big plateaus joined by steep faces (smooth ramps strewn with big rocks, not sheer cliffs), ending in a round volcano. In the game 1 file metre (u) = 1.6 m, so the route is about **5 km long, 0.5 to 1.1 km wide and 1.95 km tall**.
- `peak/src/layout.js` holds the shape: the height profile along the route, island width, volcano (the Kiln is the inside of the crater, the way in is a gorge), camp positions and stage fractions. `terrain.js` turns that into a 2 m height grid (about 1.4 million cells) with smooth rolling hills and smooth steep faces, lava lakes and tall rock towers on the Caldera plateau.
- The real island's steep faces are smooth ramps strewn densely with big rocks (about one per 100 m^2); those rocks are what you climb. `props.js` does this (rocks per chunk follow how steep the chunk is). The real slope mix is mostly 10-40 degrees; only about 6-12% of the ground is steeper than 55 degrees.
- Props are placed in the field guide's order, each pass with its own seed stream (`Props.buildChunk`): big landforms, rocks, biome objects, small clutter. `Terrain.validate()` checks that the summit can be reached on every map and `Terrain.manifest()` exports the map as data. Each day's macro shape varies with the seed (`layout.varyLayout`).
- You never slip below 60 degrees (`CFG.player.walkableNy`); steeper ground only slows you.
- The ground and its trees are **built in pieces around the player** (`Terrain.stream/preload`, `Props.buildChunk/dropChunk`, 80 m chunks); anything placed across the whole map at start (luggage, creatures, ropes) must call `props.reserve(x, z, r)` so trees keep off it.
- Stages: Shore, Tropics or Roots, Alpine or Mesa, Caldera, Kiln, Peak. Camps are at the top of Shore, Tropics, Alpine and Caldera, plus the crash site and the summit. No wall of mountains along the edges: the ground falls away (`Terrain.limitX`).
- **Variants and loot (map data pack, 2026-12-02).** `peak/src/variants.js` holds every biome's variants as data (Shore, Tropics, Roots, Alpine, Mesa) with the weights the pack reports (Alpine has none: picked uniformly, flagged as a placeholder). `applyDay` picks one per biome and stores the names in `terrain.day.variantNames`; props (`propMul`), creatures (`hz`) and the manifest read them. Each variant says `done:false` plus `missing` where part of the real variant cannot be built yet (lava rivers, floating islands, geysers, dynamite, tumbleweeds, chain bridges, water depth). `peak/src/loot.js` has the luggage pools gated by height and z and the rarity weights (Common 100 ... RidiculouslyRare 1) from the pack; which of our items is which rarity is our own choice. `Terrain.validate()` now also reports per stage: connected, alternate route (lane shut off), flat rest shelves, narrowest lane width. `manifest()` follows the pack's schema (segments, route graph, generation_metadata with variant names). Gloom and Citadel are now built (see below).
- **Caldera landmarks** (`peak/src/caldera.js`): the stepped temple at su 2258 (`Terrain.temple`, flattened footing; four 5.6 m tiers with gold bands, doorway slots, a four-pillar shrine and 3 crates on top) and up to 14 chains slung between neighbouring towers over lava or drops (instanced links, a row of sphere colliders you can stand on and hold). Wide colliders must be filed with `props.addBigCollider` or they are not found from the side.
- **Mesa landmarks** (`peak/src/mesa.js`, only when the Mesa is today's stage): up to 6 rock arches (Blender models `mesa_arch0/1`, climbable, shade under them), an oasis with a shallow pond, 8 palms and two capybaras (the terrain is levelled for it: `Terrain.oasis`), 4 timber mine portals on the cliff out of the canyon. `World.inShade(p)` marks ground that the sun cannot reach (the sun is the key light at a fixed direction); the Mesa's heat rises 5 times slower there.
- **No holes in models.** Every tube in `blend/build_props.py` is now closed (`frustum` caps its ends; thin leaf blades and spines are the only open ones) and pillars/spires/arches are watertight lathes or sweeps with shared vertices. After rebuilding `props.glb`, check open edges (count edges used by one triangle after merging vertices by position); only flat leaf blades, grass, ferns and hair-thin spines may be open.
- **Tree variety** (`blend/build_props.py` -> `props.glb`; colliders in `NEWCOLL`, spawn weights in `TABLES`, extra look-alike variants in `EXTRA`, all in `props.js`): palms 8, jungle trees 8, pines 8, dead trees 5; new willows (3), monstera plants (2), redwoods (3, thick fluted trunks), hollow stumps (2), winterberry trees (2), dead pines (3), joshua trees (3), acacias (2), sea-grape shrubs (2). A model not in the GLB is simply not planted.
- **Biome plants and decor** (no tree or plant may appear outside its biome: `TABLES` in `props.js` is one list per biome and the day's variant only reweights it). `Props.tally[biomeId][name]` counts what was really planted (used to check this). Ground decor, all `SMALL`, no colliders except logs and charred stumps: Shore shells + starfish, beach grass (`tuftShore`), sea-grape; Tropics flowers (`flower0/1`), mossy log, ferns; Roots glowing toadstools, mossy logs; Alpine frost grass (`tuftFrost`), snow-topped logs, winterberry; Mesa agave, bones, dry brush; Caldera and Kiln charred stumps and obsidian shards; Peak pale grass (`tuftPale`). Dry tufts are Mesa-only now.
- **Stamina:** bonus ("reserve") stamina is spent first; `Survival.effective` = bar + reserve and is what `canExert` and the tired visuals use. It does not refill on its own.
- Tests: `node run`-style scripts live in the session scratchpad (not in the repo); the repo's own browser tests are in `tests/`. After changes run the island checks and `npm run build`.

## Things that go wrong

- Forgetting `npm run build`: the live site stays old.
- Art Forger moved to `/artforger/`; the site root is the hub. Old root links to the game now show the hub.
- Z-fighting: avoid coplanar faces. Offset layers by a few millimetres and vary sizes.
- The git remote prints a "repository moved" notice on push; the push still works.

- **Gloom and Citadel (slots 4 and 5, the alternative to Caldera and Kiln; `applyDay` picks one pair per day, `d.route` and the manifest's `generation_metadata.route` say which; `?classic=1` forces Caldera and Kiln).**
  - Gloom (`peak/src/gloom.js`, `water.js makeSwampMaterial`): swamp pools you can wade through (speed x0.5, jump x0.71), purple fog on the low ground that makes you drowsy (+2.5 every 2.75 s, from the pack; `Survival` `drowsyRate`), 6 stone belltowers that clear the fog around them, a ruined hall at `Terrain.temple`, lilypads, flytraps (bite), frogs, one Big Ghost (our own design: touch adds drowsy). Fog height 16 m and belltower radius are our choices.
  - Citadel (`peak/src/citadel.js`, floors made in `terrain.js generate`): the crater wall is cut into 14 flat rings (about 55 m apart). Each floor has ONE long ramp up to the next; the ramps zigzag like stair switchbacks (`Terrain.citS`) so each ramp starts beside where the one below ends and stays clear of the gorge that cuts every ring. Traps from the pack list: rollers, maces, buzzsaws, arrow turrets (damage numbers and timings are our own). Not built: the central pillar, the rising Sleepy Gloom, more floor patterns.
  - A full climb from the crater floor to the rim at 2.6 to 6 m per 2 m step was checked on 6 seeds (`citwalk` style check in the scratchpad, not in the repo).
