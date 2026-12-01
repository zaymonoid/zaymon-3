import { describe, expect, it } from "vitest";
import { exposedRects, mod, type Rect } from "./ring";

// Every cell of the new window must be either in the old window or in
// exactly one exposed rect, and no exposed cell may be in the old window.
function check(
  px: number,
  py: number,
  nx: number,
  ny: number,
  W: number,
  H: number,
) {
  const rects = exposedRects({ x: px, y: py }, { x: nx, y: ny }, W, H);
  const count = new Map<string, number>();
  for (const [x, y, w, h] of rects) {
    expect(w).toBeGreaterThan(0);
    expect(h).toBeGreaterThan(0);
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) {
        const k = `${xx},${yy}`;
        count.set(k, (count.get(k) ?? 0) + 1);
      }
  }
  const inside = (x: number, y: number, ox: number, oy: number) =>
    x >= ox && x < ox + W && y >= oy && y < oy + H;
  const jump = Math.abs(nx - px) >= W || Math.abs(ny - py) >= H;
  count.forEach((n, k) => {
    const [x, y] = k.split(",").map(Number);
    expect(n).toBe(1);
    expect(inside(x, y, nx, ny)).toBe(true);
    if (!jump) expect(inside(x, y, px, py)).toBe(false);
  });
  for (let y = ny; y < ny + H; y++)
    for (let x = nx; x < nx + W; x++)
      if (jump || !inside(x, y, px, py)) expect(count.get(`${x},${y}`)).toBe(1);
  return rects;
}

describe("exposedRects", () => {
  it("is empty when the window stays put", () => {
    expect(exposedRects({ x: 3, y: 4 }, { x: 3, y: 4 }, 10, 6)).toEqual([]);
  });

  it("exposes a strip per axis", () => {
    expect(check(0, 0, 2, 0, 10, 6)).toEqual([[10, 0, 2, 6]] as Rect[]);
    expect(check(0, 0, -2, 0, 10, 6)).toEqual([[-2, 0, 2, 6]] as Rect[]);
    expect(check(0, 0, 0, 3, 10, 6)).toEqual([[0, 6, 10, 3]] as Rect[]);
    expect(check(0, 0, 0, -3, 10, 6)).toEqual([[0, -3, 10, 3]] as Rect[]);
  });

  it("covers diagonal moves exactly once", () => {
    for (const [dx, dy] of [
      [1, 1],
      [-3, 2],
      [4, -5],
      [-9, -5],
      [9, 5],
    ])
      check(7, -2, 7 + dx, -2 + dy, 10, 6);
  });

  it("exposes the whole window on a jump of its size or more", () => {
    expect(check(0, 0, 10, 0, 10, 6)).toEqual([[10, 0, 10, 6]] as Rect[]);
    expect(check(0, 0, 1, -6, 10, 6)).toEqual([[1, -6, 10, 6]] as Rect[]);
    expect(check(0, 0, -500, 900, 10, 6)).toEqual([
      [-500, 900, 10, 6],
    ] as Rect[]);
  });

  it("works far from the origin, where ring indices wrap", () => {
    check(-1_000_003, 2_000_001, -1_000_001, 2_000_004, 11, 7);
    expect(mod(-1, 5)).toBe(4);
    expect(mod(-10, 5)).toBe(0);
    expect(mod(12, 5)).toBe(2);
  });
});
