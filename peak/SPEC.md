# PEAK: technical specification (single-player build)

This game is an original browser game inspired by the co-op climbing game PEAK (Aggro Crab / Landfall, 2025). Nothing here is
copied from it: names, art, layouts, items and sounds are our own. This file separates what was **observed about PEAK** (with its
source quality) from what we **decided** for our own game.

## 1. Observed about PEAK (secondhand; see `reports/PEAK game replication research.md`)

Sourced from web-search summaries only. The primary pages (wiki, Steam, GDC) could not be fetched in the build environment.

| Area | Observation | Confidence |
|---|---|---|
| Premise | 1-4 player co-op climb, a new island each day, stamina is the central limit | high |
| Stamina | The bar is also health: afflictions (injury, hunger, cold, poison, weight...) take coloured bites out of its maximum; a yellow reserve bar is spent after normal stamina | medium |
| Costs | Sprint ~5/s, jump 5, sprint-jump 15, regen ~20/s after ~1 s (scale conflicts with other sources) | low |
| Climbing | Any steep surface can be grabbed; running dry makes you slide and fall; a lunge re-grabs the wall | medium |
| Falls | Fall damage injures (lowers max stamina); a patch fixed spam-climb fall bugs | medium |
| Structure | Shore first, summit last, four rotating stages between; a campfire at each stage end clears a fog wall | medium |
| Co-op | 4-player lobbies by room code; downed players have a ~60 s timer, then become ghosts; carrying, statues and effigies revive | medium |
| View | First person | medium |

## 2. Decisions for our game (not claims about PEAK)

- **Stages**: Driftwood Shore, The Canopy, Frostline, Ember Fields, The Crown. Each has its own palette, fog, weather and hazard.
- **Mountain**: a 240 x 1000 m height grid, ~330 m of climb. Cliffs are terraces (wall, ledge, wall) so every climb has a rest.
  Some stretches of each cliff are lower: easier routes. Camps are flattened clearings at each stage end.
- **Daily seed**: UTC date string, hashed. `?seed=anything` overrides. Same seed, same mountain, byte for byte.
- **Stamina** (all in `src/config.js`): 100 max; sprint 7/s, jump 6, climb move 8.5/s, hang 2.6/s, lunge 14; regen 26/s after 0.85 s.
  One full bar is about 17 m of wall.
- **Afflictions**: injury (falls, thorns, lava), hunger (0.11 %/s), cold (blizzard, wind; only a fire or warm stone removes it),
  heat (lava, Ember Fields), poison (bad berries, thorns), drowsy (energy drink crash), weight (carried items).
  Total >= 100 % of the bar means passing out.
- **Falls**: safe up to 5.5 m; beyond that 4.4 % injury per metre; beyond 10.5 m you also tumble.
- **Collision**: three spheres against the real terrain triangles (closest-point), props as capsules/spheres. The same query
  drives grabbing, so every visible surface is a surface you can hold.
- **Rendering**: terrain in 40 m chunks with three levels of detail and edge skirts; props merged per chunk (big and small
  split); triplanar grain in the shader; baked ambient occlusion in vertex colour; one sun with a shadow that follows you.
- **Audio**: all synthesised with Web Audio; no files.

## 3. Verification

The test harness is not committed (it drove the real game loop in headless Chromium). The 29 checks run at the last build
covered walking, jumping, slopes, climbing, exhaustion, lunge, mantling, pitons, ropes, falls, items, cooking, fog walls,
weather, lava, passing out and respawn. Software GL is not a GPU: frame times were not measured, only draw calls and triangles.
