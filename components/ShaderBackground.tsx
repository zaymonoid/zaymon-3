import { useAtomValue, useSetAtom } from "jotai";
import React, { useEffect, useRef } from "react";
import { exploreModeAtom, mapAvailableAtom } from "../lib/exploreMode";
import { styled } from "../Stitches";
import {
  ATLAS_COLS,
  buildAtlas,
  encodeLabels,
  FONT_STACK,
  type Atlas,
} from "./topo/atlas";
import { isControl } from "./topo/mapClick";
import { LABEL_STYLE, layoutLabels, type LabelRun } from "./topo/labels";
import { CornerWindow, findLakes, type LakeMap } from "./topo/lakes";
import { createNamer } from "./topo/names";
import {
  CELL_KINDS,
  cellShaderSource,
  compile,
  displayShaderSource,
  link,
  vertexShaderSource,
} from "./topo/shaders";
import {
  createWorld,
  defaultTopoSettings,
  FieldWindow,
  labelCount,
  normAt,
  type TopoWorld,
} from "./topo/terrain";
import {
  initialView,
  keyInput,
  MOVE_KEYS,
  stepView,
  viewCells,
  type ViewEvent,
  type ViewState,
} from "./topo/view";

const Canvas = styled("canvas", {
  position: "fixed",
  top: 0,
  left: 0,
  width: "100vw",
  height: "100vh",
  zIndex: -1,
  pointerEvents: "none",
});

const FONT_PX = 11;
const LINE_HEIGHT = 1.22;
const LABEL_INTERVAL_MS = 500;

// Slow warm drift on the contour ink, a nod to the old palette cycle:
// mixes from (200,120,70) toward rust (220,70,60).
const contourAt = (t: number) => {
  const cycle = Math.sin(t * 0.25);
  const k =
    ((Math.sign(cycle) * Math.pow(Math.abs(cycle), 0.6) + 1) / 2) * 0.35;
  return [200 + 20 * k, 120 - 50 * k, 70 - 10 * k].map((c) => c / 255);
};

// The field window extends this many cells past each edge of the view: room for
// the neighbour samples at the edges, and for summits just out of view.
const FIELD_MARGIN = 8;
// Pointer drags shouldn't start on controls (isControl); keys are only
// ignored while typing
const isTextEntry = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || !!el.closest("input, textarea, select"));

// Ridges and sea level drift on slow, incommensurate sine waves.
const TAU = Math.PI * 2;
const ridgeAt = (t: number) =>
  0.35 + 0.25 * Math.sin((t * TAU) / 97) + 0.08 * Math.sin((t * TAU) / 41 + 2);
const seaAt = (t: number) =>
  0.18 + 0.07 * Math.sin((t * TAU) / 73 + 1) + 0.03 * Math.sin((t * TAU) / 29);

function createTexture(gl: WebGLRenderingContext) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

/** Everything the map keeps on the GPU. Built again if the context is restored. */
type Gpu = ReturnType<typeof createGpu>;

function createGpu(gl: WebGLRenderingContext) {
  const vs = compile(gl, gl.VERTEX_SHADER, vertexShaderSource);
  const cellProgram = link(gl, vs, cellShaderSource);
  const displayProgram = link(gl, vs, displayShaderSource);

  // Full-screen quad, shared by both passes (both use attribute location of "position")
  const positionBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );
  for (const program of [cellProgram, displayProgram]) {
    const loc = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  }

  const cu = (name: string) => gl.getUniformLocation(cellProgram, name);
  const du = (name: string) => gl.getUniformLocation(displayProgram, name);

  const fieldTex = createTexture(gl);
  const labelTex = createTexture(gl);
  const cellTex = createTexture(gl);
  const atlasTex = createTexture(gl);
  const cellFbo = gl.createFramebuffer();

  gl.useProgram(cellProgram);
  gl.uniform1i(cu("uField"), 0);
  gl.uniform1i(cu("uLabels"), 1);
  gl.useProgram(displayProgram);
  gl.uniform1i(du("uData"), 0);
  gl.uniform1i(du("uAtlas"), 1);
  const labelInk = new Float32Array(CELL_KINDS * 3);
  const labelAlpha = new Float32Array(CELL_KINDS);
  for (const [kind, style] of Object.entries(LABEL_STYLE)) {
    style.ink.forEach((c, k) => (labelInk[+kind * 3 + k] = c / 255));
    labelAlpha[+kind] = style.alpha;
  }
  gl.uniform3fv(du("uLabelInk"), labelInk);
  gl.uniform1fv(du("uLabelAlpha"), labelAlpha);

  const dispose = () => {
    for (const tex of [fieldTex, labelTex, cellTex, atlasTex])
      gl.deleteTexture(tex);
    gl.deleteFramebuffer(cellFbo);
    gl.deleteBuffer(positionBuffer);
    gl.deleteProgram(cellProgram);
    gl.deleteProgram(displayProgram);
  };
  return {
    cellProgram,
    displayProgram,
    cu,
    du,
    fieldTex,
    labelTex,
    cellTex,
    atlasTex,
    cellFbo,
    dispose,
  };
}

export const ShaderBackground: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const explore = useAtomValue(exploreModeAtom);
  const setMapAvailable = useSetAtom(mapAvailableAtom);
  const exploreRef = useRef(explore);
  useEffect(() => {
    exploreRef.current = explore;
  }, [explore]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Without WebGL there's no map: the page shows its plain background and
    // offers no exploring. A lost context does the same until it's restored.
    const gl = canvas.getContext("webgl");
    if (!gl || gl.isContextLost()) {
      setMapAvailable(false);
      return;
    }
    let gpu: Gpu | null = createGpu(gl);
    let disposed = false;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const seed = Math.floor(Math.random() * 99999);
    const startTime = performance.now();
    const now = () =>
      reducedMotion ? 0 : (performance.now() - startTime) / 1000;

    const world: TopoWorld = createWorld(defaultTopoSettings(seed));
    const namer = createNamer(world.settings);
    let field: FieldWindow | null = null;
    // Lakes are found in a wider window of corner samples, a screen each side
    // of the view, so most lakes in view are seen whole
    let corners: CornerWindow | null = null;
    let lakeMap: LakeMap | null = null; // the last tick's, for lake identities
    let atlas: Atlas | null = null;
    // The view grid: cells across and down, and a cell's size in device px at this dpr
    let grid = { cols: 1, rows: 1, cellW: 1, cellH: 1, dpr: 1 };
    let labels: LabelRun[] = [];
    let lastLayout = -Infinity;
    let labelsAt = { x: NaN, y: NaN }; // view cell the label texture was built for

    // --- Where the view is -------------------------------------------------
    // A pure state machine in world cells (topo/view). Input handlers queue
    // events; each frame steps the view with them, then draws it.
    let view: ViewState = initialView();
    let pending: ViewEvent[] = [];
    const heldKeys = new Set<string>();
    const cellCss = () => ({
      w: grid.cellW / grid.dpr,
      h: grid.cellH / grid.dpr,
    });
    // The view's top-left in device px of the current grid
    const viewPx = () => {
      const c = viewCells(view, window.scrollY, cellCss());
      return {
        x: Math.round(c.x * grid.cellW),
        y: Math.round(c.y * grid.cellH),
      };
    };
    const updateView = (dt: number) => {
      const exploring = exploreRef.current;
      if (!exploring) heldKeys.clear();
      view = stepView(
        view,
        {
          exploring,
          scrollY: window.scrollY,
          cell: cellCss(),
          keys: keyInput(heldKeys),
          events: pending,
        },
        dt,
      );
      pending = [];
    };

    // --- Input (explore mode only) -------------------------------------------
    // No "grabbing" cursor on press or release: the open hand (set on <main>
    // by the page while exploring) stays throughout. See the page's cursor
    // effect for why it lives on <main>.
    const onPointerDown = (e: PointerEvent) => {
      if (!exploreRef.current || isControl(e.target)) return;
      pending.push({
        type: "down",
        pointerId: e.pointerId,
        t: e.timeStamp,
        x: e.clientX,
        y: e.clientY,
      });
      e.preventDefault();
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!exploreRef.current) return;
      pending.push({
        type: "move",
        pointerId: e.pointerId,
        t: e.timeStamp,
        x: e.clientX,
        y: e.clientY,
        buttons: e.buttons,
      });
    };
    const onPointerUp = (e: PointerEvent) =>
      pending.push({ type: "up", pointerId: e.pointerId, t: e.timeStamp });
    const onPointerCancel = (e: PointerEvent) =>
      pending.push({ type: "cancel", pointerId: e.pointerId });
    const onWheel = (e: WheelEvent) => {
      if (!exploreRef.current) return;
      const unit =
        e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
      pending.push({ type: "wheel", dx: e.deltaX * unit, dy: e.deltaY * unit });
      e.preventDefault();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!exploreRef.current || isTextEntry(e.target)) return;
      if (e.key === "Shift" || MOVE_KEYS[e.key]) {
        heldKeys.add(e.key);
        if (MOVE_KEYS[e.key]) e.preventDefault();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      heldKeys.delete(e.key);
      // Shift changes e.key ("a" vs "A"); drop both cases of a released letter
      heldKeys.delete(e.key.toLowerCase());
      heldKeys.delete(e.key.toUpperCase());
    };
    const onBlur = () => {
      heldKeys.clear();
      pending.push({ type: "blur" });
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    // --- GPU uploads -----------------------------------------------------------
    // Upload whatever part of the ring buffer changed (a strip, after a move)
    const uploadField = (full = false) => {
      if (!field || !gpu) return;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, gpu.fieldTex);
      const dirty = field.takeDirty();
      if (full) {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          field.width,
          field.height,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          field.pack([0, 0, field.width, field.height]),
        );
        return;
      }
      for (const r of dirty)
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          r[0],
          r[1],
          r[2],
          r[3],
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          field.pack(r),
        );
    };

    const relayoutLabels = (t: number) => {
      if (!field || !corners) return;
      const area = (field.cols * field.rows) / (grid.cols * grid.rows);
      const ridge = ridgeAt(t);
      const sea = seaAt(t);
      // The field window is the view plus its margin
      const vx = field.ox + FIELD_MARGIN;
      const vy = field.oy + FIELD_MARGIN;
      corners.moveTo(vx - grid.cols, vy - grid.rows);
      lakeMap = findLakes(
        corners,
        [field.ox, field.oy, field.cols, field.rows],
        ridge,
        sea,
        { nameWidth: (x, y) => Array.from(namer.lake(x, y).name).length },
        lakeMap,
      );
      labels = layoutLabels(
        field,
        namer,
        ridge,
        sea,
        Math.round(labelCount(grid.cols) * area),
        grid.cols,
        lakeMap,
      );
      labelsAt = { x: NaN, y: NaN };
    };

    const uploadLabels = (vx: number, vy: number) => {
      if (!atlas || !gpu) return;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, gpu.labelTex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        grid.cols,
        grid.rows,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        encodeLabels(grid.cols, grid.rows, vx, vy, labels, atlas),
      );
      labelsAt = { x: vx, y: vy };
    };

    // --- Frame -------------------------------------------------------------------
    const draw = () => {
      if (!field || !atlas || !gpu) return;
      const { cellProgram, displayProgram, cu, du } = gpu;
      const { fieldTex, labelTex, cellTex, atlasTex, cellFbo } = gpu;
      const t = now();
      const ridge = ridgeAt(t);
      const sea = seaAt(t);
      const norm = normAt(world, ridge);

      // Whole cells of the view pick which cells to draw; the remainder shifts
      // the glyph grid by whole device pixels, so movement is smooth and crisp.
      const { x: px, y: py } = viewPx();
      const vx = Math.floor(px / grid.cellW);
      const vy = Math.floor(py / grid.cellH);

      // Keep the field centred on the view; each step samples one strip
      if (field.moveTo(vx - FIELD_MARGIN, vy - FIELD_MARGIN)) uploadField();
      if (performance.now() - lastLayout > LABEL_INTERVAL_MS) {
        lastLayout = performance.now();
        relayoutLabels(t);
      }
      if (vx !== labelsAt.x || vy !== labelsAt.y) uploadLabels(vx, vy);

      // Pass 1: terrain -> per-cell glyphs, for the cells in view
      gl.bindFramebuffer(gl.FRAMEBUFFER, cellFbo);
      gl.viewport(0, 0, grid.cols, grid.rows);
      gl.useProgram(cellProgram);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, fieldTex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, labelTex);
      gl.uniform1f(cu("uRidge"), ridge);
      gl.uniform1f(cu("uSea"), sea);
      gl.uniform2f(cu("uNorm"), norm.min, norm.max);
      gl.uniform2f(cu("uViewSample"), vx * 2, vy * 4);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // Pass 2: glyphs -> screen, with the dither stack
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(displayProgram);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, cellTex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.uniform2f(du("iResolution"), canvas.width, canvas.height);
      gl.uniform1f(du("iTime"), t);
      gl.uniform3fv(du("uContour"), contourAt(t));
      gl.uniform2f(du("uOrigin"), vx, vy);
      gl.uniform2f(du("uScrollPx"), px - vx * grid.cellW, py - vy * grid.cellH);
      // Wrapped on the CPU in doubles; 4096 is a multiple of every dither tile size
      gl.uniform2f(
        du("uDitherPx"),
        ((px % 4096) + 4096) % 4096,
        ((py % 4096) + 4096) % 4096,
      );
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    // (Re)build the field window and glyph atlas for the current viewport.
    const rebuild = () => {
      if (disposed || !gpu) return;
      const { cellProgram, displayProgram, cu, du, atlasTex, cellTex } = gpu;
      const { cellFbo } = gpu;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);

      const fontPx = FONT_PX * dpr;
      const measure = document.createElement("canvas").getContext("2d")!;
      measure.font = `400 ${fontPx}px ${FONT_STACK}`;
      const cellW = Math.max(
        1,
        Math.round(measure.measureText("MMMMMMMMMM").width / 10),
      );
      const cellH = Math.max(1, Math.round(fontPx * LINE_HEIGHT));
      // One extra column and row so the grid still covers the screen while
      // shifted by a partial cell
      const cols = Math.ceil(canvas.width / cellW) + 1;
      const rows = Math.ceil(canvas.height / cellH) + 1;
      grid = { cols, rows, cellW, cellH, dpr };

      // The view is in world cells, so it doesn't move; only its pixels change
      const at = viewPx();
      const vx = Math.floor(at.x / cellW);
      const vy = Math.floor(at.y / cellH);
      const m = FIELD_MARGIN;
      field = new FieldWindow(
        world,
        cols + 2 * m,
        rows + 2 * m,
        vx - m,
        vy - m,
      );
      corners = new CornerWindow(
        world,
        cols * 3,
        rows * 3,
        vx - cols,
        vy - rows,
      );
      lakeMap = null;
      atlas = buildAtlas(cellW, cellH, fontPx);

      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      uploadField(true);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        atlas.canvas,
      );
      gl.bindTexture(gl.TEXTURE_2D, cellTex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        cols,
        rows,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, cellFbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        cellTex,
        0,
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      gl.useProgram(cellProgram);
      gl.uniform2f(cu("uFieldSize"), field.width, field.height);
      gl.uniform2f(cu("uGrid"), cols, rows);
      gl.uniform2f(cu("uPackRange"), world.lo, world.hi);
      gl.uniform1f(cu("uLevels"), world.settings.levels);
      gl.uniform1f(cu("uIndex"), world.settings.index);

      gl.useProgram(displayProgram);
      gl.uniform2f(du("uGrid"), cols, rows);
      gl.uniform2f(du("uCell"), cellW, cellH);
      gl.uniform2f(du("uAtlasGrid"), ATLAS_COLS, atlas.rows);
      const [tilde, approx, dot] = atlas.water;
      gl.uniform3f(du("uWaterGlyphs"), tilde, approx, dot);

      lastLayout = -Infinity;
      draw();
    };

    let resizeTimer: ReturnType<typeof setTimeout> | undefined;
    const handleResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(rebuild, 150);
    };

    rebuild();
    window.addEventListener("resize", handleResize);
    // Not cancellable, so rebuild checks `disposed` (StrictMode mounts twice)
    document.fonts?.ready.then(rebuild);

    const onContextLost = (e: Event) => {
      e.preventDefault(); // so it can be restored
      gpu = null; // its objects died with the context
      setMapAvailable(false);
    };
    const onContextRestored = () => {
      gpu = createGpu(gl);
      rebuild();
      setMapAvailable(true);
    };
    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);
    setMapAvailable(true);

    // The terrain animates at 30fps; whenever the view moves (page scroll or
    // explore-mode navigation) frames are drawn at the display's rate so the map
    // tracks smoothly. With reduced motion, only movement redraws.
    let raf = 0;
    let lastFrameTime = 0;
    let lastTick = performance.now();
    const drawn = { x: NaN, y: NaN };
    const frameInterval = 1000 / 30;
    const render = (frameTime: number) => {
      raf = requestAnimationFrame(render);
      const dt = Math.min(0.1, Math.max(0, (frameTime - lastTick) / 1000));
      lastTick = frameTime;
      updateView(dt);
      const at = viewPx();
      const moved = at.x !== drawn.x || at.y !== drawn.y;
      const elapsed = frameTime - lastFrameTime;
      if (!moved && (reducedMotion || elapsed < frameInterval)) return;
      if (!moved) lastFrameTime = frameTime - (elapsed % frameInterval);
      drawn.x = at.x;
      drawn.y = at.y;
      draw();
    };
    raf = requestAnimationFrame(render);

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      clearTimeout(resizeTimer);
      cancelAnimationFrame(raf);
      disposed = true;
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      gpu?.dispose();
      gpu = null;
      setMapAvailable(false);
    };
  }, [setMapAvailable]);

  return <Canvas ref={canvasRef} />;
};
