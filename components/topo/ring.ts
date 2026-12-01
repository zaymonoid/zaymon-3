// Ring-buffer geometry shared by the windows that slide over the world
// (FieldWindow's samples, CornerWindow's corners).

/** A rectangle: x, y, width, height. */
export type Rect = [x: number, y: number, w: number, h: number];

/** v mod n, always in 0..n-1 */
export const mod = (v: number, n: number) => ((v % n) + n) % n;

/**
 * The world rectangles a W x H window newly covers when its top-left moves
 * from `prev` to `next`: the new rows across the full width, then the new
 * columns for the rows not already filled. A move of a whole window or more
 * exposes all of it. Disjoint; empty when the window doesn't move.
 */
export function exposedRects(
  prev: { x: number; y: number },
  next: { x: number; y: number },
  W: number,
  H: number,
): Rect[] {
  const dx = next.x - prev.x;
  const dy = next.y - prev.y;
  if (!dx && !dy) return [];
  if (Math.abs(dx) >= W || Math.abs(dy) >= H) return [[next.x, next.y, W, H]];
  const out: Rect[] = [];
  if (dy > 0) out.push([next.x, prev.y + H, W, dy]);
  if (dy < 0) out.push([next.x, next.y, W, -dy]);
  const r0 = Math.max(next.y, prev.y);
  const r1 = Math.min(next.y + H, prev.y + H);
  if (dx > 0) out.push([prev.x + W, r0, dx, r1 - r0]);
  if (dx < 0) out.push([next.x, r0, -dx, r1 - r0]);
  return out;
}
