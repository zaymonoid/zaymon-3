// Lakes: connected bodies of water around the view, with ids that persist.
//
// Water is the shader's test: a cell is water when the mean height of its four
// corners is below sea level. A CornerWindow holds just those corner samples
// (one per cell) for the view plus a screen each side, so most lakes in view
// are seen whole; a lake that runs past it is left unnamed.
//
// Sea level and ridges animate, so lakes grow, shrink, merge and split. No
// function of the terrain at one moment names them stably (the lowest point
// hops between near-equal basins), so a LakeTracker carries ids from one label
// tick to the next by overlap. A lake seen for the first time is seeded from
// the low point reached by walking downhill on the smooth field, which doesn't
// depend on time, so it tends to get the same name it had before.

import { normAt, type TopoWorld } from "./terrain";

const mod = (v: number, n: number) => ((v % n) + n) % n;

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
    const { cw: W, ch: H } = this;
    const dx = ox - this.ox;
    const dy = oy - this.oy;
    if (!dx && !dy) return;
    const px = this.ox;
    const py = this.oy;
    this.ox = ox;
    this.oy = oy;
    if (Math.abs(dx) >= W || Math.abs(dy) >= H) return this.fill(ox, oy, W, H);
    if (dy > 0) this.fill(ox, py + H, W, dy);
    if (dy < 0) this.fill(ox, oy, W, -dy);
    const r0 = Math.max(oy, py);
    const r1 = Math.min(oy + H, py + H);
    if (dx > 0) this.fill(px + W, r0, dx, r1 - r0);
    if (dx < 0) this.fill(ox, r0, -dx, r1 - r0);
  }
}

export type Lake = {
  /** Stable identity: the point its name is hashed from, as "x,y" */
  key: string;
  ax: number; // that point, in world corners
  ay: number;
  cells: number;
  /** The whole lake is inside the corner window (else it may be bigger) */
  closed: boolean;
  /** Where the name goes (world cell of its first character), if it fits in water */
  label: { x: number; y: number } | null;
};

type Found = Lake & {
  id: number; // component number in this tick's mask
  x0: number; // bounds, window cells
  y0: number;
  x1: number;
  y1: number;
  minX: number; // lowest cell, window cells
  minY: number;
  cellList: Int32Array;
};

type Tick = {
  ox: number;
  oy: number;
  W: number;
  comp: Int32Array;
  lakes: Found[];
};

export type LakeOptions = {
  /** Width in cells of the name a lake with this identity point gets */
  nameWidth: (ax: number, ay: number) => number;
  /** Cells of water to keep either side of a name */
  pad?: number;
};

export class LakeTracker {
  private prev: Tick | null = null;

  /** Forget the previous tick (on resize, when the corner window is rebuilt). */
  reset() {
    this.prev = null;
  }

  /**
   * Lakes with water in a rectangle of world cells (x, y, w, h), which must lie
   * inside the corner window.
   */
  findLakes(
    cw: CornerWindow,
    x: number,
    y: number,
    w: number,
    h: number,
    ridge: number,
    sea: number,
    opts: LakeOptions,
  ): Lake[] {
    const { cols: W, rows: H, ox, oy, data } = cw;
    const pad = opts.pad ?? 1;
    const { min, max } = normAt(cw.world, ridge);
    const span = max - min || 1;
    const heightAt = (cx: number, cy: number) => {
      const i = cw.index(cx + ox, cy + oy);
      return (data[i] + (data[i + 1] - data[i]) * ridge - min) / span;
    };
    const smoothAt = (cx: number, cy: number) =>
      data[cw.index(cx + ox, cy + oy)];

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
    const lakes: Found[] = [];
    const sx0 = Math.max(0, x - ox);
    const sy0 = Math.max(0, y - oy);
    const sx1 = Math.min(W, x - ox + w);
    const sy1 = Math.min(H, y - oy + h);
    for (let sy = sy0; sy < sy1; sy++)
      for (let sx = sx0; sx < sx1; sx++) {
        const s = sy * W + sx;
        if (comp[s] !== -1 || !water(s)) continue;
        const id = lakes.length;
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
        lakes.push({
          id,
          key: "",
          ax: 0,
          ay: 0,
          cells: cells.length,
          closed: !edge,
          label: null,
          x0,
          y0,
          x1,
          y1,
          minX,
          minY: (lowest - minX) / W,
          cellList: Int32Array.from(cells),
        });
      }

    // --- Identity: each previous lake hands its id to the current lake it
    // overlaps most; in a merge the biggest predecessor's id wins
    const P = this.prev;
    const inherited = new Map<number, Found>(); // current id -> previous lake
    if (P && P.W === W && P.comp.length === comp.length) {
      const dx = ox - P.ox; // previous window cell = current cell + (dx, dy)
      const dy = oy - P.oy;
      const overlap = new Map<number, number>(); // cur * 65536 + prev -> cells
      for (const L of lakes)
        L.cellList.forEach((i) => {
          const px = (i % W) + dx;
          const py = Math.floor(i / W) + dy;
          if (px < 0 || py < 0 || px >= W || py >= H) return;
          const b = P.comp[py * W + px];
          if (b < 0) return;
          const k = L.id * 65536 + b;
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
        const q = P.lakes[b];
        const have = inherited.get(a);
        if (!have || have.cells < q.cells) inherited.set(a, q);
      });
    }
    const taken = new Set<string>();
    inherited.forEach((q, a) => {
      const L = lakes[a];
      L.key = q.key;
      L.ax = q.ax;
      L.ay = q.ay;
      taken.add(L.key);
    });

    // New lakes: walk downhill on the smooth field from the lowest cell's
    // lowest corner to a local minimum of the world
    for (const L of lakes) {
      if (L.key) continue;
      let bx = L.minX;
      let by = L.minY;
      let bv = Infinity;
      for (let k = 0; k < 4; k++) {
        const v = smoothAt(L.minX + (k & 1), L.minY + (k >> 1));
        if (v < bv) {
          bv = v;
          bx = L.minX + (k & 1);
          by = L.minY + (k >> 1);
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
      if (taken.has(`${bx + ox},${by + oy}`)) {
        bx = L.minX;
        by = L.minY;
      }
      L.ax = bx + ox;
      L.ay = by + oy;
      L.key = `${L.ax},${L.ay}`;
      taken.add(L.key);
    }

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
    for (const L of lakes) {
      if (!L.closed) continue;
      const nw = opts.nameWidth(L.ax, L.ay);
      if (L.cells < nw + 2 * pad) continue;
      const q = inherited.get(L.id);
      if (q && q.key === L.key && q.label) {
        if (fits(q.label.x - ox, q.label.y - oy, nw, L.id)) {
          L.label = q.label;
          continue;
        }
      }
      const pole = poleOf(L, inLake);
      let best = Infinity;
      for (let cy = L.y0; cy <= L.y1; cy++) {
        let run = 0;
        for (let cx = L.x0; cx <= L.x1 + 1; cx++) {
          if (cx <= L.x1 && comp[cy * W + cx] === L.id) {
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
              L.label = { x: at + ox, y: cy + oy };
            }
          }
          run = 0;
        }
      }
    }

    this.prev = { ox, oy, W, comp, lakes };
    return lakes;
  }

  /**
   * Whether a run of w world cells from (x, y) is all water of the lake with
   * this key, in the last tick, with `pad` cells of it either side.
   */
  waterRun(key: string, x: number, y: number, w: number, pad = 1) {
    const P = this.prev;
    if (!P) return false;
    const L = P.lakes.find((l) => l.key === key);
    if (!L) return false;
    const W = P.W;
    const H = P.comp.length / W;
    const cy = y - P.oy;
    if (cy < 0 || cy >= H) return false;
    for (let cx = x - P.ox - pad; cx < x - P.ox + w + pad; cx++)
      if (cx < 0 || cx >= W || P.comp[cy * W + cx] !== L.id) return false;
    return true;
  }
}

/** The point deepest inside a lake, by chamfer distance (cells 1 wide by 2 tall). */
function poleOf(
  L: Found,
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
