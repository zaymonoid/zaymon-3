import { describe, expect, it } from "vitest";
import { createNamer, type NamedPeak } from "./names";
import { defaultTopoSettings } from "./terrain";

const S = defaultTopoSettings(4242);

/** The first n grouped peaks found scanning tiles from the origin */
function groupedPeaks(namer: ReturnType<typeof createNamer>, n: number) {
  const out: NamedPeak[] = [];
  for (let j = 0; out.length < n; j++)
    for (let i = 0; i < 50 && out.length < n; i++) {
      const p = namer.peak(i, j);
      if (p && namer.group(p)) out.push(p);
    }
  return out;
}

describe("peak groups", () => {
  it("have one key, the anchor's, from any member", () => {
    const namer = createNamer(S);
    for (const p of groupedPeaks(namer, 20)) {
      const g = namer.group(p)!;
      for (const m of g.members) expect(namer.group(m)!.key).toBe(g.key);
      expect(g.members.map((m) => m.key)).toContain(g.key);
    }
  });

  it("keep their key when the cache is flushed", () => {
    const namer = createNamer(S);
    const [p] = groupedPeaks(namer, 1);
    const before = namer.group(p)!;
    // Enough other peaks to overflow the group cache
    for (let j = 1000; j < 1300; j++)
      for (let i = 0; i < 150; i++) {
        const q = namer.peak(i, j);
        if (q) namer.group(q);
      }
    const after = namer.group(p)!;
    expect(after).not.toBe(before); // recomputed...
    expect(after.key).toBe(before.key); // ...as the same group
    expect(after.name).toBe(before.name);
  });
});
