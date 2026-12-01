// Lakes: connected bodies of water around the view, with ids that persist.
//
// Water is the shader's test: a cell is water when the mean height of its four
// corners is below sea level. A CornerWindow holds just those corner samples
// (one per cell) for the view plus a screen each side, so most lakes in view
// are seen whole; a lake that runs past it is left unnamed.
//
// Sea level and ridges animate, so lakes grow, shrink, merge and split. No
// function of the terrain at one moment names them stably (the lowest point
// hops between near-equal basins), so each tick's LakeMap carries identities
// on to the next by overlap. A lake seen for the first time is seeded from
// the low point reached by walking downhill on the smooth field, which doesn't
// depend on time, so it tends to get the same name it had before.

import { exposedRects, mod, type Rect } from "./ring";
import { normAt, type TopoWorld } from "./terrain";

/** Corner samples [smooth, ridged] of a cols x rows window of cells, as a ring buffer. */
export class CornerWindow {
  readonly world: TopoWorld;
  readonly cols: number; // cells; there are cols + 1 corners across
  readonly rows: number;
  private readonly cw: number;
  private readonly ch: number;
  ox: number; // world cell of the top-left
  oy: number;
  readonly data: Float32Array;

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
    this.cw = cols + 1;
    this.ch = rows + 1;
    this.ox = ox;
    this.oy = oy;
    this.data = new Float32Array(this.cw * this.ch * 2);
    this.fill(ox, oy, this.cw, this.ch);
  }

  /** Index into `data` of world corner (wx, wy); it must be inside the window. */
  index(wx: number, wy: number) {
    return (mod(wy, this.ch) * this.cw + mod(wx, this.cw)) * 2;
  }

  private fill(x0: number, y0: number, w: number, h: number) {
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++)
        this.world.sample(x * 2, y * 4, this.data, this.index(x, y));
  }

  /** Move the window; samples only the newly exposed strips. */
  moveTo(ox: number, oy: number) {
    const rects = exposedRects(
      { x: this.ox, y: this.oy },
      { x: ox, y: oy },
      this.cw,
      this.ch,
    );
    this.ox = ox;
    this.oy = oy;
    for (const [x, y, w, h] of rects) this.fill(x, y, w, h);
  }
}

/** A body of water found in one tick. */
export type Lake = {
  /** Its component number in the LakeMap's `comp` */
  id: number;
  /** Stable identity: the world corner its name is hashed from */
  ax: number;
  ay: number;
  cells: number;
  /** The whole lake is inside the corner window (else it may be bigger) */
  closed: boolean;
  /** Where the name goes (world cell of its first character), if it fits in water */
  label: { x: number; y: number } | null;
};

/** The lakes of one tick, and which lake (if any) each cell of the corner window is in. */
export type LakeMap = {
  ox: number; // world cell of comp's top-left
  oy: number;
  W: number; // comp is W x H cells
  H: number;
  /** Lake id per cell, or -1 */
  comp: Int32Array;
  lakes: Lake[];
};

/** A connected body of water from the flood, before it has an identity. */
type Body = {
  id: number;
  cells: Int32Array; // window cell indices
  closed: boolean;
  x0: number; // bounds, window cells
  y0: number;
  x1: number;
  y1: number;
  minX: number; // lowest cell, window cells
  minY: number;
};

export type LakeOptions = {
  /** Width in cells of the name a lake with this identity point gets */
  nameWidth: (ax: number, ay: number) => number;
  /** Cells of water to keep either side of a name */
  pad?: number;
};

/**
 * Lakes with water in a rectangle of world cells (x, y, w, h), which must lie
 * inside the corner window. `prev` is the last tick's map: lakes that overlap
 * one of its lakes keep that lake's identity (and its label, while it fits).
 */
export function findLakes(
  cw: CornerWindow,
  [x, y, w, h]: Rect,
  ridge: number,
  sea: number,
  opts: LakeOptions,
  prev: LakeMap | null,
): LakeMap {
  const { cols: W, rows: H, ox, oy, data } = cw;
  const pad = opts.pad ?? 1;
  const { min, max } = normAt(cw.world, ridge);
  const span = max - min || 1;
  const heightAt = (cx: number, cy: number) => {
    const i = cw.index(cx + ox, cy + oy);
    return (data[i] + (data[i + 1] - data[i]) * ridge - min) / span;
  };
  const smoothAt = (cx: number, cy: number) => data[cw.index(cx + ox, cy + oy)];

  // Cell means (the shader's water test), computed lazily: the flood only
  // touches lakes in the rectangle and their shores
  const means = new Float32Array(W * H).fill(NaN);
  const mean = (i: number) => {
    let v = means[i];
    if (v !== v) {
      const cx = i % W;
      const cy = (i - cx) / W;
      v = means[i] =
        (heightAt(cx, cy) +
          heightAt(cx + 1, cy) +
          heightAt(cx, cy + 1) +
          heightAt(cx + 1, cy + 1)) /
        4;
    }
    return v;
  };
  const water = (i: number) => mean(i) < sea;

  // --- 4-connected flood from each unvisited water cell in the rectangle
  const comp = new Int32Array(W * H).fill(-1);
  const stack = new Int32Array(W * H);
  const bodies: Body[] = [];
  const sx0 = Math.max(0, x - ox);
  const sy0 = Math.max(0, y - oy);
  const sx1 = Math.min(W, x - ox + w);
  const sy1 = Math.min(H, y - oy + h);
  for (let sy = sy0; sy < sy1; sy++)
    for (let sx = sx0; sx < sx1; sx++) {
      const s = sy * W + sx;
      if (comp[s] !== -1 || !water(s)) continue;
      const id = bodies.length;
      const cells: number[] = [];
      let sp = 0;
      let edge = false;
      let lowest = s;
      let x0 = W;
      let y0 = H;
      let x1 = -1;
      let y1 = -1;
      stack[sp++] = s;
      comp[s] = id;
      const visit = (j: number) => {
        if (comp[j] === -1 && water(j)) {
          comp[j] = id;
          stack[sp++] = j;
        }
      };
      while (sp) {
        const i = stack[--sp];
        cells.push(i);
        const cx = i % W;
        const cy = (i - cx) / W;
        if (cx < x0) x0 = cx;
        if (cx > x1) x1 = cx;
        if (cy < y0) y0 = cy;
        if (cy > y1) y1 = cy;
        if (means[i] < means[lowest]) lowest = i;
        if (cx === 0 || cy === 0 || cx === W - 1 || cy === H - 1) edge = true;
        if (cx > 0) visit(i - 1);
        if (cx < W - 1) visit(i + 1);
        if (cy > 0) visit(i - W);
        if (cy < H - 1) visit(i + W);
      }
      const minX = lowest % W;
      bodies.push({
        id,
        cells: Int32Array.from(cells),
        closed: !edge,
        x0,
        y0,
        x1,
        y1,
        minX,
        minY: (lowest - minX) / W,
      });
    }

  // --- Identity: each previous lake hands itself on to the current body it
  // overlaps most; in a merge the biggest predecessor wins
  const inherited = new Map<number, Lake>(); // body id -> previous lake
  if (prev && prev.W === W && prev.H === H) {
    const dx = ox - prev.ox; // previous window cell = current cell + (dx, dy)
    const dy = oy - prev.oy;
    const overlap = new Map<number, number>(); // cur * 65536 + prev -> cells
    for (const B of bodies)
      B.cells.forEach((i) => {
        const px = (i % W) + dx;
        const py = Math.floor(i / W) + dy;
        if (px < 0 || py < 0 || px >= W || py >= H) return;
        const b = prev.comp[py * W + px];
        if (b < 0) return;
        const k = B.id * 65536 + b;
        overlap.set(k, (overlap.get(k) ?? 0) + 1);
      });
    const successor = new Map<number, [number, number]>(); // prev -> [cur, cells]
    overlap.forEach((n, k) => {
      const a = Math.floor(k / 65536);
      const b = k % 65536;
      const s = successor.get(b);
      if (!s || s[1] < n) successor.set(b, [a, n]);
    });
    successor.forEach(([a], b) => {
      const q = prev.lakes[b];
      const have = inherited.get(a);
      if (!have || have.cells < q.cells) inherited.set(a, q);
    });
  }

  // --- Anchors: inherited, or for a new lake, the end of a walk downhill on
  // the smooth field from its lowest cell's lowest corner to a local minimum
  // of the world. Inherited anchors are claimed first.
  const taken: { ax: number; ay: number }[] = [];
  inherited.forEach((q) => taken.push(q));
  const isTaken = (ax: number, ay: number) =>
    taken.some((t) => t.ax === ax && t.ay === ay);
  const anchorOf = (B: Body) => {
    const q = inherited.get(B.id);
    if (q) return { ax: q.ax, ay: q.ay };
    let bx = B.minX;
    let by = B.minY;
    let bv = Infinity;
    for (let k = 0; k < 4; k++) {
      const v = smoothAt(B.minX + (k & 1), B.minY + (k >> 1));
      if (v < bv) {
        bv = v;
        bx = B.minX + (k & 1);
        by = B.minY + (k >> 1);
      }
    }
    for (let step = 0; step < 2000; step++) {
      let nx = bx;
      let ny = by;
      for (let ky = -1; ky <= 1; ky++)
        for (let kx = -1; kx <= 1; kx++) {
          const xx = bx + kx;
          const yy = by + ky;
          if (xx < 0 || yy < 0 || xx > W || yy > H) continue;
          const v = smoothAt(xx, yy);
          if (v < bv) {
            bv = v;
            nx = xx;
            ny = yy;
          }
        }
      if (nx === bx && ny === by) break;
      bx = nx;
      by = ny;
    }
    // Two lakes can drain to one low point (a split, or a walk that leaves
    // its lake); the second takes its own lowest cell instead
    if (isTaken(bx + ox, by + oy)) {
      bx = B.minX;
      by = B.minY;
    }
    const anchor = { ax: bx + ox, ay: by + oy };
    taken.push(anchor);
    return anchor;
  };

  // --- Placement: the row run nearest the lake's pole of inaccessibility
  // that holds the name with `pad` cells of water each side; kept where it
  // was while it still fits
  const inLake = (cx: number, cy: number, id: number) =>
    cx >= 0 && cy >= 0 && cx < W && cy < H && comp[cy * W + cx] === id;
  const fits = (x0: number, cy: number, nw: number, id: number) => {
    for (let cx = x0 - pad; cx < x0 + nw + pad; cx++)
      if (!inLake(cx, cy, id)) return false;
    return true;
  };
  const labelOf = (B: Body, nw: number) => {
    const q = inherited.get(B.id);
    if (q?.label && fits(q.label.x - ox, q.label.y - oy, nw, B.id))
      return q.label;
    const pole = poleOf(B, inLake);
    let best = Infinity;
    let label: Lake["label"] = null;
    for (let cy = B.y0; cy <= B.y1; cy++) {
      let run = 0;
      for (let cx = B.x0; cx <= B.x1 + 1; cx++) {
        if (cx <= B.x1 && comp[cy * W + cx] === B.id) {
          run++;
          continue;
        }
        if (run >= nw + 2 * pad) {
          // Range of first characters that fit in this run; take the one
          // that centres the name nearest the pole
          const lo = cx - run + pad;
          const hi = cx - pad - nw;
          const at = Math.max(lo, Math.min(hi, Math.round(pole.x - nw / 2)));
          const d = Math.hypot(at + nw / 2 - pole.x, (cy - pole.y) * 2);
          if (d < best) {
            best = d;
            label = { x: at + ox, y: cy + oy };
          }
        }
        run = 0;
      }
    }
    return label;
  };

  const lakes = bodies.map((B): Lake => {
    const { ax, ay } = anchorOf(B);
    const lake = {
      id: B.id,
      ax,
      ay,
      cells: B.cells.length,
      closed: B.closed,
    };
    if (!B.closed) return { ...lake, label: null };
    const nw = opts.nameWidth(ax, ay);
    if (lake.cells < nw + 2 * pad) return { ...lake, label: null };
    return { ...lake, label: labelOf(B, nw) };
  });
  return { ox, oy, W, H, comp, lakes };
}

/**
 * Whether a run of w world cells from (x, y) is all water of lake `id` in a
 * map, with `pad` cells of it either side.
 */
export function waterRun(
  map: LakeMap,
  id: number,
  x: number,
  y: number,
  w: number,
  pad = 1,
) {
  const { W, H, comp } = map;
  const cy = y - map.oy;
  if (cy < 0 || cy >= H) return false;
  for (let cx = x - map.ox - pad; cx < x - map.ox + w + pad; cx++)
    if (cx < 0 || cx >= W || comp[cy * W + cx] !== id) return false;
  return true;
}

/** The point deepest inside a lake, by chamfer distance (cells 1 wide by 2 tall). */
function poleOf(
  L: Body,
  inLake: (x: number, y: number, id: number) => boolean,
) {
  const X0 = L.x0 - 1;
  const Y0 = L.y0 - 1;
  const bw = L.x1 - L.x0 + 3;
  const bh = L.y1 - L.y0 + 3;
  const d = new Float32Array(bw * bh);
  const diag = Math.hypot(1, 2);
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++)
      d[y * bw + x] = inLake(x + X0, y + Y0, L.id) ? 1e9 : 0;
  for (let y = 1; y < bh - 1; y++)
    for (let x = 1; x < bw - 1; x++) {
      const i = y * bw + x;
      if (d[i])
        d[i] = Math.min(
          d[i],
          d[i - 1] + 1,
          d[i - bw] + 2,
          d[i - bw - 1] + diag,
          d[i - bw + 1] + diag,
        );
    }
  let best = -1;
  let px = 0;
  let py = 0;
  for (let y = bh - 2; y >= 1; y--)
    for (let x = bw - 2; x >= 1; x--) {
      const i = y * bw + x;
      if (!d[i]) continue;
      d[i] = Math.min(
        d[i],
        d[i + 1] + 1,
        d[i + bw] + 2,
        d[i + bw + 1] + diag,
        d[i + bw - 1] + diag,
      );
      if (d[i] > best) {
        best = d[i];
        px = x + X0;
        py = y + Y0;
      }
    }
  return { x: px, y: py };
}
