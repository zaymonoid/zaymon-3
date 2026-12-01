import { describe, expect, it } from "vitest";
import { CornerWindow, findLakes, waterRun, type LakeMap } from "./lakes";
import { createWorld, defaultTopoSettings } from "./terrain";

describe("waterRun", () => {
  // 6 x 3 cells at world (10, 20): lake 0 in columns 1-4 of row 1, lake 1 at (5, 1)
  const map: LakeMap = {
    ox: 10,
    oy: 20,
    W: 6,
    H: 3,
    // prettier-ignore
    comp: Int32Array.from([
      -1, -1, -1, -1, -1, -1,
      -1,  0,  0,  0,  0,  1,
      -1, -1, -1, -1, -1, -1,
    ]),
    lakes: [],
  };
  it("checks the run and its padding are all the one lake", () => {
    expect(waterRun(map, 0, 12, 21, 2, 1)).toBe(true);
    expect(waterRun(map, 0, 11, 21, 4, 0)).toBe(true);
    expect(waterRun(map, 0, 11, 21, 4, 1)).toBe(false); // pad hits land / lake 1
    expect(waterRun(map, 1, 12, 21, 2, 1)).toBe(false);
    expect(waterRun(map, 0, 12, 20, 1, 0)).toBe(false);
  });
  it("is false off the map", () => {
    expect(waterRun(map, 0, 12, 19, 1, 0)).toBe(false);
    expect(waterRun(map, 1, 15, 21, 1, 1)).toBe(false); // pad runs off the right
  });
});

describe("findLakes", () => {
  const world = createWorld(defaultTopoSettings(4242));
  const opts = { nameWidth: () => 6 };
  const sea = 0.3;

  it("keeps lakes' anchors as the window moves", () => {
    const cw = new CornerWindow(world, 300, 120, 0, 0);
    const a = findLakes(cw, [100, 40, 100, 40], 0.4, sea, opts, null);
    expect(a.lakes.length).toBeGreaterThan(0);
    // Every anchor is distinct
    const anchors = a.lakes.map((l) => `${l.ax},${l.ay}`);
    expect(new Set(anchors).size).toBe(anchors.length);

    cw.moveTo(3, 2);
    const b = findLakes(cw, [103, 42, 100, 40], 0.4, sea, opts, a);
    // Same terrain, slightly moved: the closed lakes seen both times keep anchors and labels
    for (const l of a.lakes.filter((l) => l.closed)) {
      const same = b.lakes.find((m) => m.ax === l.ax && m.ay === l.ay);
      expect(same).toBeDefined();
      expect(same!.cells).toBe(l.cells);
      expect(same!.label).toEqual(l.label);
    }
  });
});
