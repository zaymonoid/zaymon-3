// Every character a label can contain must have a glyph in the atlas, or it
// draws as a blank. Generate names widely (peaks, groups, lakes including the
// rare legends) and check each character against LABEL_CHARS.
import { describe, expect, it } from "vitest";
import { LABEL_CHARS } from "./atlas";
import { elevationText, spaced } from "./labels";
import { LEGENDS } from "./lexicon";
import { createNamer } from "./names";
import { defaultTopoSettings } from "./terrain";

const covered = new Set(LABEL_CHARS.concat(" "));
const missing = (texts: Iterable<string>) => {
  const out = new Map<string, string>(); // character -> a text using it
  for (const t of Array.from(texts))
    for (const ch of Array.from(t)) if (!covered.has(ch)) out.set(ch, t);
  return Array.from(out.entries());
};

describe("glyph atlas", () => {
  it("covers every elevation", () => {
    const S = defaultTopoSettings(0);
    const texts: string[] = [];
    for (let e = -S.maxE; e <= S.maxE * 2; e++) texts.push(elevationText(e));
    expect(missing(texts)).toEqual([]);
  });

  for (const seed of [1, 4242, 90210]) {
    it(`covers generated names (seed ${seed})`, () => {
      const namer = createNamer(defaultTopoSettings(seed));
      const texts = new Set<string>();
      let legends = 0;
      for (let j = -120; j < 120; j++)
        for (let i = -120; i < 120; i++) {
          const p = namer.peak(i, j);
          if (p) {
            texts.add(p.name).add(p.gloss);
            const g = namer.group(p);
            if (g) {
              texts.add(spaced(g.name)).add(g.gloss);
              g.roles.forEach((r) => texts.add(r));
            }
          }
          // Lakes are keyed by world corners; spread them out
          const l = namer.lake(i * 37 + j, j * 23 - i);
          texts.add(l.name).add(l.gloss);
          if (LEGENDS[l.tongue].some(([n]) => n === l.name)) legends++;
        }
      expect(legends).toBeGreaterThan(100); // the rare path was exercised
      expect(missing(texts)).toEqual([]);
    });
  }
});
