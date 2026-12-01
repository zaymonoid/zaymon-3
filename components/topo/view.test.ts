import { describe, expect, it } from "vitest";
import {
  initialView,
  INERTIA_DECAY,
  keyInput,
  releaseVelocity,
  stepView,
  viewCells,
  type ViewEvent,
  type ViewInput,
  type ViewState,
} from "./view";

const cell = { w: 7, h: 13 }; // CSS px
const input = (over: Partial<ViewInput> = {}): ViewInput => ({
  exploring: true,
  scrollY: 0,
  cell,
  keys: { x: 0, y: 0, fast: false },
  events: [],
  ...over,
});
const run = (
  s: ViewState,
  events: ViewEvent[],
  over: Partial<ViewInput> = {},
) => stepView(s, input({ events, ...over }), 0);
const explore = (s: ViewState) => {
  if (s.mode !== "explore") throw new Error("expected explore mode");
  return s;
};

describe("stepView: modes", () => {
  it("follows the page scroll in page mode", () => {
    const s = { home: { x: 5, y: 10 }, mode: "page" as const };
    expect(viewCells(s, 260, cell)).toEqual({ x: 5, y: 30 });
    expect(stepView(s, input({ exploring: false, scrollY: 260 }), 0.016)).toBe(
      s,
    );
  });

  it("enters explore mode where the page view was", () => {
    const s = { home: { x: 5, y: 10 }, mode: "page" as const };
    const e = explore(stepView(s, input({ scrollY: 260 }), 0));
    expect(e.pos).toEqual({ x: 5, y: 30 });
    expect(e.vel).toEqual({ x: 0, y: 0 });
    expect(e.drag).toBeNull();
  });

  it("on return, makes the explored spot home and stays put", () => {
    let s: ViewState = initialView();
    s = run(s, [], { scrollY: 130 }); // explore from scrollY 130 (10 cells)
    s = run(s, [{ type: "wheel", dx: 70, dy: 130 }], { scrollY: 130 });
    expect(explore(s).pos).toEqual({ x: 10, y: 20 });
    s = stepView(s, input({ exploring: false, scrollY: 130 }), 0);
    expect(s.mode).toBe("page");
    expect(viewCells(s, 130, cell)).toEqual({ x: 10, y: 20 }); // no jump
    expect(s.home).toEqual({ x: 10, y: 10 });
    // ...and then scrolls 1:1 with the content
    expect(viewCells(s, 130 + 26, cell)).toEqual({ x: 10, y: 22 });
  });

  it("keeps its place in cells whatever the cell size (browser zoom)", () => {
    let s: ViewState = run(initialView(), [{ type: "wheel", dx: 700, dy: 0 }]);
    const before = explore(s).pos;
    // A zoom changes the cell size in CSS px; the view doesn't move
    s = stepView(s, input({ cell: { w: 6.5, h: 12 } }), 0.016);
    expect(explore(s).pos).toEqual(before);
  });
});

describe("stepView: drag", () => {
  const down = (
    pointerId: number,
    t: number,
    x: number,
    y: number,
  ): ViewEvent => ({
    type: "down",
    pointerId,
    t,
    x,
    y,
  });
  const move = (
    pointerId: number,
    t: number,
    x: number,
    y: number,
    buttons = 1,
  ): ViewEvent => ({
    type: "move",
    pointerId,
    t,
    x,
    y,
    buttons,
  });

  it("moves the map with the pointer", () => {
    let s = run(initialView(), [down(1, 0, 100, 100), move(1, 10, 86, 74)]);
    expect(explore(s).pos).toEqual({ x: 2, y: 2 });
    s = run(s, [move(1, 20, 100, 100)]);
    expect(explore(s).pos).toEqual({ x: 0, y: 0 });
  });

  it("ignores other pointers while dragging", () => {
    let s = run(initialView(), [down(1, 0, 100, 100)]);
    s = run(s, [
      down(2, 5, 300, 300),
      move(2, 10, 0, 0),
      { type: "up", pointerId: 2, t: 12 },
    ]);
    expect(explore(s).pos).toEqual({ x: 0, y: 0 });
    expect(explore(s).drag?.pointerId).toBe(1);
    s = run(s, [move(1, 20, 93, 100)]);
    expect(explore(s).pos).toEqual({ x: 1, y: 0 });
  });

  it("ends the drag when a move arrives with no buttons (a lost pointerup)", () => {
    let s = run(initialView(), [down(1, 0, 100, 100), move(1, 10, 90, 100)]);
    s = run(s, [move(1, 20, 50, 100, 0)]);
    expect(explore(s).drag).toBeNull();
    expect(explore(s).pos.x).toBeCloseTo(10 / 7);
    // A new drag can start
    s = run(s, [down(3, 30, 0, 0)]);
    expect(explore(s).drag?.pointerId).toBe(3);
  });

  it("drops the drag on blur or cancel, without a fling", () => {
    for (const end of [
      { type: "blur" },
      { type: "cancel", pointerId: 1 },
    ] as ViewEvent[]) {
      const s = explore(
        run(initialView(), [down(1, 0, 100, 0), move(1, 10, 30, 0), end]),
      );
      expect(s.drag).toBeNull();
      expect(s.vel).toEqual({ x: 0, y: 0 });
    }
  });

  it("flings on release, and the fling decays", () => {
    let s = run(initialView(), [
      down(1, 0, 700, 0),
      move(1, 20, 630, 0),
      move(1, 40, 560, 0),
      { type: "up", pointerId: 1, t: 45 },
    ]);
    const v = explore(s).vel.x;
    expect(v).toBeCloseTo(140 / 0.04 / 7); // 3500 CSS px/s leftward -> view right
    const x0 = explore(s).pos.x;
    s = stepView(s, input(), 0.1);
    expect(explore(s).pos.x).toBeCloseTo(x0 + v * 0.1);
    expect(explore(s).vel.x).toBeCloseTo(v * Math.exp(-0.1 * INERTIA_DECAY));
    for (let i = 0; i < 200; i++) s = stepView(s, input(), 0.05);
    expect(explore(s).vel).toEqual({ x: 0, y: 0 });
  });

  it("doesn't fling after a pause before letting go", () => {
    const s = run(initialView(), [
      down(1, 0, 700, 0),
      move(1, 20, 600, 0),
      { type: "up", pointerId: 1, t: 200 },
    ]);
    expect(explore(s).vel).toEqual({ x: 0, y: 0 });
  });

  it("does not fling while the drag is held", () => {
    let s = run(initialView(), [down(1, 0, 100, 0), move(1, 20, 30, 0)]);
    const x = explore(s).pos.x;
    s = stepView(s, input(), 0.1);
    expect(explore(s).pos.x).toBe(x);
  });
});

describe("releaseVelocity", () => {
  it("measures the last 80 ms", () => {
    const v = releaseVelocity(
      [
        { t: 0, x: 0, y: 0 },
        { t: 100, x: 500, y: 0 }, // before the window
        { t: 140, x: 540, y: 20 },
        { t: 180, x: 580, y: 40 },
      ],
      185,
    );
    expect(v.x).toBeCloseTo(1000);
    expect(v.y).toBeCloseTo(500);
  });

  it("doesn't spike on events delivered bunched together", () => {
    // Three events stamped within 1 ms, covering 16 ms of real motion
    const v = releaseVelocity(
      [
        { t: 100, x: 0, y: 0 },
        { t: 100.5, x: 8, y: 0 },
        { t: 101, x: 16, y: 0 },
      ],
      102,
    );
    expect(v.x).toBeCloseTo(1000); // not 16 px / 1 ms = 16000
  });

  it("is zero with fewer than two recent samples", () => {
    expect(releaseVelocity([], 0)).toEqual({ x: 0, y: 0 });
    expect(releaseVelocity([{ t: 0, x: 0, y: 0 }], 5)).toEqual({ x: 0, y: 0 });
    expect(
      releaseVelocity(
        [
          { t: 0, x: 0, y: 0 },
          { t: 10, x: 50, y: 0 },
        ],
        200,
      ),
    ).toEqual({ x: 0, y: 0 });
  });
});

describe("keys", () => {
  it("sums held directions; Shift is fast", () => {
    expect(keyInput(["ArrowLeft", "w", "Shift"])).toEqual({
      x: -1,
      y: -1,
      fast: true,
    });
    expect(keyInput(["a", "d"])).toEqual({ x: 0, y: 0, fast: false });
  });

  it("moves the view at KEY_SPEED, x3 with Shift", () => {
    let s = run(initialView(), []);
    s = stepView(s, input({ keys: { x: 1, y: 0, fast: false } }), 0.1);
    expect(explore(s).pos.x).toBeCloseTo(70 / 7);
    s = stepView(s, input({ keys: { x: 0, y: 1, fast: true } }), 0.1);
    expect(explore(s).pos.y).toBeCloseTo(210 / 13);
  });
});
