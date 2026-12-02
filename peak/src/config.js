// Every number that decides how the game feels lives here, so tuning never means hunting through code.
export const CFG = {
  grid: { X0: -560, NX: 560, Z0: -4540, NZ: 2290, CELL: 2 }, // terrain grid (2 m cells): x is 1,120 m wide, z runs from the water's edge (+40) up the whole 4.5 km route
  startZ: 20,
  // The mountain is mostly a vertical climb, like the real game: a steep overall rise, and several tall cliff bands in every stage with ledges to rest on between them.
  mountain: { rise: 520, cliffMul: 1.9, bands: [1, 4, 4, 4, 3, 3] },
  seaLevel: 0.25,

  player: {
    R: 0.35, offs: [0.35, 0.95, 1.45], eye: 1.58, eyeCrouch: 1.05,
    walk: 4.3, sprint: 7.4, crouch: 2.2, jump: 7.3, gravity: 24, accel: 40, airAccel: 7, friction: 12,
    walkableNy: 0.5,           // steeper than this (60 degrees) and you slip; below it you never slide, you only slow down a little (see slope below)
    slope: { from: 15, to: 60, uphill: 0.45, level: 0.4 },   // degrees where the slowdown starts and ends, and how much speed is lost at the steepest (going up / across or down)
    reach: 1.0,                // how far from your chest a surface can be and still be grabbed
    hold: 0.52,                // distance your chest keeps from the wall while climbing
    climbUp: 1.55, climbSide: 1.35, climbDown: 1.9,
    lunge: 6.4, lungeCooldown: 0.22,
    ropeSpeed: 2.4, maxX: 106,
  },

  // Stamina is out of 100. Afflictions (injury, hunger, cold...) each take a bite out of the bar's maximum.
  stamina: {
    regen: 26, regenDelay: 0.85,
    sprint: 7, jump: 6, lunge: 14,
    climbMove: 8.5, climbHold: 2.6, rope: 4.2, ropeHold: 1.2,
    exhaustedUntil: 12,        // after hitting zero you cannot sprint or grab until this much comes back
  },
  hunger: { rate: 0.11, cap: 80 },       // percent of the bar per second
  weight: { perPoint: 2.2 },            // percent of the bar per weight point carried
  poison: { perSecond: 3, decay: 0.25 },
  cold: { blizzard: 1.3, base: 0.08, fire: 7 },
  hot: { lava: 6, base: 0.35, decay: 0.9 },
  drowsyDecay: 0.7,
  downSeconds: 60,

  fall: { safe: 5.5, tumble: 10.5, perMetre: 4.4 },

  camera: { fov: 75, sens: 0.0022, climbFov: 4 },
};
