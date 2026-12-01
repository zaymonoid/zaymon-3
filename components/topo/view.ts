// Where the view into the (infinite) world is, as a pure state machine.
//
// Positions are fractional world cells, so they mean the same thing at any
// device pixel ratio (browser zoom changes the cell size in device px, not
// where the view is); they become pixels only when drawn.
//
// In page mode the view is locked to the page scroll, so the map moves with
// the content: the top of the page sits at `home`. In explore mode the view is
// free: dragged (with a fling on release), panned with the wheel or trackpad,
// or moved with held keys. On return, wherever it was left becomes the new
// home: the page scrolls over that part of the map from then on.
//
// The shell turns DOM events into ViewEvents and calls stepView once a frame.

/** A point in the world, in (fractional) cells */
export type Cells = { x: number; y: number };

/** A pointer position (client CSS px) at an event time (ms) */
export type Sample = { t: number; x: number; y: number };

export type Drag = {
  /** The pointer doing the dragging; others are ignored */
  pointerId: number;
  /** Recent positions, newest last, for the release velocity */
  samples: Sample[];
};

export type ViewState = { home: Cells } & (
  | { mode: "page" }
  | { mode: "explore"; pos: Cells; vel: Cells; drag: Drag | null }
);

export type ViewEvent =
  | { type: "down"; pointerId: number; t: number; x: number; y: number }
  | {
      type: "move";
      pointerId: number;
      t: number;
      x: number;
      y: number;
      /** Buttons held; none means the pointerup was lost */
      buttons: number;
    }
  | { type: "up"; pointerId: number; t: number }
  | { type: "cancel"; pointerId: number }
  /** Wheel or trackpad pan, CSS px */
  | { type: "wheel"; dx: number; dy: number }
  /** The window lost focus: drop any drag */
  | { type: "blur" };

export type ViewInput = {
  exploring: boolean;
  /** Page scroll, CSS px */
  scrollY: number;
  /** Size of a cell, CSS px */
  cell: { w: number; h: number };
  /** Held movement keys: direction (-1..1 per axis), and whether Shift is down */
  keys: { x: number; y: number; fast: boolean };
  /** Pointer and wheel events since the last step, in order */
  events: ViewEvent[];
};

/** Held-key speed, CSS px per second (x3 with Shift) */
export const KEY_SPEED = 700;
/** Fling velocity decay, per second */
export const INERTIA_DECAY = 5;
/** Release velocity is measured over this much of the end of a drag, ms */
export const RELEASE_WINDOW_MS = 80;
/** Shortest span a release velocity is measured over, ms: events WebKit
 * delivers bunched together would otherwise give a huge velocity */
const MIN_RELEASE_SPAN_MS = 16;

/** A fling slower than this (cells per second) stops */
const STOP_SPEED = 0.05;

/** Movement keys, by KeyboardEvent.key: arrows and WASD */
export const MOVE_KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  a: [-1, 0],
  A: [-1, 0],
  ArrowRight: [1, 0],
  d: [1, 0],
  D: [1, 0],
  ArrowUp: [0, -1],
  w: [0, -1],
  W: [0, -1],
  ArrowDown: [0, 1],
  s: [0, 1],
  S: [0, 1],
};

/** The held-key input for a set of held KeyboardEvent.keys */
export function keyInput(held: Iterable<string>): ViewInput["keys"] {
  let x = 0;
  let y = 0;
  let fast = false;
  for (const k of Array.from(held)) {
    if (k === "Shift") fast = true;
    const d = MOVE_KEYS[k];
    if (d) {
      x += d[0];
      y += d[1];
    }
  }
  return { x, y, fast };
}

export const initialView = (): ViewState => ({
  home: { x: 0, y: 0 },
  mode: "page",
});

/** The view's top-left, in world cells */
export function viewCells(
  s: ViewState,
  scrollY: number,
  cell: { h: number },
): Cells {
  if (s.mode === "explore") return s.pos;
  return { x: s.home.x, y: s.home.y + scrollY / cell.h };
}

/**
 * A drag's velocity at release, CSS px per second, from its recent samples
 * (event times): the movement over the last RELEASE_WINDOW_MS. Zero if the
 * pointer rested that long before letting go.
 */
export function releaseVelocity(samples: Sample[], releaseT: number) {
  const recent = samples.filter((p) => p.t >= releaseT - RELEASE_WINDOW_MS);
  if (recent.length < 2) return { x: 0, y: 0 };
  const a = recent[0];
  const b = recent[recent.length - 1];
  const span = Math.max(MIN_RELEASE_SPAN_MS, b.t - a.t) / 1000;
  return { x: (b.x - a.x) / span, y: (b.y - a.y) / span };
}

/** Keep a sample and just enough history to measure a release velocity. */
const addSample = (samples: Sample[], p: Sample) =>
  samples.filter((q) => q.t >= p.t - RELEASE_WINDOW_MS).concat(p);

type Explore = Extract<ViewState, { mode: "explore" }>;

function applyEvent(s: Explore, e: ViewEvent, input: ViewInput): Explore {
  const { cell } = input;
  const drag = s.drag;
  switch (e.type) {
    case "down":
      if (drag) return s; // a second finger or button
      return {
        ...s,
        vel: { x: 0, y: 0 },
        drag: { pointerId: e.pointerId, samples: [{ t: e.t, x: e.x, y: e.y }] },
      };
    case "move": {
      if (!drag || e.pointerId !== drag.pointerId) return s;
      if (e.buttons === 0) return { ...s, drag: null }; // its pointerup was lost
      const last = drag.samples[drag.samples.length - 1];
      return {
        ...s,
        pos: {
          x: s.pos.x - (e.x - last.x) / cell.w,
          y: s.pos.y - (e.y - last.y) / cell.h,
        },
        drag: {
          ...drag,
          samples: addSample(drag.samples, { t: e.t, x: e.x, y: e.y }),
        },
      };
    }
    case "up": {
      if (!drag || e.pointerId !== drag.pointerId) return s;
      const v = releaseVelocity(drag.samples, e.t);
      // The view moves against the pointer (0 - v: no -0 when still)
      return {
        ...s,
        vel: { x: (0 - v.x) / cell.w, y: (0 - v.y) / cell.h },
        drag: null,
      };
    }
    case "cancel":
      if (!drag || e.pointerId !== drag.pointerId) return s;
      return { ...s, vel: { x: 0, y: 0 }, drag: null };
    case "wheel":
      return {
        ...s,
        pos: { x: s.pos.x + e.dx / cell.w, y: s.pos.y + e.dy / cell.h },
        vel: { x: 0, y: 0 },
      };
    case "blur":
      return { ...s, vel: { x: 0, y: 0 }, drag: null };
  }
}

/** The view after `dt` seconds of input. */
export function stepView(
  s: ViewState,
  input: ViewInput,
  dt: number,
): ViewState {
  const { exploring, scrollY, cell, keys } = input;
  if (!exploring) {
    if (s.mode === "page") return s;
    // The map stays where it was left; the page scrolls from there now
    return {
      mode: "page",
      home: { x: s.pos.x, y: s.pos.y - scrollY / cell.h },
    };
  }
  let e: Explore =
    s.mode === "explore"
      ? s
      : {
          home: s.home,
          mode: "explore",
          pos: viewCells(s, scrollY, cell),
          vel: { x: 0, y: 0 },
          drag: null,
        };
  for (const ev of input.events) e = applyEvent(e, ev, input);

  const speed = KEY_SPEED * (keys.fast ? 3 : 1) * dt;
  let { x, y } = e.pos;
  x += (keys.x * speed) / cell.w;
  y += (keys.y * speed) / cell.h;
  let vel = e.vel;
  if (!e.drag && (vel.x || vel.y)) {
    x += vel.x * dt;
    y += vel.y * dt;
    const decay = Math.exp(-dt * INERTIA_DECAY);
    vel = { x: vel.x * decay, y: vel.y * decay };
    // Stop once it no longer moves the map
    if (Math.hypot(vel.x, vel.y) < STOP_SPEED) vel = { x: 0, y: 0 };
  }
  return x === e.pos.x && y === e.pos.y && vel === e.vel
    ? e
    : { ...e, pos: { x, y }, vel };
}
