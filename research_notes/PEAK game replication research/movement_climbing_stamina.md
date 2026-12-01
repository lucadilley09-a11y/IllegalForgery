# PEAK movement, climbing, stamina and fall mechanics

NOTE ON METHOD AND LIMITS: In this session WebFetch could not resolve peak.wiki.gg, gamesradar.com, pcgamer.com, avclub.com, thunderstore.io or 80.lv (outside allowed network domains). All findings below come from WebSearch result summaries only (second-hand, not read at page level). Numbers are therefore low-confidence and need verification against the wiki pages once those hosts are allowed. No Steam/steamdb patch notes, no GDC slide/video content, no YouTube transcripts were reached. Nothing below has been verified in-game by me. Latest version I found referenced: v1.51.a (19 Dec 2025 per a search summary); I could not confirm any 2026 version numbers.

## Walking, sprinting, jumping, crouching, falling

### Takeaway
Only stamina-related numbers for sprint and jump surfaced (sprint 5/s, jump 5, sprint-jump 15, per a wiki summary). No walk speed, jump height, air control or crouch data found.

### Cited Findings
- Wiki stamina-bar page (via search summary/mirror) lists sprinting at 5 stamina per second, jumping at 5, jumping while sprinting at 15 — [Stamina bar - PEAK Wiki](https://peak.wiki.gg/wiki/Stamina_bar) (not fetched; seen via search; the cache is described as old, so version unknown)
- Left Shift sprints on the ground; sprinting while airborne does not consume stamina; Bonus stamina cannot be used for sprinting; jumping without sprinting does not consume bonus stamina — [How to play - PEAK Wiki](https://peak.wiki.gg/wiki/How_to_play) / [Stamina bar](https://peak.wiki.gg/wiki/Stamina_bar) (search summary)
- Jump-sprinting lets players keep a sprint pace without waiting for regen — community guide via search, [Steam guide: Co-op Basics, Tech and Interactions](https://steamcommunity.com/sharedfiles/filedetails/?id=3501720388) (search summary only)
- Game is first-person — [Wikipedia: Peak (video game)](https://en.wikipedia.org/wiki/Peak_(video_game)) (search summary)

### Inferences
- INFERRED: jump costs are paid as a flat burst, sprint as a continuous drain.

### Gaps
- Walk/sprint speeds, jump height, air control, crouch behavior, gravity: not found.
- Conflict: one guide summary says neutral jump uses "half the typical cost", while wiki summary gives "bonus stamina 5 vs 15"; unresolved.

## Climbing (grab, surfaces, speed, drain, lunge, slide, ledge, rest)

### Takeaway
Wall climbing drains stamina; a lunge (Shift while on wall) is an upward burst costing stamina; running out of stamina makes you rapidly slide and fall. Detailed surface rules, climb speed and hand behavior not found.

### Cited Findings
- On a wall, Left Shift performs a lunge, a small upward burst that costs stamina — [keymap.io PEAK controls](https://keymap.io/controls/peak/) / [How to play](https://peak.wiki.gg/wiki/How_to_play) (search summary)
- Running out of stamina mid-climb makes you rapidly slide down and fall, potentially fatal; main stamina fully empty means passing out (unless Book of Bones targeting) — [How to play](https://peak.wiki.gg/wiki/How_to_play) (search summary)
- One guide claims standard climb drains about 15 stamina and jump-climbing about 16 (unit/time basis unstated) — [noobfeed PEAK guide](https://www.noobfeed.com/articles/peak-guide-advance-climbing-easily) (search summary; weak)
- Technique "Double Grab Lunge": release and re-grab wall just before stamina runs out, then lunge for extra height; lunging just before depletion can cheat the cost — [Exploits/sandbox wiki](https://peak.wiki.gg/wiki/Exploits/sandbox), [note.com techniques summary](https://note.com/yatsu_house/n/n2497af5df7ae?hl=en) (search summary)
- Patch 1.10.a (30 Jul 2025) added a "Climbing Extra Field Of View" setting (FOV change while climbing) — [1.10.a - PEAK Wiki](https://peak.wiki.gg/wiki/1.10.a), [Twisted Voxel](https://twistedvoxel.com/peak-v1-10-a-update-adds-cannibalism-polish-and-turkish-support-and-fall-damage-fix/)

### Inferences
- INFERRED: the existence of a climbing-specific FOV setting implies the camera widens/narrows during climbing.
- INFERRED: "spamming climb and lunge" causing fall damage implies the wall-detach/reattach state matters to fall-distance tracking.

### Gaps
- Climbable surfaces, grab trigger (hold button vs auto), limb/hand behavior, climb speed, per-second drain, sliding speed, ledge pull-up, rest points/ledge regen: not found.

## Stamina bar structure and regen

### Takeaway
Bar has regular stamina, Bonus/extra stamina (yellow reserve that drains only after regular is empty), and affliction segments that reduce max stamina; regen is fast after a ~1 s delay per one unverified summary.

### Cited Findings
- Regen reported as 20 per second when conditions allow, after at least 1 second without using stamina while non-zero — [Stamina bar - PEAK Wiki](https://peak.wiki.gg/wiki/Stamina_bar) (search summary; value looks high relative to a ~40-unit bar claim, so verify scale)
- All stamina incl. bonus consumed 40% faster at Ascent 6+ — same source
- Max stamina "around 40" when healthy: a user's estimate, not verified — [Steam: PEAK Full Basic Guide](https://steamcommunity.com/sharedfiles/filedetails/?id=3514106064) (conflicts in scale with the 20/s regen claim)
- Extra stamina: separate reserve, drains only after regular stamina empties, does not regenerate, up to 100 per one guide; granted by food/drink — [Deltia's status effects](https://deltiasgaming.com/peak-every-status-effect-explained/), [GameRant](https://gamerant.com/peak-all-status-effects/) (search summary)
- Affliction bar: effects occupy part of the bar and reduce usable stamina; Injury lowers max stamina and needs healing (bandages, first aid); Curse hard to remove (Cure-All; sources vary); Thorns added in 1.20.a (11 Aug 2025), physical thorns vanish after 30 s solo / 120 s multiplayer — [Deltia's](https://deltiasgaming.com/peak-every-status-effect-explained/), [Stamina bar wiki](https://peak.wiki.gg/wiki/Stamina_bar)
- Weight: every 4 points of weight = -10 points of max stamina (one guide, search summary) — [Steam items guide](https://steamcommunity.com/sharedfiles/filedetails/?id=3503181237)

### Inferences
- INFERRED: bar likely a 0..1 normalized width with colored segments per affliction; unit mismatch (40 vs 100/ per-second 20) suggests different scales across sources.

### Gaps
- Exact max stamina units, per-affliction magnitudes, when drain pauses (e.g. while resting on ledge), exact regen delay: not verified.

## Falling and fall damage

### Takeaway
Fall damage was bugged at launch era (excessive from short falls, tied to climb/lunge spam); 1.10.a shipped a partial temporary fix. Exact thresholds unknown in vanilla.

### Cited Findings
- 1.10.a (30 Jul 2025): temporary fix for heavy damage from short falls, often from spamming climb and lunge; devs later clarified it fixed only sliding-down-while-holding-wall, not slopes — [PC Gamer](https://www.pcgamer.com/games/adventure/peak-releases-a-temporary-solution-to-the-fall-damage-bug-in-the-latest-patch-but-doesnt-have-any-new-features-let-us-cook), [EGW](https://egw.news/gaming/news/28964/peak-fixes-fall-damage-bug-says-new-stuff-is-still-DFi4NEFyC)
- Ascent 1+ increases fall damage and makes it trigger more easily — [Destructoid difficulties](https://www.destructoid.com/all-peak-game-difficulties-explained/) (search summary)
- Mod docs: a "17.9" figure for downward slide distance before fall damage, and that falling after a jump is calculated differently from dropping/sliding — [FallBalance mod](https://thunderstore.io/c/peak/p/AdvocatusDiaboli/FallBalance/), [WedgeProtection mod](https://thunderstore.io/c/peak/p/jill920/WedgeProtection/) (MOD docs; not vanilla-confirmed; units unknown)
- Fall-triggered pass-out is a mod option, not confirmed vanilla — same mod pages. Vanilla passing out is from total stamina depletion/injury per wiki summary.

### Inferences
- INFERRED: damage uses fall distance/velocity accumulated while not grounded or attached, with separate paths for slide vs free fall.

### Gaps
- Vanilla damage formula, thresholds, ragdoll duration, revive/recovery rules, injury application amount, any patches after 1.10.a: not found.

## Camera, proportions and body physics

### Takeaway
First-person; Climbing FOV setting exists. Ragdoll/noodle-limb specifics not found.

### Cited Findings
- First-person perspective — [Wikipedia](https://en.wikipedia.org/wiki/Peak_(video_game))
- Climbing Extra FOV setting added 1.10.a — [1.10.a wiki](https://peak.wiki.gg/wiki/1.10.a)
- Devs wanted physics, mistakes, chaos, accidents and friends sabotaging/saving each other — [GDC 2026 coverage via search](https://schedule.gdconf.com/session/putting-the-friends-in-friendslop-the-story-of-peak/915487)

### Gaps
- Default FOV value, head bob, camera effects, third-person/spectator behavior, character proportions, ragdoll implementation: not found. (Also the user brief mentions third-person; I found no source confirming a third-person view.)

## Developer interviews and design history

### Takeaway
Prototype built in a ~4-week (one source says ~6-week) Korean game jam by Landfall with Aggro Crab; began with BotW-style climb-anything, but "everything changed" one week in.

### Cited Findings
- GDC 2026 talk "Putting the Friends in Friendslop: The Story of PEAK" by Nick Kaman, 10 Mar 2026 — [GDC schedule](https://schedule.gdconf.com/session/putting-the-friends-in-friendslop-the-story-of-peak/915487)
- Team initially had people working on a BotW climb-anything mechanic; changed about a week into development, "the game kind of made itself"; solid prototype by day 7 including multiplayer and physics — [GamesRadar](https://www.gamesradar.com/games/co-op/peak-devs-originally-borrowed-from-zelda-breath-of-the-wilds-climbing-but-everything-changed-1-week-into-development-at-this-point-the-game-kind-of-made-itself/) (via search summary)
- Pitched in a Swedish hot tub by Caelan Rashby-Pollock; developed in 4-week jam in Hongdae — [PC Gamer](https://www.pcgamer.com/games/sim/peak-devs-say-the-hit-comedy-climber-was-pitched-in-a-swedish-hot-tub-and-developed-in-a-frantic-4-week-korean-game-jam-we-brought-our-computers-to-an-airbnb-in-hongdae-and-locked-tf-in-for-a-month)
- Other reading: [Game Developer](https://gamedeveloper.com/production/-text-is-evil-how-making-peak-changed-indie-studio-aggro-crab), [80.lv](https://80.lv/articles/climbing-sim-peak-was-meant-to-be-friendslop-game-from-the-start), [AV Club](https://www.avclub.com/game-theory-peak-climbing-verb) (not read)

### Gaps
- What specifically changed from BotW-style climbing (e.g. surfaces restricted to level geometry/stamina model) is not stated in what I saw; the full GamesRadar/AV Club text and GDC content must be read to answer.
