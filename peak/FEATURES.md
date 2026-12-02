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

## Added in the look / menu pass
- Painted look: one post pass with depth outlines (arms and silhouettes), teal shadows, vignette, paper grain; smooth rounded props with painted grain;
  palette retuned to the reference screenshots; moss on rocks; procedural painted clouds.
- 3D signboard main menu (hover and click), rough title, daily-seed countdown tag, note, join-by-code dialog, accolades strip.
- Quality ladder protects resolution: it sheds shadows, view distance and the painted pass before it ever lowers the pixel ratio.
- Audit: zero prop overlaps (3,100 colliders, 3 seeds), crates/items/lava never spawn inside trees or rocks, HUD overlap-free at 9 window sizes,
  6.5 minute random-input fuzz with no NaN, no falling through the ground, no exceptions.

## Added in the co-op pass
- Multiplayer over PeerJS (browser to browser): host makes a 4-letter room code, up to 4 players, join by code or shared link (?join=CODE),
  full-room rejection, leave detection and heartbeat. Tested with 4 real browser pages and a local PeerJS server (18 checks).
- Shared world: crate contents are decided by seed + crate number so everyone sees the same loot; pickups, drops, fires, ropes, pitons, the summit win
  and revive are relayed to everyone.
- Teammate avatars (own design: round head, big ringed eyes, thick limbs) with smoothed movement and procedural poses; revive a passed-out
  teammate by holding a bandage or first aid kit and pressing E.
- Airport lobby: terminal hall, patterned carpet, hanging gate signs, departure board, invite kiosk (shows the code and the members, copy-link
  panel) and a boarding gate; the host boards everyone.

## Added in the look / UI / physics pass
- Look: stacked boulder towers (climbable, moss or snow on top), tall dry grass, broad-leaf jungle plants, more haze; airport with a glass roof on
  white steel trusses, bigger tiles, bushier palms.
- UI behaviour: progress ring around the crosshair while using an item, stamina bar shakes when you try to act while exhausted, affliction icons pop
  when you take a hit, pressing a slot number again puts the item away.
- Physics: loose items bounce, slide and roll downhill, knock off trees and rocks, tumble as they roll and settle on gentle ground (with thud sounds);
  ropes are simulated chains that drape over rock, sway, take your weight, swing when you pump A / D, and keep your swing speed when you let go.
  Tested: 11 checks (bounce, rest height, slope slide, rope grab, 2.9 m swing, release momentum, ring, put-away, shake, pop).

## Restyle, step 1 of 6: shading, lighting, grading (done)
- Shared 3-band toon ramp (warm lit / mid / cool blue-violet shadow, soft edges) on terrain, props, items, avatars, arms; no black shadows.
- Heavy outlines removed (faint silhouette line only); halftone nearly off; bloom ONLY on emissive things (flames, lava drawn brighter than white).
- Soft shadow map; flat cartoon clouds with a cool underside; shore palette re-derived from colours measured in the reference screenshots;
  Ember Fields palette and its fog wall fixed; big boulder stacks keep clear of camps.

## Restyle, step 2 of 6: font, HUD, stamina bar (done)
- Darumadrop One (bundled, offline) for all HUD, menu, prompt and 3D sign text; ailment colours set (injury red, hunger yellow, poison purple,
  cold ice-blue, heat orange, weight grey-brown); stamina bar pulses when nearly empty, reserve bar outline flashes when low;
  sticker-style accolade badges with bouncy hover, pressed-in buttons.

## Restyle, step 3 of 6: scouts (done, our own design)
- Faces change with state: strained (out of breath), drowsy, sick (green), screaming (falling), eyes closed (passed out); badge sash with a disc per
  badge earned; squash and spring-back on landing; countdown over a passed-out teammate; two special characters (a skeletal scoutmaster and a plush
  mascot) standing in the airport lobby. The supplied PEAK character model was NOT used.
- Filter: aerial perspective (far things soften and fade to the stage's haze colour), lifted blacks.

## Restyle, steps still to do (see chat)
- (3 done above) 3: scout faces by state, badge sash, squash/stretch, Meyers and Bing Bong;
  4: Roots, Mesa, Gloom, Kiln, Citadel, urchins, spiders, arrow traps, rising fog + palettes (needs reference screenshots);
  5: frost / poison / drowsy / heat screen effects and flat-shape particles; 6: polish.

## Not started (be honest about these)
- Voice chat, pulling a teammate up a ledge, carrying, ghosts / spectating, and host migration (if the host leaves, the game ends).
- The lobby and the mountain still need a closer art match to the reference photos (see UI_REPORT.md).
- Third-person character (redo in progress queue), customisation / passport, emotes, other animations (reach, wave, point, celebrate).
- Wildlife / enemies (bees, snakes...), geysers, falling rocks, random environmental events.
- Keybind remapping UI, graphics presets beyond shadows, gamepad, touch.
- Full ragdoll bodies (downed teammates fall over with a pose, not a simulated ragdoll); the player sees only their own arms.
- PEAK's exact physics numbers: not verified against footage (needs video clips; see chat).
- Cosmetic unlocks, daily challenges, collectibles beyond badges.
- Measured GPU frame times on real hardware.
