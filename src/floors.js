// Stairs and floors, kept as plain maths so the player, the AI guard, visitors and remote avatars all agree.
// A stair is a rectangle with a climbing direction: along `axis` ('x' or 'z') the height is 0 at `lo` and one floor at `hi`.

export function stairAt(stairs, x, z) {
  for (const s of stairs) if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return s;
  return null;
}

// Height of the walkable surface under (x, z) for someone on floor `fl` (0 or 1).
export function heightAt(stairs, FH, x, z, fl) {
  const s = stairAt(stairs, x, z);
  if (!s) return (fl | 0) * FH;
  const c = s.axis === 'x' ? x : z;
  const t = Math.max(0, Math.min(1, (c - s.lo) / (s.hi - s.lo)));
  return t * FH;
}

// Update pos.y and pos.fl after moving. On a stair the floor flips at the halfway step.
export function settle(stairs, FH, pos) {
  const s = stairAt(stairs, pos.x, pos.z);
  if (!s) { pos.y = (pos.fl | 0) * FH; return; }
  pos.y = heightAt(stairs, FH, pos.x, pos.z, pos.fl);
  pos.fl = pos.y > FH / 2 ? 1 : 0;
}
