# PEAK art, audio, UI and feel (for an ORIGINAL browser game)

NOTE ON METHOD: peak.wiki.gg, store.steampowered.com, media.gdcvault.com, inverse.com and gamesradar.com were all unreachable for page fetches (sandbox network allowlist; these hosts would need allowing). Only web-search summaries were available, so many details are thin. Items marked [OWN] are my own recollection/description of the game, NOT verified by a fetched source; treat as lower confidence.

## Art style, rendering, biomes

### Takeaway
No source found gives a technical art breakdown (engine, shaders, palette). Press describes a simple, cartoony look with five-ish distinct biome zones; the specifics below beyond that are [OWN].

### Cited Findings
- Game is co-developed/published by Aggro Crab and Landfall, released 16 June 2025 on Steam; players are Scouts who crash-land on an island (BingBong Airlines plane) and climb a mountain — [PEAK wiki, Peak (game)](https://peak.wiki.gg/wiki/Peak_(game)) (via search summary)
- A GDC 2026 review paper describes PEAK's art as a simple style typical of the co-op climbing genre — [GDC Vault paper](https://media.gdcvault.com/gdc2026/GNR/Papers/Zac+Millman+-+GDCReview_2026_Peak_Millman.pdf) (search summary only; PDF not fetched)
- Biome structure: fixed Shore opening and final Peak; rotating middle slots (Tropics or Roots; Alpine or Mesa; Caldera or Gloom; Kiln or Citadel per differing guides) — [Switchblade Gaming](https://www.switchbladegaming.com/peak/all-biomes-guide/); conflict on which final biomes exist: older guides say Caldera/Kiln, [later report](https://www.gamesradar.com/games/co-op/peaks-final-biome-update-was-under-threat-from-dataminers-so-the-developers-came-up-with-a-load-of-fakes-like-heaven-hell-and-wisconsin/) says Gloom/Citadel replace them (details unverified)
- Biome flavour: Tropics dense jungle with vines/fruit; Roots swampy mushroom/trees; Alpine cold with frostbite; Mesa desert canyons; Kiln enclosed with rising lava — [Fragster](https://www.fragster.com/how-to-survive-all-5-peak-biomes-beginners-guide/), [PC Gamer](https://www.pcgamer.com/games/sim/a-new-biome-is-coming-as-an-alternative-to-the-tropics-in-peak-but-the-only-downside-is-you-might-be-attacked-by-spiders)
- Game8 rated visuals 8/10 with no detail — [Game8](https://game8.co/articles/7688/preview)
- Development: core built in a ~4-week jam in Seoul (Hongdae); initial concept borrowed Zelda BotW-style climbing — [PC Gamer](https://www.pcgamer.com/games/sim/peak-devs-say-the-hit-comedy-climber-was-pitched-in-a-swedish-hot-tub-and-developed-in-a-frantic-4-week-korean-game-jam-we-brought-our-computers-to-an-airbnb-in-hongdae-and-locked-tf-in-for-a-month), [GamesRadar](https://www.gamesradar.com/games/co-op/peak-devs-originally-borrowed-from-zelda-breath-of-the-wilds-climbing-but-everything-changed-1-week-into-development-at-this-point-the-game-kind-of-made-itself/)
- Landfall leads core mechanics; Aggro Crab emphasizes aesthetic/narrative feel — [80.lv](https://80.lv/articles/climbing-sim-peak-was-meant-to-be-friendslop-game-from-the-start)

### Inferences
- [OWN] Unity engine (Landfall uses Unity), stylized low-detail geometry with flat-ish painterly textures, saturated sky gradients, strong per-biome colour identity, soft fog for distance, readable chunky rock silhouettes with obvious handholds. Reproducible generically: low-poly + gradient skybox + per-biome palette + fog + simple lighting.
- Avoid: PEAK's specific biome roster/names, the giant-mountain-with-central-peak composition, and its rock/tree shapes.

### Gaps
- No sourced palette, shader, lighting, skybox or vegetation-density data; no art-team breakdown found. Wiki and GDC PDF could not be fetched.

## Scouts: design, animation, cosmetics, emotes

### Takeaway
Scouts are customizable via the Passport (skin, hair, eyes, mouth, outfit, hat, sash); cosmetics unlock via badges (no microtransactions). Animation/ragdoll description is mostly [OWN].

### Cited Findings
- Passport customizes skin colour, hair, eyes, mouth, fit (clothing), hats, sashes — [PEAK wiki, Passport/Scouts](https://peak.wiki.gg/wiki/Scouts)
- Cosmetics tied to badges, shown on the Scout's sash; facial features tied to specific tasks; no microtransactions; ~31 cosmetics counted by one guide — [Deltia's Gaming](https://deltiasgaming.com/?p=269705), [Fragster](https://www.fragster.com/the-best-peak-cosmetics-how-to-get-them/), [ScreenHype](https://www.screenhype.co.uk/all-cosmetics-in-peak-game-accessories-hats-facial-features-outfits/), [Badge wiki](https://peak.wiki.gg/wiki/Badge)
- Missed climbs cause end-over-end tumbling falls — [Inverse](https://www.inverse.com/gaming/peak-multiplayer-climbing-steam-pc-game-rec)

### Inferences
- [OWN] Scouts are small, round-headed, big-eyed, simple-limbed mascot-like characters; physics-driven wobbly limbs; faces change expression with stamina/injury (tired, scared, passed out); unconscious scouts go limp and can be carried. Emulate: wobbly physics + expressive eyes. Avoid: Scout/sash/badge/passport branding.

### Gaps
- Emotes: no source found. Proportions, first- vs third-person details (believed third-person, own-body visible) unverified.

## Camera, HUD, UI

### Takeaway
Stamina bar is the core mechanic and story engine; precise visuals not sourced.

### Cited Findings
- Stamina bar is "the core of PEAK's story engine"; much in the game tears it down, food restores it or poisons you — [Screenhype review](https://www.screenhype.co.uk/peak-game-review-teamwork-at-the-top/), [Game8](https://game8.co/articles/7688/preview)
- Proximity voice chat is a fundamental mechanic — [Game8](https://game8.co/articles/7688/preview)
- Frostbite is a status mechanic in Alpine — [Fragster](https://www.fragster.com/how-to-survive-all-5-peak-biomes-beginners-guide/)

### Inferences
- [OWN] Segmented stamina bar with coloured overlays for afflictions (injury, cold, hunger, poison, heat, weight), compact item slots, chunky hand-drawn-ish text, screen vignette/frost/blur effects, airport boarding lobby. Generic enough to emulate: afflictions-on-bar design, diegetic lobby.

### Gaps
- UI font, colours, hotbar layout, prompt style, menu details: not found.

## Audio

### Takeaway
Sparse music that shifts ominous with altitude; sound used to warn/mislead; no composer found.

### Cited Findings
- Little sweeping music most of the time; ominous shift as you climb — [Screenhype](https://www.screenhype.co.uk/peak-game-review-teamwork-at-the-top/)
- Sound warns, misleads and scares (e.g., groaning rope bridges); audio rated 7/10 — [Game8](https://game8.co/articles/7688/preview)
- A community soundtrack mod exists on Thunderstore — [Thunderstore](https://thunderstore.io/c/peak/p/Purp/PeakSoundtrackRemastered/)

### Inferences
- [OWN] Scouts voice with gibberish/mumbles and grunts; campfire is a calm musical/safe moment. Emulate: sparse adaptive music, diegetic warning sounds, procedural grunts.

### Gaps
- Composer, soundtrack release, per-biome ambience, footstep/item SFX, voice approach: not found.

## Humor, tone, developer talks

### Takeaway
Co-op chaos, "friendslop" ethos; GDC 2026 talk by Nick Kaman covers studio culture, not art.

### Cited Findings
- GDC 2026 talk "Putting the 'Friend' in Friendslop: The Story of PEAK" by Nick Kaman — [GDC schedule](https://schedule.gdconf.com/session/putting-the-friends-in-friendslop-the-story-of-peak/915487); covers studio culture/burnout per [4Gamer](https://www.4gamer.net/games/920/G092076/20260311040/)
- Initial concept was open-world-survival-like; Landfall pushed tighter scope — [PC Gamer](https://pcgamer.com/games/adventure/peaks-success-helped-aggro-crab-commit-to-co-op-says-studio-head-we-thought-we-were-a-character-action-studio)
- Studio head "doesn't mind friendslop": point is hanging out with friends — [PC Gamer](https://pcgamer.com/games/adventure/peak-boss-doesnt-mind-us-calling-it-friendslop-why-not-make-a-game-where-the-point-is-to-hang-out-with-your-friends)
- 11M+ Steam copies sold — [GamesRadar](https://gamesradar.com/games/co-op/after-a-few-months-of-work-led-to-11-million-copies-sold-on-steam-peak-devs-embrace-what-many-companies-refuse-to-learn-were-not-going-to-continually-have-a-graph-go-up)

### Gaps
- No art/audio/animation-team interview found; Inverse Nick Kaman interview and GDC PDF unreadable here. Recommend re-running with those hosts allowed.
