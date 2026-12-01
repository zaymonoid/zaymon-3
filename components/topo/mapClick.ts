// Clicking the map, outside the page's UI, starts exploring it.
//
// "The map" is whatever the pointer is over that isn't UI: the page margins,
// the gaps between cards, the empty space beside the content column. "UI" is
// the cards (a GlassCard is a <fieldset>) and everything in them, controls and
// links anywhere, and anything marked data-page-ui (the row of buttons).
//
// A click is a press and release of the same pointer, close together, that
// neither made a text selection nor dismissed one: dragging to select card
// text, or clicking beside a selection to clear it, doesn't start exploring.
// A touch that scrolls the page is cancelled by the browser (pointercancel),
// so only a tap gets here.

/** Controls: never the start of a map drag or click */
export const CONTROLS = "a, button, input, textarea, select, [role=button]";

/** Areas of UI other than controls: cards, and anything marked as UI */
export const UI_AREAS = "fieldset, label, [data-page-ui]";

/** The page's UI, as a selector: everything that isn't the map */
export const PAGE_UI = `${CONTROLS}, ${UI_AREAS}`;

/** How far (CSS px) a press may wander and still count as a click */
export const CLICK_SLOP_PX = 8;

/** Something to test against a selector: an Element, in the browser */
type Closest = { closest(selector: string): unknown };

const closestTo = (el: unknown, selector: string) =>
  !!el &&
  typeof (el as Closest).closest === "function" &&
  !!(el as Closest).closest(selector);

/** Whether an event target is (inside) a control */
export const isControl = (el: unknown) => closestTo(el, CONTROLS);

/** Whether an event target is (inside) the page's UI rather than the map */
export const isPageUi = (el: unknown) => closestTo(el, PAGE_UI);

/** A pointer at press or release, and whether text was selected then */
export type PointerAt = {
  pointerId: number;
  x: number;
  y: number;
  /** Some text was selected (non-empty selection) */
  selection: boolean;
};

/** Whether a press and release make a click on the map (both off the UI). */
export const isMapClick = (down: PointerAt, up: PointerAt) =>
  down.pointerId === up.pointerId &&
  Math.hypot(up.x - down.x, up.y - down.y) <= CLICK_SLOP_PX &&
  !down.selection &&
  !up.selection;
