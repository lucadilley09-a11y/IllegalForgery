// What changed, newest first. Add a new entry at the top for every update (and bump the version in package.json).
// The News window on the main menu pops up by itself the first time someone opens the game after an update.

export const NEWS = [
  {
    version: '1.0.1',
    date: '2026-12-01',
    title: 'Flicker fixes',
    sections: [
      ['Fixes', [
        'Walls, skirting boards, panelling, cornices and door trim no longer flicker where they meet at corners and doorways.',
        'Bookcases and glass cabinets: the base and shelves no longer share a surface with the frame.',
      ]],
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-01',
    title: 'Art Forger 1.0: the final version',
    sections: [
      ['Faster', [
        'Characters are now built from a handful of merged parts instead of about thirty, so full lobbies and busy rounds draw much faster, especially on Chromebooks.',
        'The lobby stage is drawn on its own layer and merged, so the museum is not drawn behind the menu.',
      ]],
      ['Polish', [
        'Full test pass across every map, the lobby directory, guards, AI, scoring and the flashlight.',
      ]],
    ],
  },
  {
    version: '0.6.2',
    date: '2026-12-01',
    title: 'Lobby look changes and turning',
    sections: [
      ['Fixes', [
        'Changing your hat, face, shirt or skin in the lobby no longer makes your character teleport and fly back; it just changes in place.',
        'To a guard, a forger now turns at a steady speed, like a visitor, instead of swinging round in a blink.',
      ]],
    ],
  },
  {
    version: '0.6.1',
    date: '2026-12-01',
    title: 'Lobby and bookcase fixes',
    sections: [
      ['Fixes', [
        'Bookcases and glass cabinets no longer flicker (z-fighting): they are rebuilt as open frames, and the back-room shelves got the same fix.',
        'Cabinets and bookcases now only stand against real walls, never against benches or other furniture. Glass cabinets show items inside.',
        'The lobby spotlight no longer flickers where it meets the floor.',
        'Characters stand still in the lobby instead of hopping.',
      ]],
    ],
  },
  {
    version: '0.6.0',
    date: '2026-12-01',
    title: 'A real lobby stage, 10 players and a sturdier lobby list',
    sections: [
      ['New', [
        'Lobby stage: your character, and everyone in your room, now stand on a spotlit museum podium in front of a velvet curtain and framed paintings. Names and Host / Ready badges float above them, and ready players hop.',
        'Up to 10 players in one room (was 8), and up to 4 guards.',
        'Refresh button on the public lobby list.',
        'Bookcases and glass cabinets stand against some walls on all maps.',
      ]],
      ['Fixes', [
        'The public lobby list no longer disappears when one browser tab closes: several tabs now keep the list at once.',
      ]],
    ],
  },
  {
    version: '0.5.0',
    date: '2026-12-01',
    title: 'Flashlights, noisy props and a lot more furniture',
    sections: [
      ['New', [
        'Guard flashlight: press L to turn it on or off. Everyone can see a guard\'s beam, so forgers can spot one coming.',
        'Skip button on the round results screen (host only) to jump straight to the next round.',
        'Twelve knockable props (cans, buckets, tin trays) that each clatter differently, now upstairs too. Guards hear them on the right floor.',
      ]],
      ['Maps', [
        'Plants, floor lamps, vases on stands and glass display cases tucked into room corners on all three maps. They never block doors, routes or paintings.',
      ]],
      ['Guards and forgers', [
        'A forger seen by a guard now turns like a visitor: the body slowly turns toward where it walks instead of snapping to where the camera looks.',
      ]],
    ],
  },
  {
    version: '0.4.0',
    date: '2026-12-01',
    title: 'Public lobbies, a smarter crowd and a lot of polish',
    sections: [
      ['New', [
        'Public lobbies: switch on Public in your room and it shows up in everyone\'s list on the main menu, with a Join button.',
        'More game settings: pick one map for the whole game (or keep the vote), turn guard stamina on or off, turn the no-steal penalty on or off.',
        'A forger who never gets a painting into a van all game now loses 300 points.',
        'Guards get tired: about four seconds of sprinting, then a breather. Forgers can now outrun a guard.',
        '"YOUR VAN" marker over your van, visible through walls.',
        'This News window.',
      ]],
      ['Visitors and guards', [
        'Visitors walk up to paintings and stand in front of them, stroll, turn around, and sometimes jog at player speed.',
        'Up to 60 visitors. The crowd is drawn in a few batches, so a big crowd costs almost nothing.',
        'To a guard, a forger now moves exactly like a visitor: no name tag, no arm-and-leg swing.',
        'The AI guard walks faster, runs toward noises and can no longer leave the building.',
      ]],
      ['Paintings and maps', [
        '20 simple, bold painting styles in 22 palettes with more titles. Much easier to copy with the sketchpad.',
        'Floating picture-lights and plaques fixed. Doorways and rooms checked on all three maps.',
        'Soft shadows under every character.',
        'Rugs in the halls and rooms of all three maps, thicker walls without flicker, and better-looking characters (hair, ties, badges, cuffs, shoe soles).',
      ]],
      ['Fixes', [
        'Fixed a black 3D view on some school Chromebooks (the game canvas was being hidden by a page filter).',
        'Smooth edges are on by default and outlines are softer.',
      ]],
    ],
  },
  {
    version: '0.3.0',
    date: '2026-12-01',
    title: 'Two new maps and map voting',
    sections: [['New', ['Meridian Atrium and Hawthorne Manor, both two floors.', 'Vote on the map before every round.']]],
  },
];

export const CURRENT_VERSION = NEWS[0].version;
