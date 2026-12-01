# Art Forger patch notes

## v1.0.1
- Z-fighting: wall layers (skirting, panel, rail, cornice) now differ in length, thickness and height per wall; cabinet plinth/shelves no longer coplanar with frames. Audit overlaps down ~70%.

## v1.0.0 (final)
- Characters merged into per-limb meshes (~10 draw calls each instead of ~30).
- Lobby stage on its own camera layer with merged set: menu draws ~50 calls.
- Full test suite passing.

## v0.6.2
- Lobby stage: changing your look rebuilds your model in place (no teleport and fly-back).
- Disguised forgers turn at a steady 4.5 rad/s like visitors.

## v0.6.1
- Bookcases/cabinets rebuilt as open frames (no z-fighting); only placed on real walls; glass cabinets show items.
- Back-room shelf z-fight fixed.
- Lobby spotlight flicker fixed; lobby characters no longer hop.

## v0.6.0
- 3D lobby stage showing every player with Host / Ready badges.
- Up to 10 players per room, up to 4 guards.
- Lobby directory runs on four slots so the list survives tabs closing; Refresh button.
- Wall bookcases and cabinets on all maps (only where walls are free of paintings).

## v0.5.0
- Guard flashlight (L), with a beam everyone can see.
- Results screen Skip button for the host.
- 12 knockable props (cans, buckets, trays) with different sounds, upstairs too.
- Corner decor on all maps: plants, floor lamps, vases, glass cases.
- Disguised forgers turn like visitors.

## v0.4.0
**New**
- Public lobbies with a lobby list on the main menu; the lobby lists everyone with ready tags.
- Settings: fixed map or vote, guard stamina, no-steal penalty.
- No-steal penalty: -300 for a forger who never banks a painting.
- Guard stamina (about 4s sprint) so forgers can escape.
- "YOUR VAN" marker; News window that opens after each update.

**Crowd and AI**
- Instanced crowd (few draw calls), up to 60 visitors, approach and study paintings, stroll, jog, turn.
- Forgers look like visitors to the guard (no name tag, no limb swing).
- Guard runs at noises, faster patrol, cannot leave the building.

**Look and maps**
- 20 simple painting styles, 22 palettes, more titles.
- Rugs on all maps, wall z-fight jitter, camera near plane 0.3, soft blob shadows, upgraded character models.
- Floating props fixed; walk audit passes on all maps.

## v0.3.0
**Fixes**
- Black screen on some Chromebooks: the game canvas was being hidden by a page blocker because of its `game` id. Renamed.
- Floating props: picture-light fixtures now hang from the ceiling and rest on the frames; painting labels sit under the frame so they never end up floating in a doorway.
- The AI guard can no longer walk out of the front door.
- Walk audit on all three maps: every room connects, no doorway is blocked.

**AI and visitors**
- Visitors now stop and face a wall like they are reading a label, stroll, turn round, walk at player speed and sometimes jog.
- AI guard patrols faster and chases faster; it runs toward noises.
- Host can set up to 60 visitors (was 20). Far-away visitors are not drawn, so a big crowd costs little.

**Paintings**
- 20 simple, bold compositions (was 14 busy ones) in 22 palettes (was 14), with longer title lists. Much easier to recreate with the sketchpad.

**Look**
- Smooth edges on by default; softer outline colour.
- Soft shadow under every character.

**Tools**
- `?safe=1` and `?copy=1` display fallbacks; version number on the menu and in the report.

## Hub (unversioned)
- Site root is now a plain game hub; Art Forger moved to /artforger/. PEAK AI starter (baseplate, tower, first-person walk/jump) at /peak/.
