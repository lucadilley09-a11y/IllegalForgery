# core: the reusable foundation for the party games

Everything in `src/core/` knows nothing about museums, paintings or guards. A new game imports it and adds only its own rules.
`example/` (built to `docs/example/`) is a complete tiny game on top of it: Tag Yard, about 100 lines.

## What is in here

| File | What it gives you |
| --- | --- |
| `room-net.js` | `RoomNet`: make or join a room with a 4-letter code (PeerJS, no server of ours), names, looks, ready flags, rule settings, host-run rounds, scores, round results and a final scoreboard, 15 Hz position sync, ping. |
| `match.js` | `planMatch`: who holds the special role (guard, chaser, seeker) in which round, so everyone gets a turn. |
| `broker.js` | Matchmaking server settings. `?broker=host:port` swaps in a test server. |
| `rng.js` | `seededRandom`, `hashString`: the same seed makes the same "random" level on every machine. |
| `render.js` | `mergeScene` (hundreds of boxes become a few draw calls), `outlineScene` (the thin black outline, one draw call), `outlineChar` (outline for moving characters). Anything under `userData.noMerge` is skipped. |
| `quality.js` | `nextStep`: what to give up first when frames drop (extra sharpness, then effects, then sharpness down to a floor). `startScale`: how sharp to start. |
| `fx.js` | `makeSfx` (synth sounds, no audio files, mute switch), `announceBanner`, `confetti`. |

Also reusable but still in `src/`: `character.js` (blocky characters with hats and faces, `bakeCharacter` in `crowd.js` for cheap crowds), `style.css` (panel, chips, splash, scoreboard), `diag.js` (connection and speed checks), `sketch.js` (a drawing pad).

## How a new game plugs in

1. Make `class MyNet extends RoomNet` and call `super(handlers, cfg)` with `{ prefix, defaults, cleanSettings, cleanLook, planMatch, resultsMs }`.
2. Override only the hooks you need:
   - `_resetGame()` host-side state, `clearRound()` between rounds
   - `roundRoles(m, ids)` who plays what this round
   - `hostMessage(id, d)` / `clientMessage(d)` your own messages (return `true` when handled)
   - `scoreRound(round)` return `{ rows: [{ id, name, gained }], awards }`
   - `welcomeExtra()` / `clientWelcome(d)` what a late joiner needs to catch up
   - `_noteState`, `playerDropped`
3. Guests send the host game messages with `net.sendToHost({ t: 'thing', ... })`. The host validates them in `hostMessage` and broadcasts the result. The host is the referee: never trust a guest.
4. For 3D: build the level, then `mergeScene(scene)` and `outlineScene(scene, makeOutlineMaterial())` once. Put anything that moves or changes under a group with `userData.noMerge = true`.
5. When frames drop, call `nextStep()` once a second and apply what it says.

## Rules this foundation was built under

- Host-authoritative: one player's browser is the server. Guests only send what they did.
- No installs, no accounts, runs from a static page (GitHub Pages) on a school Chromebook.
- 60 fps is the floor; spend draw calls carefully (use instancing for many identical props, as the paint cans do).
- Tests: two real browsers against a local PeerServer. See the repo's test notes before changing `room-net.js`.

## Still tangled into the Art Forger files (move when the next game needs them)

- `src/main.js` holds the lobby page, the first-person controller, hold-to-act bars and the HUD chips.
- Tier effects (lights, tone mapping) are applied in `main.js`; only the decision logic is in `quality.js`.
