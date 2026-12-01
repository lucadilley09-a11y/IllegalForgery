# Art Forger patch notes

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
