// What changed, newest first. Add a new entry at the top for every update (and bump the version in package.json).
// The News window on the main menu pops up by itself the first time someone opens the game after an update.

export const NEWS = [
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
