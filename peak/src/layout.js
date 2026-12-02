// The shape of the island, measured from the real one (see the research notes): a long staircase of big flat plateaus joined by tall cliffs, ending in a round volcano.
// Everything here is in "file metres" (u). One u is 1.6 m in the game, so the whole climb is about 1,950 m tall and 4,460 m long, like the real island.
import { smoothstep, lerp, clamp } from './rng.js';

export const SC = 1.6;                  // metres in the game for one u
export const LEN_U = 2790;              // length of the route in u (from the water's edge to the summit)
export const LEN = LEN_U * SC;
export const START_Z = 40;              // z of the water's edge
export const tOfZ = (z) => (START_Z - z) / LEN;
export const zOfT = (t) => START_Z - t * LEN;
export const suOfZ = (z) => (START_Z - z) / SC;
export const zOfSu = (s) => START_Z - s * SC;

// Height (u) of the ground along the middle of the route, by distance from the water's edge (u). Between the points the ground eases from one level to the next.
// In the real island these steps are smooth steep faces (about 55 to 80 degrees) covered in huge rocks that you climb, not stairs: see props.js, which strews the faces.
const PROFILE = [
  [0, -4], [70, 0], [440, 26], [470, 36],                     // the beach: long, flat, sandy
  [560, 300], [625, 262], [745, 255],                         // the Shore cliff, then the first plateau
  [905, 540], [1350, 536],                                    // the Tropics climb, then the first big plateau
  [1405, 405], [1490, 400], [1530, 536], [1630, 536],         // a valley (the Mesa canyon) and out again
  [1745, 888], [1910, 832], [2330, 830],                      // the big step up, then the plateau of the Caldera
];
export function profile(s) {
  if (s <= PROFILE[0][0]) return PROFILE[0][1];
  for (let i = 1; i < PROFILE.length; i++) {
    const a = PROFILE[i - 1], b = PROFILE[i];
    if (s <= b[0]) { const t = (s - a[0]) / (b[0] - a[0]); return lerp(a[1], b[1], t * t * (3 - 2 * t)); }
  }
  return PROFILE[PROFILE.length - 1][1];
}
// how steep the middle line is (rise over run), used to decide where the ground turns into terraced cliff
export function slope(s) { return Math.abs(profile(s + 6) - profile(s - 6)) / 12; }

// half-width of the island (u) at each distance: the sea on both sides of the beach, then the edge of each plateau
const WIDTH = [[0, 215], [440, 230], [620, 160], [1000, 160], [1700, 200], [1800, 330], [2300, 345], [2420, 215], [2790, 150]];
export function halfWidth(s) {
  if (s <= WIDTH[0][0]) return WIDTH[0][1];
  for (let i = 1; i < WIDTH.length; i++) { const a = WIDTH[i - 1], b = WIDTH[i]; if (s <= b[0]) return lerp(a[1], b[1], smoothstep(a[0], b[0], s)); }
  return WIDTH[WIDTH.length - 1][1];
}

// The volcano: centre, the floor of the Kiln, the rim, and the outer foot. The way in is a gorge cut through the outer wall at the entry.
export const VOLC = { s: 2565, floor: 770, rim: 1250, rIn: 45, rRim: 215, rOut: 290, entry: 2275 };
// ground height of the volcano at radius r (u) from the centre
export function volcanoHeight(r, base) {
  const V = VOLC;
  if (r >= V.rOut) return base;
  if (r >= V.rRim) return lerp(V.rim, base, smoothstep(V.rRim, V.rOut, r));      // the outer slope
  if (r >= V.rIn) { const t = (r - V.rIn) / (V.rRim - V.rIn); return lerp(V.floor, V.rim, Math.pow(t, 0.92)); }   // the inside wall, climbed from the floor to the rim
  return V.floor;                                                                                           // the floor, with the lava lake on it
}

// where the camps are (u): the crash site (close to the foot of the Shore cliff), then the top of each stage, then the summit on the rim
export const CAMP_SU = [330, 585, 910, 1738, 2262, 2770];
// the stages along the route, as fractions of its length (the camp of each stage is at its end)
export const STAGE_T = { shore: [0, 598 / LEN_U], jungle: [598 / LEN_U, 923 / LEN_U], cold: [923 / LEN_U, 1751 / LEN_U], caldera: [1751 / LEN_U, 2290 / LEN_U], kiln: [2290 / LEN_U, 2755 / LEN_U], peak: [2755 / LEN_U, 1] };
export const clampSu = (s) => clamp(s, 0, LEN_U);
