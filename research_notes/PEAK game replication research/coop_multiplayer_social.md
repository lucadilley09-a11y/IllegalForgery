# PEAK co-op multiplayer and social mechanics

Research limits: WebFetch could not resolve any host (peak.wiki.gg, pcgamer.com, pcgamesn.com, gamesradar.com, twistedvoxel.com, bo3.gg, noisypixel.net all failed with ENOTFOUND, so those domains are not in the session's allowed network list). Everything below comes from WebSearch result summaries only, with no full pages read. Many sources are low-authority guide sites. Treat all items as SOURCED-from-snippet unless marked otherwise, and verify against peak.wiki.gg before relying on exact numbers.

## Lobby/session flow

### Takeaway
Lobbies hold 4 players (host plus 3), are friends-only (no public matchmaking), joined by Steam invite or room code, and crossplay across PC/PS5/Xbox/Switch 2 arrived on 22 Oct 2026. Room codes were lengthened in patch 3.1.0 (9 Nov 2026).

### Cited Findings
- Lobby cap is 4 players including host; no public random matchmaking; same cap on mixed platforms — [clip.dor.gg lobby limit](https://clip.dor.gg/en/blog/peak-max-players-lobby-limit) (low-authority; the search summary said it found no official statement of the cap)
- Reviews also say up to four players online — [Final Weapon](https://finalweapon.net/2025/07/09/peak-review-pc-steam/)
- Host finds the room code in the lobby pause menu; friends enter it under JOIN GAME on the main menu; Steam invites also work — [casualgameguides](https://casualgameguides.com/walkthroughs/peak/join-friends-room-code), [peak-game.wiki room codes](https://peak-game.wiki/room-codes/)
- Console launch with crossplay: 22 Oct 2026 (PS5, Xbox Series X|S, Switch 2); no crossplay toggle; mods unsupported in crossplay lobbies — [pcgaming.io patch 3.0.0](https://pcgaming.io/en-us/blog/peak-crossplay-console-launch-patch-3-0-0), [clip.dor.gg crossplay](https://clip.dor.gg/en/blog/peak-crossplay-console)
- Patch 3.1.0 (9 Nov 2026) lengthened room codes for safety; Lobby Mode can be set to Invite Only; streamers can hide the code — [twistedvoxel 3.1.0 headline via search](https://twistedvoxel.com/peak-update-3-1-0-patch-notes/), [clip.dor.gg](https://clip.dor.gg/en/blog/peak-max-players-lobby-limit)
- Crossplay update grew install size via 208 maps in permanent rotation (devs explained) — [GamesRadar](https://www.gamesradar.com/games/co-op/peak-devs-explain-why-the-viral-co-op-games-size-tripled-with-new-console-ports-instead-of-the-same-30-daily-maps-rotating-forever-you-get-208-maps/) (headline only)
- A "Final Ascent" update adding Gloom and The Citadel biomes was announced Aug 2026; winter update 1.50.a added snowy biomes and snowball fights — [Noisy Pixel](https://noisypixel.net/peak-final-update-gloom-citadel-cross-platform/), [Nerdschalk](https://nerdschalk.com/peak-winter-update-1-50-a-brings-snowy-biomes-snowball-fights-and-a-holiday-slowdown/) (headlines only)
- Solo is possible but reviewers find it far less fun — [Final Weapon](https://finalweapon.net/2025/07/09/peak-review-pc-steam/)

### Inferences
- Host model, mid-run joining, and ready-up are not documented in what I found. Room-code join suggests a Photon-style room with a master client (INFERRED).
- For a browser clone: room code plus 4-slot room is the core; a long random code is a reasonable safety choice.

### Gaps
- Ready-up, airport/start sequence, mid-run join, host migration: no source found.
- Whether any patch raised the 4-player cap: a SteamDB hotfix snippet mentioned a cap change 4 to 12, but it was not tied to PEAK; treat as unrelated.

## Cooperative actions

### Takeaway
Teammates can heal a downed player with consumables and carry an unconscious player on their back (adds non-decaying weight). Rope and trust dynamics drive much of the play.

### Cited Findings
- Passing out happens when stamina runs out from status effects (poison, cold, heat, injury); the player cannot move, use items or talk; held/inventory items drop — [PEAK wiki How to play (search snippet)](https://peak.wiki.gg/wiki/How_to_play)
- Carrying: a teammate carries an unconscious friend on their back in place of a backpack; the carried player can only spectate their carrier; carried weight does not decay — [PEAK wiki Scout / How to play (search snippet)](https://peak.wiki.gg/wiki/Scout)
- Mod exists to carry players who are not passed out (so vanilla restricts carrying to downed players) — [Piggyback mod, Nexus](https://www.nexusmods.com/peak/mods/13)
- Throw: hold key to charge, release to launch an item — [PEAK wiki How to play (snippet)](https://peak.wiki.gg/wiki/How_to_play)
- Rope placement and rescues create friction and trust — [PUG Empire](https://www.pugempire.com/blog/peak-review)

### Inferences
- Throwing items at teammates / handing items: no source found; likely drop/throw item pickup (INFERRED).

### Gaps
- Pull-up/grab-a-teammate-by-hand mechanics, shared rope specifics, dragging: not confirmed.

## Death, ghosts, revival, wipe rules

### Takeaway
Downed players have a 60 s timer; if not healed they die, become a visible skeleton/ghost that spectates and can talk. Revival via Ancient Statue at biome end camps, Scout Effigy (single use), and the Nadir biome (revives all).

### Cited Findings
- 60-second death timer; healing items (Bandage, First Aid Kit, Cure-All) can revive — [PEAK wiki (snippet)](https://peak.wiki.gg/wiki/How_to_play)
- Dead player becomes a ghost who can spectate living scouts and speak through voice chat — [PEAK wiki Scout (snippet)](https://peak.wiki.gg/wiki/Scout)
- Ancient Statue at each biome's end camp revives dead teammates with full stamina and no ailments — [finalboss.io](https://finalboss.io/how-to-revive-teammates-in-peak-ancient-statues), [PEAK wiki Nadir](https://peak.wiki.gg/wiki/Nadir)
- Scout Effigy: single-use revive, obtained from Ancient Luggage or as a statue reward when nobody died — [PCGamesN](https://www.pcgamesn.com/peak/how-to-revive), [bloxodes](https://bloxodes.com/articles/peak-how-to-revive-teammates)
- Checkpoint Flag revive usable only by the placer; Nadir revives all dead Scouts and strips Hunger/Petrify; Nadir has no campfire or statue — [bloxodes](https://bloxodes.com/articles/peak-how-to-revive-teammates), [PEAK wiki Nadir](https://peak.wiki.gg/wiki/Nadir)
- Cursed Skull can be a revive route but kills the user per wiki — [PEAK wiki Scouts](https://peak.wiki.gg/wiki/Scouts)
- Ascent 7+: scouts start with 10 Curse; statue revival adds 15 Curse (post-2.0.a) — [finalboss.io](https://finalboss.io/how-to-revive-teammates-in-peak-ancient-statues)
- Ghost visibility complaints; request to remove ghost mechanic; bug with a player stuck as motionless body — [Steam discussion](https://steamcommunity.com/app/3527290/discussions/0/592900638661148880/), [Steam bug thread](https://steamcommunity.com/app/3527290/discussions/2/592903200890366548/)
- Conflict: one site claims duplicating Effigy with Scout's Generosity amulet; single-source, unverified — [allthings.how](https://allthings.how/peak-how-to-duplicate-items-with-scout-s-generosity/)

### Inferences
- "Angel Feather" returned no results; it may not exist in PEAK (possibly a confusion with Effigy). Do not include.
- Full-team wipe rule/run reset: not found. INFERRED that the run fails and returns to the airport.

### Gaps
- All-dead outcome and reset rules unconfirmed.

## Voice and social

### Takeaway
Proximity voice chat is confirmed; details are thin.

### Cited Findings
- Proximity-based voice: volume depends on distance; push-to-talk setting interferes with it per troubleshooting guides — [Prima Games](https://primagames.com/?p=350407), [ofzenandcomputing](https://www.ofzenandcomputing.com/how-to-fix-peak-voice-chat-not-working/)
- Ghosts can talk to the living (see above).

### Gaps
- Range, falloff curve, voice effects, emotes, pointing/gestures: not found. Whether ghost voice is proximity or global: unknown.

## Networking

### Takeaway
No PEAK-specific netcode source found.

### Cited Findings
- A troubleshooting blog claims 3D spatial audio via Photon voice servers (unverified) — [easeus](https://multimedia.easeus.com/voice-changer-tips/peak-voice-chat-not-working.html)
- Known complaints: ghost/body desync (see Steam bug thread above).

### Inferences
- Likely Unity with Photon (PUN/Voice) and master-client authority; UNCONFIRMED. Generic lesson: ragdoll/carry state is a desync risk, so make carry attach-based and owner-authoritative.

### Gaps
- Host migration, physics sync complaints, tech stack: unconfirmed.

## Scaling and balance

### Cited Findings
- Scoutmaster enforces sticking together; straying has consequences — [Argentics](https://www.argentics.io/peak-game-review)

### Gaps
- Per-player-count scaling, shared resources: nothing found.

## Why it is fun / design lessons

### Cited Findings
- Reviews: PC Gamer 86/100, Metacritic 82 — [Metacritic](https://www.metacritic.com/game/peak/), [PC Gamer](https://www.pcgamer.com/games/adventure/peak-review/)
- Co-op built on rescues, bad rope placement and teammates undermining each other; rope as a trust exercise — [PUG Empire](https://www.pugempire.com/blog/peak-review)

### Inferences
- Design lessons: shared fate (revives only at end camps) forces cooperation; ghosts keep dead friends in the chat; carrying weight makes helping costly, producing trust/betrayal comedy.

### Gaps
- No developer interview or GDC material found.
