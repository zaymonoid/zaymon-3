// Map labels: summit elevations, peak names with their meaning beneath, group
// names set in letter-spaced capitals across the peaks they name, and lake
// names set in the water.
//
//   ▲3 200 Nīlādri          T R I K Ū Ṭ A        ~~~Nīlasarovara~~~
//          blue rock        three summits        ~~~~blue lake~~~~~

import type { Lake, LakeTracker } from "./lakes";
import type { Namer, PeakGroup } from "./names";
import { findSummits, type FieldWindow } from "./terrain";

/** What a run of label text is; the shader picks its ink from this. */
export const LabelKind = {
  Name: 1, // elevation and name
  Gloss: 2, // a name's meaning
  Group: 3, // a group's name
  GroupGloss: 4,
  Lake: 5, // a lake's name
  LakeGloss: 6,
} as const;
export type LabelKind = (typeof LabelKind)[keyof typeof LabelKind];

/** One run of label text, in world cells. */
export type LabelRun = { x: number; y: number; text: string; kind: LabelKind };
/** Runs placed together, offset from one point */
type Block = { dx: number; dy: number; text: string; kind: LabelKind }[];

const elevationText = (e: number) =>
  "▲" + e.toLocaleString("en").replace(/,/g, " ");

const spaced = (name: string) =>
  name
    .toUpperCase()
    .split(" ")
    .map((w) => Array.from(w).join(" "))
    .join("   ");

const width = (s: string) => Array.from(s).length;

/**
 * Labels for the field window: the `count` highest summits, plus any other
 * summits of groups already labelled so a group shows all its peaks, a name
 * for each lake with room for one, and a name for each group. Nothing
 * overlaps (with a cell of space around).
 */
export function layoutLabels(
  field: FieldWindow,
  namer: Namer,
  ridge: number,
  sea: number,
  count: number,
  spacingCols = field.cols,
  lakes?: { found: Lake[]; tracker: LakeTracker },
): LabelRun[] {
  if (!count) return [];
  const { cols: W, rows: H, ox, oy, world } = field;

  const used = new Set<number>();
  const cellKey = (x: number, y: number) => (y + 1) * 8192 + x + 1;
  const runs: LabelRun[] = []; // window cells until the end
  // Place a block of runs (offsets from x, y) if it fits and clashes with nothing
  const place = (x: number, y: number, block: Block) => {
    for (const r of block) {
      const x0 = x + r.dx;
      const y0 = y + r.dy;
      if (x0 < 0 || x0 + width(r.text) > W || y0 < 0 || y0 >= H) return false;
      for (let i = -1; i <= width(r.text); i++)
        for (let d = -1; d <= 1; d++)
          if (used.has(cellKey(x0 + i, y0 + d))) return false;
    }
    for (const r of block) {
      const x0 = x + r.dx;
      const y0 = y + r.dy;
      for (let i = 0; i < width(r.text); i++) used.add(cellKey(x0 + i, y0));
      runs.push({ x: x0, y: y0, text: r.text, kind: r.kind });
    }
    return true;
  };

  const named = new Set<string>(); // peaks already labelled
  const groups = new Map<PeakGroup, { x: number; y: number }[]>(); // labelled members
  let placed = 0;
  for (const s of findSummits(field, ridge, sea, spacingCols)) {
    const tile = world.peakNear(s.x + ox, s.y + oy);
    const peak = tile && namer.peak(tile.i, tile.j);
    if (peak && named.has(peak.key)) continue; // a second summit of the same peak
    const group = peak && namer.group(peak);
    // Past the count, only the rest of a group already on the map
    if (placed >= count && !(group && groups.has(group))) continue;

    const elev = elevationText(s.elevation);
    const block: Block = [];
    if (peak) {
      const role = group?.roles.get(peak.key);
      const at = width(elev) + 1;
      block.push({
        dx: 0,
        dy: 0,
        text: `${elev} ${role ?? peak.name}`,
        kind: LabelKind.Name,
      });
      if (!role)
        block.push({ dx: at, dy: 1, text: peak.gloss, kind: LabelKind.Gloss });
    } else {
      block.push({ dx: 0, dy: 0, text: elev, kind: LabelKind.Name });
    }
    // The ▲ sits on the summit; shift left if the label would run off the edge
    const longest = Math.max(...block.map((r) => r.dx + width(r.text)));
    if (!place(Math.min(s.x, W - longest), s.y, block)) continue;
    placed++;
    if (peak) named.add(peak.key);
    if (group) {
      const at = groups.get(group) ?? [];
      at.push({ x: s.x, y: s.y });
      groups.set(group, at);
    }
  }

  // Lake names where the tracker found room in the water; the meaning beneath
  // only if that row is water too
  if (lakes)
    for (const L of lakes.found) {
      if (!L.label) continue;
      const { name, gloss } = namer.lake(L.ax, L.ay);
      const nw = width(name);
      const gw = width(gloss);
      const gx = L.label.x + Math.round((nw - gw) / 2);
      const block: Block = [{ dx: 0, dy: 0, text: name, kind: LabelKind.Lake }];
      if (lakes.tracker.waterRun(L.key, gx, L.label.y + 1, gw, 0))
        block.push({
          dx: gx - L.label.x,
          dy: 1,
          text: gloss,
          kind: LabelKind.LakeGloss,
        });
      place(L.label.x - ox, L.label.y - oy, block);
    }

  // Group names: centred on the labelled members
  // (only once two or more of its peaks are labelled: one alone reads as its name)
  groups.forEach((at, g) => {
    if (at.length < 2) return;
    const name = spaced(g.name);
    const nw = width(name);
    const gw = width(g.gloss);
    const cx = Math.round(at.reduce((t, p) => t + p.x, 0) / at.length + 4);
    const block: Block = [
      { dx: 0, dy: 0, text: name, kind: LabelKind.Group },
      {
        dx: Math.round((nw - gw) / 2),
        dy: 1,
        text: g.gloss,
        kind: LabelKind.GroupGloss,
      },
    ];
    const x = Math.max(
      0,
      Math.min(W - Math.max(nw, gw), cx - Math.round(nw / 2)),
    );
    const top = Math.min(...at.map((p) => p.y));
    const bottom = Math.max(...at.map((p) => p.y));
    // Between the peaks if there's room (a stacked pair), else above or below
    const mid = Math.round((top + bottom) / 2);
    for (const y of [mid, top - 3, bottom + 3, top - 5, bottom + 5])
      if (place(x, y, block)) break;
  });

  return runs.map((r) => ({ ...r, x: r.x + ox, y: r.y + oy }));
}
