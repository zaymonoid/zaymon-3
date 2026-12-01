// The glyph atlas: every character the map draws, rendered once into a
// texture at the current cell size, and the encoding of label text into atlas
// slots for the cell pass.

import { LABEL_STYLE, type LabelRun, type LabelStyle } from "./labels";
import { nameCharacters } from "./names";

export const ATLAS_COLS = 32;
export const FONT_STACK =
  '"Iosevka SS05", Menlo, "DejaVu Sans Mono", monospace';
/** Every character label text can use (elevations, names, meanings), besides the space */
export const LABEL_CHARS = ["▲", ...nameCharacters()];
const WATER_GLYPHS = ["~", "≈", "·"];

// Atlas layout: 0-255 braille, 256-511 bold braille (index contours), then
// label characters in bold and in regular, then water glyphs.
export type Atlas = {
  canvas: HTMLCanvasElement;
  rows: number;
  /** Atlas slot of each label character, by weight */
  labels: Record<LabelStyle["weight"], Map<string, number>>;
  water: number[];
};

export function buildAtlas(
  cellW: number,
  cellH: number,
  fontPx: number,
): Atlas {
  const glyphs: [string, number][] = [];
  for (let b = 0; b < 256; b++)
    glyphs.push([String.fromCharCode(0x2800 + b), 400]);
  for (let b = 0; b < 256; b++)
    glyphs.push([String.fromCharCode(0x2800 + b), 700]);
  const bold = new Map<string, number>();
  const regular = new Map<string, number>();
  for (const ch of LABEL_CHARS) bold.set(ch, glyphs.push([ch, 700]) - 1);
  for (const ch of LABEL_CHARS) regular.set(ch, glyphs.push([ch, 400]) - 1);
  const water = WATER_GLYPHS.map((ch) => glyphs.push([ch, 400]) - 1);

  const rows = Math.ceil(glyphs.length / ATLAS_COLS);
  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_COLS * cellW;
  canvas.height = rows * cellH;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  glyphs.forEach(([ch, weight], i) => {
    const x = (i % ATLAS_COLS) * cellW;
    const y = Math.floor(i / ATLAS_COLS) * cellH;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, cellW, cellH);
    ctx.clip();
    ctx.font = `${weight} ${fontPx}px ${FONT_STACK}`;
    ctx.fillText(ch, x + cellW / 2, y + cellH / 2);
    ctx.restore();
  });
  return { canvas, rows, labels: { 700: bold, 400: regular }, water };
}

// Label runs are in world cells; write the ones in view, relative to its top-left cell
export function encodeLabels(
  cols: number,
  rows: number,
  vx: number,
  vy: number,
  runs: LabelRun[],
  atlas: Atlas,
) {
  const data = new Uint8Array(cols * rows * 4);
  for (const run of runs) {
    const y = run.y - vy;
    if (y < 0 || y >= rows) continue;
    const slots = atlas.labels[LABEL_STYLE[run.kind].weight];
    // A blank cell either side keeps contour dots off the first and last letters
    const chars = [" ", ...Array.from(run.text), " "];
    chars.forEach((ch, k) => {
      const x = run.x - vx + k - 1;
      if (x < 0 || x >= cols) return;
      const i = (y * cols + x) * 4;
      if (ch === " " && data[i + 1]) return; // don't blank a neighbouring label
      // Spaces stay blank, but hide the contours
      let g = ch === " " ? 0 : slots.get(ch);
      if (g === undefined) {
        // A character missing from the atlas would silently draw as a blank
        if (process.env.NODE_ENV !== "production")
          throw new Error(
            `Label character "${ch}" (U+${ch.codePointAt(0)!.toString(16).toUpperCase()}) is not in the glyph atlas, in "${run.text}". Add it to nameCharacters().`,
          );
        g = 0;
      }
      data[i] = g & 255;
      data[i + 1] = run.kind;
      data[i + 3] = g >> 8;
    });
  }
  return data;
}
