import { describe, expect, it } from "vitest";
import {
  CLICK_SLOP_PX,
  isControl,
  isMapClick,
  isPageUi,
  type PointerAt,
} from "./mapClick";

// A stand-in element: its own tag and attributes, and its ancestors'
type Node = { tag: string; attrs?: string[] };
const el = (...path: Node[]) => ({
  closest(selector: string) {
    const parts = selector.split(",").map((s) => s.trim());
    const matches = (n: Node) =>
      parts.some((p) =>
        p.startsWith("[")
          ? (n.attrs ?? []).includes(p)
          : p === n.tag,
      );
    return path.find(matches) ?? null;
  },
});
const div = { tag: "div" };
const main = { tag: "main" };

describe("isPageUi", () => {
  it("treats the page's margins and gaps as the map", () => {
    expect(isPageUi(el(div, div, main))).toBe(false);
    expect(isPageUi(el(main))).toBe(false);
  });
  it("treats cards and everything in them as UI", () => {
    expect(isPageUi(el({ tag: "fieldset" }, div, main))).toBe(true);
    expect(isPageUi(el({ tag: "p" }, div, { tag: "fieldset" }, main))).toBe(
      true,
    );
    expect(isPageUi(el({ tag: "legend" }, { tag: "fieldset" }))).toBe(true);
  });
  it("treats controls and links anywhere, and marked areas, as UI", () => {
    expect(isPageUi(el({ tag: "a" }, main))).toBe(true);
    expect(isPageUi(el({ tag: "span" }, { tag: "button" }, main))).toBe(true);
    expect(isPageUi(el({ tag: "input" }))).toBe(true);
    expect(isPageUi(el(div, { tag: "div", attrs: ["[data-page-ui]"] }))).toBe(
      true,
    );
    expect(isPageUi(el({ tag: "div", attrs: ["[role=button]"] }))).toBe(true);
  });
  it("is false for non-elements", () => {
    expect(isPageUi(null)).toBe(false);
    expect(isPageUi({})).toBe(false); // e.g. window
  });
});

describe("isControl", () => {
  it("is controls and links, not cards or marked areas", () => {
    expect(isControl(el({ tag: "a" }))).toBe(true);
    expect(isControl(el({ tag: "p" }, { tag: "fieldset" }))).toBe(false);
    expect(isControl(el({ tag: "div", attrs: ["[data-page-ui]"] }))).toBe(
      false,
    );
  });
});

const at = (over: Partial<PointerAt> = {}): PointerAt => ({
  pointerId: 1,
  x: 100,
  y: 200,
  selection: false,
  ...over,
});

describe("isMapClick", () => {
  it("is a press and release in place", () => {
    expect(isMapClick(at(), at())).toBe(true);
  });
  it("allows a little wobble", () => {
    expect(isMapClick(at(), at({ x: 100 + CLICK_SLOP_PX }))).toBe(true);
    expect(isMapClick(at(), at({ x: 104, y: 205 }))).toBe(true);
  });
  it("is not a drag", () => {
    expect(isMapClick(at(), at({ x: 100 + CLICK_SLOP_PX + 1 }))).toBe(false);
    expect(isMapClick(at(), at({ x: 107, y: 207 }))).toBe(false);
  });
  it("needs the same pointer", () => {
    expect(isMapClick(at(), at({ pointerId: 2 }))).toBe(false);
  });
  it("is not making a text selection", () => {
    expect(isMapClick(at(), at({ selection: true }))).toBe(false);
  });
  it("is not dismissing a text selection", () => {
    expect(isMapClick(at({ selection: true }), at())).toBe(false);
  });
});
