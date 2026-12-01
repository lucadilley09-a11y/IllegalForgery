// Keeping 60 fps without giving up sharpness too early.
//
// When the game runs slow, give things up in the order that costs the picture least:
//   1. extra sharpness above one pixel per screen pixel (invisible on most screens),
//   2. the fancy extras (lights, film curve, vignette), one tier at a time,
//   3. and only then real sharpness, down to a floor so the picture never turns to mush.
// Pure function: the game feeds in where it is and applies whatever comes back.

export function nextStep({ scale, tier, tiers, floor = 0.75, step = 0.85 }) {
  if (scale > 1.001) return { scale: Math.max(1, scale * step) };
  const i = tiers.indexOf(tier);
  if (i < tiers.length - 1) return { tier: tiers[i + 1] };
  if (scale > floor + 0.01) return { scale: Math.max(floor, scale * step) };
  return { gaveUp: true };
}

// How sharp to start: the screen's own pixel ratio, up to a cap, times any manual factor.
export function startScale(dpr, manual = 1, cap = 1.5) {
  return manual * Math.min(Math.max(dpr || 1, 1), cap);
}
