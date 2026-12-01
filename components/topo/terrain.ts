// ASCII topographic terrain, infinite in every direction.
//
// The height at any point is a blend of two noise fields:
//   h = (1 - ridge) * smooth + ridge * ridged  (+ peaks, folded into both)
// Because that blend is linear in `ridge`, both fields are sampled on the CPU and
// the shader mixes them every frame, so ridges and sea level can animate for free.
//
// Everything is a pure function of world position: noise, domain warp, and
// peaks (hashed per tile). A FieldWindow holds the samples for the part of the
// world on screen and slides over it, computing only the newly visible strip.

import { exposedRects, mod, type Rect } from "./ring";

export type TopoSettings = {
  seed: number;
  size: number; // feature size, in cells
  oct: number;
  rough: number;
  warp: number;
  peakChance: number; // chance that a peak tile holds a peak, 0..1
  peakTile: number; // peak tile size, in cells
  peakH: number;
  peakW: number;
  levels: number;
  index: number;
  maxE: number;
};

/** How many summits to label in a view this many cells wide. */
export const labelCount = (cols: number) => Math.max(3, Math.round(cols / 50));

export const defaultTopoSettings = (seed: number): TopoSettings => ({
  seed,
  size: 60,
  oct: 4,
  rough: 50,
  warp: 25,
  peakChance: 0.55,
  peakTile: 80,
  peakH: 80,
  peakW: 18,
  levels: 12,
  index: 5,
  maxE: 3200,
});

const NORM_STEPS = 32;

function rng(s: number) {
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Integer hash -> 0..1, for per-tile peaks
export function hash3(x: number, y: number, z: number) {
  let h =
    Math.imul(x, 374761393) +
    Math.imul(y, 668265263) +
    Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(seed: number) {
  const r = rng(seed);
  const v = new Float32Array(256);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    v[i] = r();
    p[i] = i;
  }
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  const L = (i: number, j: number) => v[p[(p[i & 255] + j) & 255]];
  const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const u = f(x - xi);
    const w = f(y - yi);
    const a = L(xi, yi);
    const b = L(xi + 1, yi);
    const c = L(xi, yi + 1);
    const d = L(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
  };
}

/** The peak of a tile, as hashed from the tile and seed. */
export type TilePeak = {
  /** Centre, in tiles of peak space (x, y * 2 in cells, divided by peakTile) */
  cx: number;
  cy: number;
  /** Relative height, 0.6..1 (scaled by peakH) */
  height: number;
  /** Relative width, 0..1 (narrow to broad; scaled to peakW * 0.7..1.3) */
  width: number;
};

/**
 * The peak in tile (i, j), or null if the tile has none. The one source of
 * a peak's placement and size: the terrain and the names both read it.
 */
export function tilePeak(
  S: TopoSettings,
  i: number,
  j: number,
): TilePeak | null {
  if (hash3(i, j, S.seed) >= S.peakChance) return null;
  return {
    cx: i + 0.15 + 0.7 * hash3(i, j, S.seed + 1),
    cy: j + 0.15 + 0.7 * hash3(i, j, S.seed + 2),
    height: 0.6 + 0.4 * hash3(i, j, S.seed + 3),
    width: hash3(i, j, S.seed + 4),
  };
}

export type TopoWorld = {
  settings: TopoSettings;
  /** Writes [smooth, ridged] for a sample point, in braille-dot units (2 per cell across, 4 down). */
  sample: (wx: number, wy: number, out: Float32Array, i: number) => void;
  /** The tile of the peak nearest a world cell, if the cell is on its slopes */
  peakNear: (cx: number, cy: number) => { i: number; j: number } | null;
  lo: number; // packing range
  hi: number;
  norm: { min: number; max: number }[]; // normalisation of the blend, per ridge step
};

export function createWorld(S: TopoSettings): TopoWorld {
  const n = valueNoise(S.seed);
  const nw1 = valueNoise(S.seed + 101);
  const nw2 = valueNoise(S.seed + 202);
  const sc = 1 / S.size;
  const pers = S.rough / 100;
  const wk = (S.warp / 100) * S.size * 0.9;
  const T = S.peakTile;

  // Peaks: at most one per tile (see tilePeak). Coordinates are (x, y * 2) in
  // cells, which corrects for the cell aspect.
  const peakAt = (px: number, py: number) => {
    const tx = Math.floor(px / T);
    const ty = Math.floor(py / T);
    let h = 0;
    for (let j = ty - 1; j <= ty + 1; j++) {
      for (let i = tx - 1; i <= tx + 1; i++) {
        const p = tilePeak(S, i, j);
        if (!p) continue;
        const ph = (S.peakH / 100) * p.height;
        const pw = S.peakW * (0.7 + 0.6 * p.width);
        const dx = px - p.cx * T;
        const dy = py - p.cy * T;
        h += ph * Math.exp(-(dx * dx + dy * dy) / (2 * pw * pw));
      }
    }
    return h;
  };

  const peakNear = (cx: number, cy: number) => {
    const px = cx;
    const py = cy * 2;
    const tx = Math.floor(px / T);
    const ty = Math.floor(py / T);
    let best: { i: number; j: number } | null = null;
    let bestD = Infinity;
    for (let j = ty - 1; j <= ty + 1; j++) {
      for (let i = tx - 1; i <= tx + 1; i++) {
        const p = tilePeak(S, i, j);
        if (!p) continue;
        const dx = px - p.cx * T;
        const dy = py - p.cy * T;
        const pw = S.peakW * (0.7 + 0.6 * p.width);
        // Within ~1.5 sigma: the summit is this peak's, not just noise nearby
        const d = (dx * dx + dy * dy) / (pw * pw);
        if (d < 2.25 && d < bestD) {
          bestD = d;
          best = { i, j };
        }
      }
    }
    return best;
  };

  const sample = (wx: number, wy: number, out: Float32Array, i: number) => {
    const x = wx / 2;
    const y = wy / 4;
    let px = x;
    let py = y * 2;
    if (wk) {
      px += (nw1(x * sc * 0.6, py * sc * 0.6) - 0.5) * wk * 2;
      py += (nw2(x * sc * 0.6 + 9, py * sc * 0.6 + 9) - 0.5) * wk * 2;
    }
    let a = 0;
    let b = 0;
    let amp = 1;
    let fr = sc;
    let tot = 0;
    for (let o = 0; o < S.oct; o++) {
      const v = n(px * fr + o * 17.3, py * fr - o * 9.1);
      let rv = 1 - Math.abs(2 * v - 1);
      rv *= rv;
      a += v * amp;
      b += rv * amp;
      tot += amp;
      amp *= pers;
      fr *= 2;
    }
    const peak = peakAt(x, y * 2);
    out[i] = a / tot + peak;
    out[i + 1] = b / tot + peak;
  };

  // A fixed normalisation for the whole world, so contours don't rescale as
  // the view moves: robust min/max (0.2nd / 99.8th percentile) of a large random
  // sample, per ridge step.
  const r = rng(S.seed + 999);
  const N = 20000;
  const span = 6000; // cells
  const pts = new Float32Array(N * 2);
  for (let k = 0; k < N; k++)
    sample(r() * span * 2, r() * span * 4, pts, k * 2);
  let lo = Infinity;
  let hi = -Infinity;
  for (let k = 0; k < N * 2; k++) {
    lo = Math.min(lo, pts[k]);
    hi = Math.max(hi, pts[k]);
  }
  const norm: { min: number; max: number }[] = [];
  const blend = new Float32Array(N);
  for (let s = 0; s <= NORM_STEPS; s++) {
    const R = s / NORM_STEPS;
    for (let k = 0; k < N; k++)
      blend[k] = pts[k * 2] + (pts[k * 2 + 1] - pts[k * 2]) * R;
    blend.sort();
    norm.push({
      min: blend[Math.floor(N * 0.002)],
      max: blend[Math.floor(N * 0.998)],
    });
  }
  // Unsampled extremes can exceed the sample's range; leave headroom for packing.
  const pad = (hi - lo) * 0.25;
  return { settings: S, sample, peakNear, lo: lo - pad, hi: hi + pad, norm };
}

export function normAt(world: TopoWorld, ridge: number) {
  const s = Math.max(0, Math.min(1, ridge)) * NORM_STEPS;
  const i = Math.min(NORM_STEPS - 1, Math.floor(s));
  const f = s - i;
  const a = world.norm[i];
  const b = world.norm[i + 1];
  return { min: a.min + (b.min - a.min) * f, max: a.max + (b.max - a.max) * f };
}

/** A rectangle of ring-buffer samples to upload: x, y, width, height. */
export type SampleRect = Rect;

/**
 * The samples for a cols x rows window of the world whose top-left cell is
 * (ox, oy), stored as a ring buffer: world sample (wx, wy) lives at
 * (wx mod width, wy mod height). Moving the window only samples the newly
 * exposed strips, and only those strips need uploading. Interleaved
 * [smooth, ridged] per sample.
 */
export class FieldWindow {
  readonly world: TopoWorld;
  readonly cols: number;
  readonly rows: number;
  readonly width: number; // cols * 2 + 1 samples
  readonly height: number; // rows * 4 + 1 samples
  ox: number;
  oy: number;
  readonly data: Float32Array;
  /** Ring-space rectangles changed since the last takeDirty() */
  private dirty: SampleRect[] = [];

  constructor(
    world: TopoWorld,
    cols: number,
    rows: number,
    ox: number,
    oy: number,
  ) {
    this.world = world;
    this.cols = cols;
    this.rows = rows;
    this.width = cols * 2 + 1;
    this.height = rows * 4 + 1;
    this.ox = ox;
    this.oy = oy;
    this.data = new Float32Array(this.width * this.height * 2);
    this.fillWorld(ox * 2, oy * 4, this.width, this.height);
  }

  /** Index into `data` of a sample, in window-relative sample coordinates. */
  index(fx: number, fy: number) {
    const x = mod(this.ox * 2 + fx, this.width);
    const y = mod(this.oy * 4 + fy, this.height);
    return (y * this.width + x) * 2;
  }

  // Sample a world-space rectangle into the ring, and mark it dirty.
  private fillWorld(wx0: number, wy0: number, w: number, h: number) {
    const { width: W, height: H, data, world } = this;
    for (let wy = wy0; wy < wy0 + h; wy++) {
      const row = mod(wy, H) * W;
      for (let wx = wx0; wx < wx0 + w; wx++)
        world.sample(wx, wy, data, (row + mod(wx, W)) * 2);
    }
    // Mark the ring-space rectangle(s); a span can wrap, giving up to 2 per axis
    const spans = (v0: number, len: number, n: number): [number, number][] => {
      if (len >= n) return [[0, n]];
      const s = mod(v0, n);
      return s + len <= n
        ? [[s, len]]
        : [
            [s, n - s],
            [0, len - (n - s)],
          ];
    };
    for (const [x, xw] of spans(wx0, w, W))
      for (const [y, yh] of spans(wy0, h, H)) this.dirty.push([x, y, xw, yh]);
  }

  /** Move the window; samples only what wasn't already covered. */
  moveTo(ox: number, oy: number) {
    if (ox === this.ox && oy === this.oy) return false;
    const { width: W, height: H } = this;
    const rects = exposedRects(
      { x: this.ox * 2, y: this.oy * 4 },
      { x: ox * 2, y: oy * 4 },
      W,
      H,
    );
    this.ox = ox;
    this.oy = oy;
    // A jump of a whole window resamples all of it; earlier changes are moot
    if (rects.length === 1 && rects[0][2] === W && rects[0][3] === H)
      this.dirty = [];
    for (const [x, y, w, h] of rects) this.fillWorld(x, y, w, h);
    return true;
  }

  /** Changed ring-space rectangles since the last call. */
  takeDirty() {
    const d = this.dirty;
    this.dirty = [];
    return d;
  }

  /** A ring-space rectangle packed as 16-bit values in RGBA8: rg = smooth, ba = ridged. */
  pack([x0, y0, w, h]: SampleRect) {
    const { data, world, width: W } = this;
    const out = new Uint8Array(w * h * 4);
    const span = world.hi - world.lo || 1;
    const q = (v: number) =>
      Math.round(Math.max(0, Math.min(1, (v - world.lo) / span)) * 65535);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = ((y0 + y) * W + x0 + x) * 2;
        const o = (y * w + x) * 4;
        const a = q(data[i]);
        const b = q(data[i + 1]);
        out[o] = a >> 8;
        out[o + 1] = a & 255;
        out[o + 2] = b >> 8;
        out[o + 3] = b & 255;
      }
    }
    return out;
  }
}

export type Summit = { x: number; y: number; h: number; elevation: number };

/**
 * Local maxima high enough to label, in window cells, highest first. Each is
 * the highest point within a box that scales with the view's width.
 */
export function findSummits(
  field: FieldWindow,
  ridge: number,
  sea: number,
  spacingCols = field.cols,
): Summit[] {
  const S = field.world.settings;
  const { cols: W, rows: H, data } = field;
  const { min, max } = normAt(field.world, ridge);
  const span = max - min || 1;
  const G = (x: number, y: number) => {
    const i = field.index(x * 2, y * 4);
    const h = data[i] + (data[i + 1] - data[i]) * ridge;
    return (h - min) / span;
  };

  const rx = Math.max(4, Math.round(spacingCols / 14));
  const ry = Math.max(2, Math.round(rx / 2));
  const out: Summit[] = [];
  for (let y = 1; y < H; y++) {
    for (let x = 1; x < W; x++) {
      const h = G(x, y);
      if (h < sea + (1 - sea) * 0.35) continue;
      // Cheap 4-neighbour test first; most cells fail it.
      if (
        G(x - 1, y) > h ||
        G(x + 1, y) > h ||
        G(x, y - 1) > h ||
        G(x, y + 1) > h
      )
        continue;
      let ok = true;
      for (let dy = -ry; dy <= ry && ok; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy > H) continue;
        for (let dx = -rx; dx <= rx; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx > W || (!dx && !dy)) continue;
          if (G(xx, yy) > h) {
            ok = false;
            break;
          }
        }
      }
      if (ok)
        out.push({
          x,
          y,
          h,
          elevation: Math.round(((h - sea) / (1 - sea)) * S.maxE),
        });
    }
  }
  return out.sort((p, q) => q.h - p.h);
}
