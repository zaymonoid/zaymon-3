# components/topo: the background topo map

An infinite ASCII/braille topographic map: terrain, named peaks, groups and
lakes, drawn by WebGL behind the page and explorable by drag, wheel and keys.
Everything except `ShaderBackground.tsx` (one level up) is plain TypeScript
with no DOM or GL state at module level, and most of it is pure and
unit-tested (`*.test.ts`, run with `pnpm test`).

## Modules

### Bottom: no topo dependencies beyond `ring`

- **ring.ts**: geometry for windows that slide over the world as ring
  buffers: `Rect`, `mod`, and `exposedRects(prev, next, W, H)`, the rectangles
  a moved window newly covers.
- **terrain.ts**: the world as a pure function of position. `TopoSettings`
  (`defaultTopoSettings(seed)`), `hash3`, `tilePeak` (the one source of a
  tile's peak: placement, height, width), `createWorld` (noise, warp, peaks,
  the world's fixed normalisation, `peakNear`), `FieldWindow` (the samples
  around the view, as a ring buffer that samples only exposed strips) and
  `findSummits`.
- **lexicon.ts**: the words names are made of: Sanskrit and the other
  tongues' modifiers, nouns, lake words, group names, mythic sets, legends.
  `TongueName` is the union of every tongue. Data only, plus each tongue's
  group-name rule.

### Middle: the map's meaning

- **names.ts** (lexicon, terrain): `createNamer(settings)` names peaks
  (by tile), groups (connected peaks; `PeakGroup.key` is stable) and lakes
  (by anchor corner), all pure functions of position and seed, cached.
  Also `sandhi` and `nameCharacters()` for the atlas.
- **lakes.ts** (ring, terrain): `CornerWindow` (corner samples, a ring
  buffer like FieldWindow) and `findLakes(...) -> LakeMap`: the lakes of one
  tick, with identities carried over from the previous LakeMap by overlap,
  and label positions. `waterRun(map, id, ...)` asks whether a run of cells
  is all one lake's water.
- **labels.ts** (lakes, names, terrain): `layoutLabels` places elevations,
  peak, group and lake names without overlaps. `LabelKind` (numbered as the
  shader's cell kinds) and `LABEL_STYLE`, the one table of how each kind
  looks (weight, ink, alpha).
- **view.ts** (none): where the view is, as a pure state machine in world
  cells: `ViewState` (page mode: locked to the scroll at `home`; explore
  mode: free, with an optional drag), `stepView(state, input, dt)`,
  `viewCells`, `releaseVelocity`, `keyInput`.
- **atlas.ts** (labels, names): the glyph atlas (`buildAtlas`, needs a
  canvas) and `encodeLabels`, label runs to atlas slots for the cell pass.
  `LABEL_CHARS` is every label character; a test checks generated names
  never use one outside it.

### Top: the effectful shell

- **shaders.ts** (none): the GLSL for both passes (cell pass, display pass)
  and `compile`/`link`, which throw with the info log on failure.
- **../ShaderBackground.tsx** (everything above): GL setup (`createGpu`,
  rebuilt when a lost context is restored), uploads, input handlers that
  queue `ViewEvent`s, and the frame loop: step the view, move the windows,
  relayout labels every 500 ms, draw. Sets `mapAvailableAtom`
  (lib/exploreMode.ts) so the page offers exploring only when the map draws.

## Dependencies

```
ShaderBackground.tsx -> shaders, atlas, labels, lakes, names, terrain, view
atlas                -> labels, names
labels               -> lakes, names, terrain
names                -> lexicon, terrain
lakes                -> ring, terrain
terrain              -> ring
view, shaders, lexicon, ring -> (nothing)
```

No cycles; nothing below the shell touches the DOM except `buildAtlas`.
