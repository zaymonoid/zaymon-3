// The map's two WebGL passes, and compiling them.
//
// Pass 1 (cellShaderSource) runs once per text cell: it reads the terrain
// fields and the label texture and writes which glyph each cell shows and of
// what kind. Pass 2 (displayShaderSource) draws those glyphs from the atlas
// onto the screen, inked by kind, under a dither stack.

export const vertexShaderSource = `
  attribute vec2 position;
  void main() {
    gl_Position = vec4(position, 0.0, 1.0);
  }
`;

// Pass 1: one fragment per text cell. Mixes the two height fields for the
// current ridge blend, finds which braille dots sit on a contour line (or
// whether the cell is under water) and writes the same per-cell encoding the
// display pass reads: r,a = atlas slot (lo, hi), g = kind, b = water depth.
export const cellShaderSource = `
  precision highp float;

  uniform sampler2D uField;   // rg = smooth, ba = ridged, 16-bit each
  uniform vec2 uFieldSize;
  uniform vec2 uViewSample;   // world sample of the view's top-left dot
  // The field is a ring buffer: world sample (x, y) is at (x, y) mod uFieldSize
  uniform sampler2D uLabels;  // labels: r,a = atlas slot, g = cell kind (4, 6-10) where set
  uniform vec2 uGrid;
  uniform float uRidge;
  uniform float uSea;
  uniform vec2 uPackRange;    // lo, hi of the packed fields
  uniform vec2 uNorm;         // min, max of the blend at uRidge
  uniform float uLevels;
  uniform float uIndex;

  float height(vec2 f) {
      f = mod(uViewSample + f, uFieldSize);
      vec4 t = texture2D(uField, (f + 0.5) / uFieldSize) * 255.0;
      float a = (t.r * 256.0 + t.g) / 65535.0;
      float b = (t.b * 256.0 + t.a) / 65535.0;
      float h = uPackRange.x + mix(a, b, uRidge) * (uPackRange.y - uPackRange.x);
      return (h - uNorm.x) / (uNorm.y - uNorm.x);
  }

  float level(float h) {
      if (h < uSea) return -1.0;
      return min(uLevels - 1.0, floor((h - uSea) / (1.0 - uSea) * uLevels));
  }

  bool isIndex(float q) {
      return q > 0.0 && mod(q, uIndex) < 0.5;
  }

  vec4 encode(float slot, float kind, float depth) {
      return vec4(mod(slot, 256.0) / 255.0, kind / 255.0, depth, floor(slot / 256.0) / 255.0);
  }

  void main() {
      vec2 cell = floor(gl_FragCoord.xy);

      vec4 label = texture2D(uLabels, (cell + 0.5) / uGrid);
      if (label.g > 0.0) {
          float kind = floor(label.g * 255.0 + 0.5);
          gl_FragColor = encode(floor(label.r * 255.0 + 0.5) + 256.0 * floor(label.a * 255.0 + 0.5), kind, 0.0);
          return;
      }

      // Every sample this cell needs (8 dots, their neighbours, and the
      // corners for the water test) lies in a 4x6 block from (-1,-1) to (2,4)
      // relative to the cell's first dot. Read each sample once.
      vec2 origin = vec2(cell.x * 2.0, cell.y * 4.0);
      float h[24];
      float lv[24];
      for (int y = 0; y < 6; y++) {
          for (int x = 0; x < 4; x++) {
              float v = height(origin + vec2(float(x) - 1.0, float(y) - 1.0));
              h[y * 4 + x] = v;
              lv[y * 4 + x] = level(v);
          }
      }

      // Braille dot bits, in dot order (column-major, as in U+2800..28FF)
      float bits = 0.0;
      float best = -2.0;
      for (int j = 0; j < 4; j++) {
          for (int i = 0; i < 2; i++) {
              // Block index of this dot is (j + 1) * 4 + (i + 1). GLSL ES 1.0
              // only allows array indices built from loop indices and constants.
              float l = lv[(j + 1) * 4 + i + 1];
              if (l < 0.0) continue;
                      bool edge =
                lv[(j + 1) * 4 + i + 2] < l || lv[(j + 2) * 4 + i + 1] < l ||
                lv[(j + 1) * 4 + i] < l || lv[j * 4 + i + 1] < l;
              if (!edge) continue;
              float bit = j == 3 ? (i == 0 ? 64.0 : 128.0) : pow(2.0, float(j + i * 3));
              bits += bit;
              if (best < 0.0 || (isIndex(l) && !isIndex(best)) || (isIndex(l) == isIndex(best) && l > best)) best = l;
          }
      }

      if (bits > 0.0) {
          float kind = best == 0.0 ? 1.0 : isIndex(best) ? 3.0 : 2.0;
          gl_FragColor = encode(bits + (kind == 3.0 ? 256.0 : 0.0), kind, 0.0);
          return;
      }

      // Corners (0,0), (2,0), (2,4), (0,4) of the cell, offset by the block origin
      float m = (h[5] + h[7] + h[23] + h[21]) / 4.0;
      if (m < uSea) {
          gl_FragColor = encode(0.0, 5.0, min(1.0, (uSea - m) / max(uSea, 0.01)));
          return;
      }
      gl_FragColor = encode(0.0, 0.0, 0.0);
  }
`;

/** Cell kinds: 0 blank, 1-3 contours (shore, plain, index), 5 water, 4 and 6-10 labels (LabelKind) */
export const CELL_KINDS = 11;

export const displayShaderSource = `
  precision highp float;

  uniform vec2 iResolution;
  uniform float iTime;

  #define bayerIntensity 0.7
  #define bayerScale 1.0
  #define errorDiffusionIntensity 0.02
  #define errorDiffusionScale 4.
  #define errorDiffusionIntensity2 0.05
  #define errorDiffusionScale2 1.
  #define colorNum 128.0  // Number of color levels per channel

  // Bayer matrix (4x4), built from the 2x2 one:
  // [0 8 2 10; 12 4 14 6; 3 11 1 9; 15 7 13 5] / 16
  float bayer2(vec2 p) {
      return mod(p.x * 2.0 + p.y * 3.0, 4.0);
  }
  float bayer4x4(vec2 position) {
      vec2 pos = floor(mod(position, 4.0));
      return (4.0 * bayer2(mod(pos, 2.0)) + bayer2(floor(pos / 2.0))) / 16.0;
  }

  uniform sampler2D uData;   // per-cell: r,a = glyph index (lo,hi), g = kind, b = water depth
  uniform sampler2D uAtlas;  // glyph atlas, coverage in alpha
  uniform vec2 uGrid;        // cols, rows
  uniform vec2 uCell;        // cell size in device px
  uniform vec2 uAtlasGrid;   // atlas slots across, down
  uniform vec3 uWaterGlyphs; // atlas indices of ~, ≈, ·
  uniform vec3 uContour;     // contour ink, drifting with the slow palette cycle
  uniform vec2 uOrigin;      // world cell of the top-left text cell
  uniform vec2 uScrollPx;    // sub-cell view offset: shifts the grid left/up by this many px
  uniform vec2 uDitherPx;    // view offset in px, wrapped: dithering moves with the map
  // Label ink and alpha by cell kind (LABEL_STYLE; only label kinds are set)
  uniform vec3 uLabelInk[${CELL_KINDS}];
  uniform float uLabelAlpha[${CELL_KINDS}];

  #define topoStrength 1.0
  #define waterDensity 0.6
  #define shimmer 0.7

  float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * .1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
  }

  float glyphCoverage(float g, vec2 local) {
      vec2 slot = vec2(mod(g, uAtlasGrid.x), floor(g / uAtlasGrid.x));
      return texture2D(uAtlas, (slot + local) / uAtlasGrid).a;
  }

  // Error-diffusion-style threshold: one hash per (scale x scale) block.
  // (An earlier version also summed neighbour error, but its weights never
  // applied, so the error was always zero; this gives identical output.)
  float errorDiffusion(vec2 coord, float value, float scale) {
      vec2 noiseCoord = floor(coord / scale);
      float threshold = fract(sin(dot(noiseCoord, vec2(12.9898, 78.233))) * 43758.5453);
      return (value > threshold) ? 1.0 : 0.0;
  }

  void main() {
      vec2 fragCoord = gl_FragCoord.xy;
      vec2 uv = fragCoord / iResolution.xy;

      // Paper: the same olive gradient as the page behind it
      vec3 bgTop = vec3(33, 36, 10) / vec3(255);
      vec3 bgBottom = vec3(45, 48, 21) / vec3(255);
      vec3 color = mix(bgBottom, bgTop, uv.y);

      // Which text cell this pixel is in (row 0 at the top)
      vec2 p = vec2(fragCoord.x, iResolution.y - fragCoord.y) + uScrollPx;
      vec2 cell = floor(p / uCell);
      vec2 local = (p - cell * uCell) / uCell;

      if (cell.x < uGrid.x && cell.y < uGrid.y) {
          vec4 d = texture2D(uData, (cell + 0.5) / uGrid);
          float glyph = floor(d.r * 255.0 + 0.5) + 256.0 * floor(d.a * 255.0 + 0.5);
          float kind = floor(d.g * 255.0 + 0.5);
          float depth = d.b;

          vec3 cream = vec3(255, 180, 100) / vec3(255);
          vec3 shore = vec3(120, 150, 130) / vec3(255);
          vec3 water = vec3(95, 135, 125) / vec3(255);
          vec3 glint = vec3(185, 210, 175) / vec3(255);

          vec3 contour = uContour;

          vec3 ink = vec3(0.0);
          float alpha = 0.0;

          if (kind == 5.0) {
              // Water is animated in world cells, so it stays put as the view moves
              vec2 wc = cell + uOrigin;
              float h1 = hash12(wc);
              float h2 = hash12(wc.yx + vec2(31.0, 17.0));
              float tt = iTime;
              float v = 0.0;
              if (h1 < waterDensity) {
                  float x = wc.x, y = wc.y;
                  float crest = (sin(x * .95 + y * 1.7 - tt * 1.6 + sin(x * .11 + y * .07 + tt * .35) * 2.2)
                      + .35 * sin(x * .23 - y * .4 + tt * .9)) / 1.35;
                  v = smoothstep(-.2, .9, crest);
                  glyph = depth > .45 ? uWaterGlyphs.y : uWaterGlyphs.x;
              } else if (h2 < .14 * shimmer) {
                  float ph = tt * (0.3 + h2 * 3.0) + h2 * 97.0;
                  float k = floor(ph);
                  float on = step(0.6, hash12(wc + k)) * (.55 + .45 * hash12(wc + k + 3.0));
                  v = on * sin(fract(ph) * 3.14159);
                  glyph = uWaterGlyphs.z;
              }
              float maxA = .42 + .28 * shimmer;
              alpha = min(.9, 1.3 * v * maxA * (1.0 - depth * .25));
              ink = mix(water, glint, min(.55, v * v * .6 * shimmer));
              if (depth < .12) ink = (shore + ink) * 0.5;
          } else if (kind == 1.0) {
              ink = shore; alpha = 0.8;
          } else if (kind == 2.0) {
              ink = contour; alpha = 0.8;
          } else if (kind == 3.0) {
              ink = cream; alpha = 1.0;
          } else {
              // A label. GLSL ES 1.0 fragment shaders may only index uniform
              // arrays with loop indices and constants, hence the loop.
              for (int k = 4; k < ${CELL_KINDS}; k++) {
                  if (float(k) == kind) {
                      ink = uLabelInk[k];
                      alpha = uLabelAlpha[k];
                  }
              }
          }

          if (alpha > 0.0 && glyph > 0.0) {
              float cov = glyphCoverage(glyph, local);
              color = mix(color, ink, cov * alpha * topoStrength);
          }
      }

      // Calculate brightness
      float brightness = dot(color, vec3(0.299, 0.587, 0.114));

      // Apply error diffusion layer 1 (coarse)
      // Dither in map space (top-down, wrapped every 4096 px to keep the hash
      // precise) so the pattern travels with the terrain rather than the screen
      vec2 ditherCoord = mod(vec2(fragCoord.x, iResolution.y - fragCoord.y) + uDitherPx, 4096.0);
      float dithered1 = errorDiffusion(ditherCoord, brightness, errorDiffusionScale);
      float ditherDelta1 = (dithered1 - brightness) * errorDiffusionIntensity;
      color = color + vec3(ditherDelta1);

      // Recalculate brightness after first dither
      brightness = dot(color, vec3(0.299, 0.587, 0.114));

      // Apply error diffusion layer 2 (fine)
      float dithered2 = errorDiffusion(ditherCoord, brightness, errorDiffusionScale2);
      float ditherDelta2 = (dithered2 - brightness) * errorDiffusionIntensity2;
      color = color + vec3(ditherDelta2);

      // Apply Bayer dithering to highlights only
      vec2 bayerCoord = ditherCoord / bayerScale;
      float bayerValue = bayer4x4(bayerCoord) - 0.5;

      // Recalculate brightness for highlight mask
      brightness = dot(color, vec3(0.299, 0.587, 0.114));
      float highlightMask = smoothstep(0.3, 0.8, brightness);

      // Apply bayer threshold only to highlights
      color = color + bayerValue * bayerIntensity * highlightMask;

      // Quantize to discrete color levels (color banding)
      color.r = floor(color.r * (colorNum - 1.0) + 0.5) / (colorNum - 1.0);
      color.g = floor(color.g * (colorNum - 1.0) + 0.5) / (colorNum - 1.0);
      color.b = floor(color.b * (colorNum - 1.0) + 0.5) / (colorNum - 1.0);

      gl_FragColor = vec4(color, 1.0);
  }
`;

/**
 * Compile a shader. A failure is a bug in the GLSL (or a context lost
 * mid-setup, which the caller checks for), so it throws with the info log.
 */
export function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type);
  if (!sh) throw new Error("Couldn't create a shader");
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost())
    throw new Error(`Shader compilation failed:\n${gl.getShaderInfoLog(sh)}`);
  return sh;
}

/** Link a program from a compiled vertex shader and fragment source; throws on failure. */
export function link(
  gl: WebGLRenderingContext,
  vs: WebGLShader,
  fsSource: string,
) {
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSource);
  const program = gl.createProgram();
  if (!program) throw new Error("Couldn't create a program");
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost())
    throw new Error(
      `Program linking failed:\n${gl.getProgramInfoLog(program)}`,
    );
  return program;
}
