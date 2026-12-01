# PEAK: feature status

Legend: **done and tested in the running game** / *built, not play-tested* / not started.

## Done and tested
- Procedural mountain from a daily seed; five stages with their own colours, fog, light and weather; flattened camps.
- First-person movement: walk, run, crouch, jump, slopes, sliding on steep ground, fall tracking, landing, tumbling.
- Climbing: grab any steep surface (rock or tree), climb up/down/sideways, hang still, lunge, mantle over ledges, ropes, pitons,
  grip loss when exhausted, one-sided hold distance so corners and bumps are rounded.
- Stamina bar with coloured affliction bites, reserve stamina, exhaustion, weight, hunger, cold, heat, poison, drowsy, injury.
- Passing out (60 s timer), waking at the last camp.
- Items with models, icons, descriptions and working effects: 5 foods (cooking changes them), spark drink, bandage, first aid kit,
  antidote, warm stone, rope spool, piton, summit flare, backpack. Luggage that opens, loose items, pickup, drop, swap, backpack slots.
- Campfires (light, cook, checkpoint), fog walls that open when the stage fire is lit, summit beacon and ending.
- Hazards: thorn bushes, lava pools, blizzards, rain (slippery), gusts.
- First-person arms with two-bone IK, hands pinned to real wall points and taking turns.
- HUD, start/pause/passed-out/win screens, settings (sensitivity, FOV, volumes, shadows, invert), 16 persistent badges.
- Procedural audio: surface footsteps, grab/lunge/handhold, wind, rain, fire crackle, breathing, a sparse score.
- Core feel (this pass): climb speed eases in/out, diagonal not faster, grip slip (slide ~1 s when stamina hits zero, then fall), directional lunge,
  injury raises all stamina costs 1.24x at 60 % injury, no stamina recovery while falling, landing recovery + camera dip, jump buffer, tired-arm shake.
- Performance: terrain LOD with skirts, distance culling, merged props, shadow map reused between refreshes, static matrices frozen,
  adaptive quality ladder (resolution, shadows, view distance). Normal frame ~130-200 draw calls, 170-210k tris, 0.17 ms of game logic.

## Not started (be honest about these)
- **Multiplayer / co-op** (lobbies, sync, helping teammates, voice). Largest missing piece.
- Third-person character, customisation, emotes, other animations (reach, wave, point, celebrate).
- Wildlife / enemies (bees, snakes...), geysers, falling rocks, random environmental events.
- Keybind remapping UI, graphics presets beyond shadows, gamepad, touch.
- Ragdoll bodies; the player is not visible to themselves except the arms.
- Cosmetic unlocks, daily challenges, collectibles beyond badges.
- Measured GPU frame times on real hardware.
