import { atom } from "jotai";

/** "Explore" mode: the page UI is hidden and the background map can be explored freely. */
export const exploreModeAtom = atom(false);

/**
 * Whether the background map is drawing: false until WebGL is up, and while
 * it's missing or its context is lost. Exploring is only offered when true.
 */
export const mapAvailableAtom = atom(false);
