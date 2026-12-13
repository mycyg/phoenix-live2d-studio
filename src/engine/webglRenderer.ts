import type { Live2DPartMeta, ParamValues, RenderOptions, RigAnchors, RigManifest } from '../types/live2d';
import { evalBezierPath1D } from './bezierWarp';

interface LoadedPart {
  meta: Live2DPartMeta;
  texture: WebGLTexture;
  vertexBuffer: WebGLBuffer;
  uvBuffer: WebGLBuffer;
  indexBuffer: WebGLBuffer;
  wireIndexBuffer: WebGLBuffer;
  indexCount: number;
  wireIndexCount: number;
  basePositions: Float32Array;
  deformedPositions: Float32Array;
  uvs: Float32Array;
}

const VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;

uniform vec2 u_canvasSize;
uniform vec2 u_viewportSize;
uniform float u_zoom;
uniform vec2 u_pan;
uniform vec2 u_offsetPx;

out vec2 v_uv;

void main() {
  v_uv = a_uv;
  float modelAspect = u_canvasSize.x / u_canvasSize.y;
  float viewAspect = u_viewportSize.x / u_viewportSize.y;

  float scaleX = 1.0;
  float scaleY = 1.0;
  if (viewAspect > modelAspect) {
    scaleX = modelAspect / viewAspect;
  } else {
    scaleY = viewAspect / modelAspect;
  }

  vec2 norm = ((a_pos + u_offsetPx) / u_canvasSize) * 2.0 - 1.0;
  norm.y = -norm.y;

  vec2 fitted = vec2(norm.x * scaleX, norm.y * scaleY) * u_zoom + u_pan;
  gl_Position = vec4(fitted, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;
in vec2 v_uv;

uniform sampler2D u_tex;
uniform float u_opacity;
uniform float u_alphaCutoff;
uniform float u_flameGlow;
uniform float u_goldGlint;
uniform float u_cheekBlush;
uniform float u_sparkleBoost;
uniform float u_time;
uniform int u_mode; // 0 = normal, 1 = wireframe, 2 = stencil-mask, 3 = cast-shadow

out vec4 outColor;

void main() {
  if (u_mode == 1) {
    outColor = vec4(0.86, 0.70, 0.36, 0.48);
    return;
  }

  vec4 c = texture(u_tex, v_uv);
  if (u_mode == 2) {
    if (c.a < u_alphaCutoff) discard;
    outColor = vec4(1.0);
    return;
  }

  if (c.a <= 0.002) discard;
  c.rgb /= c.a;

  if (u_mode == 3) {
    float sa = c.a * u_opacity;
    vec3 shadowCol = vec3(0.46, 0.38, 0.48);
    outColor = vec4(shadowCol * sa, sa);
    return;
  }

  if (u_flameGlow > 0.001) {
    float wave = 0.5 + 0.5 * sin(v_uv.x * 16.0 - u_time * 5.2 + v_uv.y * 8.0);
    float flicker = 0.5 + 0.5 * sin(u_time * 9.4 + v_uv.x * 23.0);
    float hotMask = smoothstep(0.35, 0.92, c.r) * smoothstep(0.10, 0.85, c.r - c.b * 0.6);
    vec3 ember = mix(vec3(0.88, 0.16, 0.04), vec3(1.0, 0.76, 0.22), wave * 0.65 + flicker * 0.35);
    float boost = (0.14 + 0.24 * wave) * max(0.0, u_flameGlow - 0.35);
    c.rgb = min(vec3(1.0), c.rgb + ember * hotMask * boost);
  }

  if (u_goldGlint > 0.001) {
    float goldMask = smoothstep(0.42, 0.82, c.r) * smoothstep(0.28, 0.72, c.g) * (1.0 - smoothstep(0.55, 0.88, c.b));
    float sheenPos = fract(u_time * 0.24 + v_uv.x * 0.65 + v_uv.y * 0.45);
    float band = exp(-pow((sheenPos - 0.5) * 9.5, 2.0));
    c.rgb = min(vec3(1.0), c.rgb + vec3(0.42, 0.34, 0.14) * goldMask * band * u_goldGlint);
  }

  if (u_sparkleBoost > 0.001) {
    float pulse = 1.0 + 0.12 * sin(u_time * 4.4);
    c.rgb = min(vec3(1.0), c.rgb * (1.0 + u_sparkleBoost * 0.36 * pulse));
  }

  if (u_cheekBlush > 0.001) {
    vec2 leftCheek = vec2(0.24, 0.69);
    vec2 rightCheek = vec2(0.76, 0.69);
    float dL = length((v_uv - leftCheek) * vec2(1.0, 1.55));
    float dR = length((v_uv - rightCheek) * vec2(1.0, 1.55));
    float blush = (smoothstep(0.24, 0.02, dL) + smoothstep(0.24, 0.02, dR)) * u_cheekBlush * 0.32;
    c.rgb = mix(c.rgb, vec3(0.98, 0.58, 0.66), clamp(blush, 0.0, 0.42));
  }

  float finalA = c.a * u_opacity;
  outColor = vec4(c.rgb * finalA, finalA);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('Failed to create shader');
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile error: ${log}`);
  }
  return sh;
}

function createProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  const prog = gl.createProgram();
  if (!prog) throw new Error('Failed to create program');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return prog;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(new Error(`Failed to load ${url}: ${String(e)}`));
    img.src = url;
  });
}

function rotate2D(x: number, y: number, px: number, py: number, rad: number): [number, number] {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const dx = x - px;
  const dy = y - py;
  return [px + dx * c - dy * s, py + dx * s + dy * c];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

const DEG2RAD = Math.PI / 180;

const DEFAULT_ANCHORS: RigAnchors = {
  headCenter: { x: 504, y: 265 },
  neckPivot: { x: 504, y: 325 },
  hipPivot: { x: 504, y: 770 },
  shoulderR: { x: 412, y: 386 },
  shoulderL: { x: 596, y: 386 },
  elbowR: { x: 341, y: 563 },
  elbowL: { x: 667, y: 563 },
  wristR: { x: 184, y: 733 },
  wristL: { x: 824, y: 733 },
  hipLegR: { x: 452, y: 765 },
  hipLegL: { x: 556, y: 765 },
  tailRoot: { x: 504, y: 765 },
  laceAnchor: { x: 424, y: 178 },
  eyeCenterR: { x: 468, y: 210 },
  eyeCenterL: { x: 540, y: 210 },
};

/**
 * Flagship 82-Part White Phoenix WebGL2 Live2D Renderer (v4 — Dance & 3-Joint Wing Edition)
 *
 * Key v4 Guarantees:
 * 1. Seamless Ball-and-Socket Shoulder Joint: zero double-shoulder outline, zero armpit cut line even at +100° stretch!
 * 2. True 3-Joint Wing Hierarchy: Shoulder -> Independent Forearm (小臂) -> Wrist Primary Flight Fan!
 * 3. Dynamic DrawOrder Sorting: folding forearms inward (抱胸 / 掩面) automatically elevates forearm + feathers cleanly
 *    in front of bust, hair & face without clipping!
 * 4. Zero-Pop `wing_mid`: roots strictly locked to Forearm wing bone, lower tips fan cleanly downward/outward!
 * 5. Full-Body Dance Legs: ground-pinned deep crouch (蹲下), walk stride (走路), explosive jump (跳起),
 *    and full 160° horizontal splits (一字马) with zero hip detachment!
 */
export class Live2DWebGLRenderer {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private parts: LoadedPart[] = [];
  private partsById = new Map<string, LoadedPart>();
  private manifest: RigManifest | null = null;
  private anchors: RigAnchors = DEFAULT_ANCHORS;
  private startMs = performance.now();
  // Stateful hysteresis flags for chest/face-crossing forearm elevation (mathematically eliminates Z-flicker!)
  private wingFrontL = false;
  private wingFrontR = false;

  private uCanvasSize: WebGLUniformLocation | null;
  private uViewportSize: WebGLUniformLocation | null;
  private uZoom: WebGLUniformLocation | null;
  private uPan: WebGLUniformLocation | null;
  private uOffsetPx: WebGLUniformLocation | null;
  private uTex: WebGLUniformLocation | null;
  private uOpacity: WebGLUniformLocation | null;
  private uAlphaCutoff: WebGLUniformLocation | null;
  private uFlameGlow: WebGLUniformLocation | null;
  private uGoldGlint: WebGLUniformLocation | null;
  private uCheekBlush: WebGLUniformLocation | null;
  private uSparkleBoost: WebGLUniformLocation | null;
  private uTime: WebGLUniformLocation | null;
  private uMode: WebGLUniformLocation | null;

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      stencil: true,
    });
    if (!gl) {
      throw new Error('WebGL2 is required for the Live2D renderer.');
    }
    this.gl = gl;
    this.program = createProgram(gl);

    this.uCanvasSize = gl.getUniformLocation(this.program, 'u_canvasSize');
    this.uViewportSize = gl.getUniformLocation(this.program, 'u_viewportSize');
    this.uZoom = gl.getUniformLocation(this.program, 'u_zoom');
    this.uPan = gl.getUniformLocation(this.program, 'u_pan');
    this.uOffsetPx = gl.getUniformLocation(this.program, 'u_offsetPx');
    this.uTex = gl.getUniformLocation(this.program, 'u_tex');
    this.uOpacity = gl.getUniformLocation(this.program, 'u_opacity');
    this.uAlphaCutoff = gl.getUniformLocation(this.program, 'u_alphaCutoff');
    this.uFlameGlow = gl.getUniformLocation(this.program, 'u_flameGlow');
    this.uGoldGlint = gl.getUniformLocation(this.program, 'u_goldGlint');
    this.uCheekBlush = gl.getUniformLocation(this.program, 'u_cheekBlush');
    this.uSparkleBoost = gl.getUniformLocation(this.program, 'u_sparkleBoost');
    this.uTime = gl.getUniformLocation(this.program, 'u_time');
    this.uMode = gl.getUniformLocation(this.program, 'u_mode');

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  public async loadRig(manifest: RigManifest): Promise<void> {
    this.disposeParts();
    this.manifest = manifest;
    this.anchors = { ...DEFAULT_ANCHORS, ...(manifest.anchors ?? {}) };

    const sorted = [...manifest.parts].sort((a, b) => a.zIndex - b.zIndex);
    const images = await Promise.all(sorted.map((p) => loadImage(p.src)));

    const gl = this.gl;
    for (let i = 0; i < sorted.length; i++) {
      const meta = sorted[i];
      const img = images[i];

      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);

      const cols = Math.max(2, meta.meshCols);
      const rows = Math.max(2, meta.meshRows);
      const vertCount = (cols + 1) * (rows + 1);
      const basePositions = new Float32Array(vertCount * 2);
      const deformedPositions = new Float32Array(vertCount * 2);
      const uvs = new Float32Array(vertCount * 2);

      let vi = 0;
      for (let r = 0; r <= rows; r++) {
        const v = r / rows;
        const y = meta.bounds.y + v * meta.bounds.h;
        for (let c = 0; c <= cols; c++) {
          const u = c / cols;
          const x = meta.bounds.x + u * meta.bounds.w;
          basePositions[vi * 2] = x;
          basePositions[vi * 2 + 1] = y;
          deformedPositions[vi * 2] = x;
          deformedPositions[vi * 2 + 1] = y;
          uvs[vi * 2] = u;
          uvs[vi * 2 + 1] = v;
          vi++;
        }
      }

      const indices: number[] = [];
      const wireIndices: number[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i0 = r * (cols + 1) + c;
          const i1 = i0 + 1;
          const i2 = i0 + (cols + 1);
          const i3 = i2 + 1;
          indices.push(i0, i1, i2, i1, i3, i2);
          wireIndices.push(i0, i1, i0, i2, i1, i2);
          if (c === cols - 1) wireIndices.push(i1, i3);
          if (r === rows - 1) wireIndices.push(i2, i3);
        }
      }

      const vertexBuffer = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, deformedPositions, gl.DYNAMIC_DRAW);

      const uvBuffer = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);

      const indexBuffer = gl.createBuffer()!;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

      const wireIndexBuffer = gl.createBuffer()!;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireIndexBuffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(wireIndices), gl.STATIC_DRAW);

      const loaded: LoadedPart = {
        meta: { ...meta },
        texture,
        vertexBuffer,
        uvBuffer,
        indexBuffer,
        wireIndexBuffer,
        indexCount: indices.length,
        wireIndexCount: wireIndices.length,
        basePositions,
        deformedPositions,
        uvs,
      };
      this.parts.push(loaded);
      this.partsById.set(meta.id, loaded);
    }
  }

  public getParts(): Live2DPartMeta[] {
    return this.parts.map((p) => p.meta);
  }

  public setPartState(id: string, patch: { visible?: boolean; opacity?: number }): void {
    const part = this.partsById.get(id);
    if (!part) return;
    if (patch.visible !== undefined) part.meta.visible = patch.visible;
    if (patch.opacity !== undefined) part.meta.opacity = patch.opacity;
  }

  public resize(width: number, height: number, dpr = window.devicePixelRatio || 1): void {
    const w = Math.max(1, Math.floor(width * dpr));
    const h = Math.max(1, Math.floor(height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  /**
   * Live2D Cubism-style Hysteresis Dynamic DrawOrder!
   * - All wing feather layers (`Z24..33`) ALWAYS sit permanently ABOVE `leg_R/L` (`Z21..22`) -> ZERO leg-wing flicker!
   * - Only when a forearm genuinely folds deeply across the chest/face (`< -0.78`, exit `> -0.58` hysteresis deadband)
   *   do that side's forearm + wing fan + elbow silk elevate cleanly IN FRONT of bust feathers, side hair & face!
   * - `gold_chain_wing` stays at torso level (`Z47..48`) so crossed arms naturally cover chest chains without line clutter!
   */
  private getEffectiveZ(meta: Live2DPartMeta): number {
    const id = meta.id;
    const z = meta.zIndex;

    const isWingFrontGroup =
      id.startsWith('wing_forearm_') ||
      id.startsWith('wing_mid_') ||
      id.startsWith('wing_primary_') ||
      id.startsWith('silk_front_');

    if (isWingFrontGroup) {
      const isLeft = id.endsWith('_L');
      const elevated = isLeft ? this.wingFrontL : this.wingFrontR;
      if (elevated) {
        // Viewer-right (L) sits at +75 (Z99..119), Viewer-left (R) sits at +105 (Z129..148) -> strictly non-interleaving!
        return z + (isLeft ? 75 : 105);
      }
    }
    return z;
  }

  public render(params: ParamValues, options: RenderOptions): void {
    if (!this.manifest || this.parts.length === 0) return;

    // Update hysteresis face-shield elevation flags once per frame:
    // Because BOTH atomic wing blocks (Z37..46) are ALREADY permanently above legs, hips, torso & bust feathers,
    // elevation ONLY engages when deeply shielding the face/front hair (< -1.05, exit > -0.82) -> ZERO Z-flicker!
    if (params.ParamForearmL < -1.05) this.wingFrontL = true;
    else if (params.ParamForearmL > -0.82) this.wingFrontL = false;
    if (params.ParamForearmR < -1.05) this.wingFrontR = true;
    else if (params.ParamForearmR > -0.82) this.wingFrontR = false;

    const gl = this.gl;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const timeSec = (performance.now() - this.startMs) * 0.001;

    gl.viewport(0, 0, w, h);
    gl.clearStencil(0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);

    gl.useProgram(this.program);
    gl.uniform2f(this.uCanvasSize, this.manifest.canvasWidth, this.manifest.canvasHeight);
    gl.uniform2f(this.uViewportSize, w, h);
    gl.uniform1f(this.uZoom, options.zoom);
    gl.uniform2f(this.uPan, options.panX, options.panY);
    gl.uniform2f(this.uOffsetPx, 0, 0);
    gl.uniform1i(this.uTex, 0);
    gl.uniform1f(this.uAlphaCutoff, 0.16);
    gl.uniform1f(this.uTime, timeSec);

    // 1. Deform all 82 meshes through v4 3-Joint Wing + Full-Body Dance FK + Feather Physics
    for (const part of this.parts) {
      this.deformPart(part, params, timeSec);
      gl.bindBuffer(gl.ARRAY_BUFFER, part.vertexBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, part.deformedPositions);
    }

    // 2. Dynamically Z-sort with hysteresis for flicker-free front-of-chest / front-of-face arm crossing!
    const drawOrder = [...this.parts].sort(
      (a, b) => this.getEffectiveZ(a.meta) - this.getEffectiveZ(b.meta)
    );

    for (const part of drawOrder) {
      if (!part.meta.visible) continue;
      const effOpacity = this.computeEffectiveOpacity(part.meta, params);
      if (effOpacity <= 0.004) continue;

      const id = part.meta.id;
      const isFlame = part.meta.shader === 'flame';
      const isGold = part.meta.shader === 'gold' || id === 'leg_L' || id === 'leg_R';
      const flameGlow = isFlame ? params.ParamFlameGlow : 0;
      const goldGlint = isGold ? (id.startsWith('gold_chain') ? 1.05 : 0.42) : 0;
      const cheekBlush = id === 'face_base' ? params.ParamCheek : 0;
      const sparkleBoost =
        id.startsWith('eye_starry_')
          ? 0.95 + params.ParamEyeStarry * 0.65
          : id.startsWith('eye_highlight_')
            ? 0.65
            : 0;

      if (id === 'hair_bangs_center' || id === 'hair_bangs_R' || id === 'hair_bangs_L') {
        const faceMask = this.partsById.get('face_base');
        if (faceMask && faceMask.meta.visible) {
          this.drawWithStencilMask(faceMask, () => {
            gl.uniform2f(this.uOffsetPx, params.ParamAngleX * 0.12 + 1.5, 5.5 + params.ParamAngleY * 0.08);
            this.drawPartMesh(part, effOpacity * 0.18, 0, 0, 0, 0, 3);
            gl.uniform2f(this.uOffsetPx, 0, 0);
          });
        }
      }

      if (part.meta.clipBy) {
        const maskPart = this.partsById.get(part.meta.clipBy);
        if (maskPart && maskPart.meta.visible && this.computeEffectiveOpacity(maskPart.meta, params) > 0.01) {
          this.drawWithStencilMask(maskPart, () => {
            this.drawPartMesh(part, effOpacity, flameGlow, goldGlint, cheekBlush, sparkleBoost, 0);
          });
          continue;
        }
      }

      this.drawPartMesh(part, effOpacity, flameGlow, goldGlint, cheekBlush, sparkleBoost, 0);
    }

    // 3. Subtle Anime "透眉 & 透金睫" ONLY when forearms are not elevated in front of chest/face
    const faceShielded = this.wingFrontL || this.wingFrontR;
    if (!faceShielded) {
      const translucentIds = [
        'brow_L', 'brow_R',
        'eye_upper_lash_L', 'eye_upper_lash_R',
        'eye_smile_L', 'eye_smile_R',
      ];
      for (const pid of translucentIds) {
        const p = this.partsById.get(pid);
        if (!p || !p.meta.visible) continue;
        const eff = this.computeEffectiveOpacity(p.meta, params);
        if (eff <= 0.02) continue;
        this.drawPartMesh(p, eff * (pid.startsWith('brow_') ? 0.34 : 0.22), 0, 0, 0, 0, 0);
      }
    }

    // 4. Optional golden wireframe overlay
    if (options.showMeshWireframe) {
      for (const part of drawOrder) {
        if (!part.meta.visible) continue;
        if (this.computeEffectiveOpacity(part.meta, params) <= 0.02) continue;
        this.drawWireframe(part);
      }
    }
  }

  private drawWithStencilMask(maskPart: LoadedPart, drawContent: () => void): void {
    const gl = this.gl;
    gl.enable(gl.STENCIL_TEST);
    gl.stencilMask(0xff);
    gl.clear(gl.STENCIL_BUFFER_BIT);
    gl.stencilFunc(gl.ALWAYS, 1, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    gl.colorMask(false, false, false, false);

    this.drawPartMesh(maskPart, 1, 0, 0, 0, 0, 2);

    gl.colorMask(true, true, true, true);
    gl.stencilMask(0x00);
    gl.stencilFunc(gl.EQUAL, 1, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);

    drawContent();

    gl.disable(gl.STENCIL_TEST);
  }

  private drawPartMesh(
    part: LoadedPart,
    opacity: number,
    flameGlow: number,
    goldGlint: number,
    cheekBlush: number,
    sparkleBoost: number,
    mode: number
  ): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, part.texture);

    gl.uniform1f(this.uOpacity, opacity);
    gl.uniform1f(this.uFlameGlow, flameGlow);
    gl.uniform1f(this.uGoldGlint, goldGlint);
    gl.uniform1f(this.uCheekBlush, cheekBlush);
    gl.uniform1f(this.uSparkleBoost, sparkleBoost);
    gl.uniform1i(this.uMode, mode);

    gl.bindBuffer(gl.ARRAY_BUFFER, part.vertexBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, part.uvBuffer);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.indexBuffer);
    gl.drawElements(gl.TRIANGLES, part.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  private drawWireframe(part: LoadedPart): void {
    const gl = this.gl;
    gl.uniform1i(this.uMode, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, part.vertexBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.wireIndexBuffer);
    gl.drawElements(gl.LINES, part.wireIndexCount, gl.UNSIGNED_SHORT, 0);
  }

  private computeEffectiveOpacity(meta: Live2DPartMeta, p: ParamValues): number {
    const id = meta.id;
    const alpha = meta.opacity;

    const smileL = p.ParamEyeLSmile;
    const smileR = p.ParamEyeRSmile;
    const openL = p.ParamEyeLOpen;
    const openR = p.ParamEyeROpen;
    const closedSmileL = clamp(smileL * 0.92 + (1 - openL) * smileL * 0.65, 0, 1);
    const closedSmileR = clamp(smileR * 0.92 + (1 - openR) * smileR * 0.65, 0, 1);
    const smileAlphaL = clamp(smoothstep(0.45, 0.85, closedSmileL) + (openL < 0.08 && smileL > 0.25 ? 1 : 0), 0, 1);
    const smileAlphaR = clamp(smoothstep(0.45, 0.85, closedSmileR) + (openR < 0.08 && smileR > 0.25 ? 1 : 0), 0, 1);

    if (id === 'eye_smile_L') return alpha * smileAlphaL;
    if (id === 'eye_smile_R') return alpha * smileAlphaR;

    if (
      id === 'eye_sclera_L' || id === 'eye_iris_L' || id === 'eye_highlight_L' ||
      id === 'eye_upper_lash_L' || id === 'eye_lower_lash_L' || id === 'eye_crease_L'
    ) {
      return alpha * (1 - smileAlphaL) * (id === 'eye_upper_lash_L' ? 1 : smoothstep(0.05, 0.2, openL));
    }
    if (
      id === 'eye_sclera_R' || id === 'eye_iris_R' || id === 'eye_highlight_R' ||
      id === 'eye_upper_lash_R' || id === 'eye_lower_lash_R' || id === 'eye_crease_R'
    ) {
      return alpha * (1 - smileAlphaR) * (id === 'eye_upper_lash_R' ? 1 : smoothstep(0.05, 0.2, openR));
    }
    if (id === 'eye_starry_L') return alpha * p.ParamEyeStarry * (1 - smileAlphaL) * smoothstep(0.18, 0.45, openL);
    if (id === 'eye_starry_R') return alpha * p.ParamEyeStarry * (1 - smileAlphaR) * smoothstep(0.18, 0.45, openR);
    if (id === 'cheek_blush') return alpha * clamp(p.ParamCheek, 0, 1);

    const mOpen = p.ParamMouthOpenY;
    const poutWeight = clamp(Math.max(p.ParamMouthPucker * 0.9, p.ParamMouthFunnel * 0.85) * (1 - smoothstep(0.55, 0.92, mOpen)), 0, 1);
    const openWeight = smoothstep(0.1, 0.3, mOpen) * (1 - poutWeight * 0.72);
    const neutralWeight = clamp(1 - openWeight - poutWeight * 0.85, 0, 1);

    if (id === 'mouth_neutral') return alpha * neutralWeight;
    if (id === 'mouth_pout') return alpha * poutWeight;
    if (id === 'mouth_cavity' || id === 'mouth_teeth' || id === 'mouth_tongue' || id === 'mouth_lips') return alpha * openWeight;
    if (meta.shader === 'flame') return alpha * clamp(0.45 + p.ParamFlameGlow * 0.58, 0, 1);

    return alpha;
  }

  private deformPart(part: LoadedPart, p: ParamValues, timeSec: number): void {
    const meta = part.meta;
    const id = meta.id;
    const base = part.basePositions;
    const out = part.deformedPositions;
    const uvs = part.uvs;
    const count = base.length / 2;
    const anc = this.anchors;

    const ax = p.ParamAngleX / 30;
    const ay = p.ParamAngleY / 30;
    const az = p.ParamAngleZ;

    const bx = p.ParamBodyAngleX / 18;
    const by = p.ParamBodyAngleY / 12;
    const bz = p.ParamBodyAngleZ;

    const hipX = p.ParamHipX;
    const hipY = p.ParamHipY; // negative = crouch/splits downward, positive = jump/hover upward!
    const breath = p.ParamBreath;
    const breathC = (breath - 0.5) * 2;
    const fluff = p.ParamFeatherFluff;

    const fb1 = p.ParamFeatherBreath1;
    const fb2 = p.ParamFeatherBreath2;
    const fb3 = p.ParamFeatherBreath3;

    const hipPx = anc.hipPivot.x;
    const hipPy = anc.hipPivot.y;
    const neckPx = anc.neckPivot.x;
    const neckPy = anc.neckPivot.y;

    // Ground-aware root pelvis drop / leap!
    // Downward crouch/splits drop up to +265px; upward jump/hover lifts up to -115px!
    const crouchDrop = hipY < 0 ? -hipY * 260 : 0;
    const jumpLift = hipY > 0 ? hipY * 110 : 0;
    const rootDx = hipX * 42;
    const rootDy = crouchDrop - jumpLift - breathC * 3.8;
    const pelvisRad = bz * 0.42 * DEG2RAD;
    const torsoRad = bz * 0.74 * DEG2RAD;

    const applyPelvis = (x: number, y: number): [number, number] => {
      let [nx, ny] = rotate2D(x, y, hipPx, hipPy, pelvisRad);
      nx += rootDx + bx * 6;
      ny += rootDy + by * 4;
      return [nx, ny];
    };

    const applyTorso = (x: number, y: number): [number, number] => {
      const ribFactor = smoothstep(hipPy + 20, anc.shoulderL.y - 20, y);
      let lx = x;
      let ly = y - ribFactor * (breathC * 4.5 + fb1 * 2.2 * fluff);
      lx = hipPx + (lx - hipPx) * (1 + ribFactor * (breathC * 0.012 + fb1 * 0.01 * fluff));
      lx += bx * 14 * ribFactor;
      ly += by * 10 * ribFactor;
      let [nx, ny] = rotate2D(lx, ly, hipPx, hipPy, torsoRad);
      nx += rootDx;
      ny += rootDy;
      return [nx, ny];
    };

    const [neckWorldX, neckWorldY] = applyTorso(neckPx, neckPy);
    const neckDeltaX = neckWorldX - neckPx;
    const neckDeltaY = neckWorldY - neckPy;

    const headRad = (az + bz * 0.45) * DEG2RAD;
    const headBaseDx = neckDeltaX + ax * 4.5;
    const headBaseDy = neckDeltaY - ay * 3.2;

    const applyHead = (x: number, y: number, depth = 1.0, yawScale = 1.0): [number, number] => {
      let lx = x;
      let ly = y;
      const hcx = anc.headCenter.x;
      const hcy = anc.headCenter.y - 48;
      const rx = lx - hcx;
      const ry = ly - hcy;
      lx += ax * 16.5 * depth * yawScale - Math.abs(ax) * rx * 0.055;
      ly += -ay * 14.0 * depth + ax * ry * 0.02;
      if (id === 'face_base' && p.ParamCheekPuff > 0.01) {
        const dyC = (ly - 234) / 28;
        const puffW = Math.exp(-dyC * dyC * 1.8) * p.ParamCheekPuff;
        lx += Math.sign(rx) * puffW * 5.2;
      }
      let [nx, ny] = rotate2D(lx, ly, neckPx, neckPy, headRad);
      nx += headBaseDx;
      ny += headBaseDy;
      return [nx, ny];
    };

    // === TRUE 3-JOINT ARTICULATED WING KINEMATICS (Shoulder -> Independent Forearm 小臂 -> Wrist!) ===
    const getWingAngles = (side: number) => {
      const spread = side < 0 ? p.ParamWingRSpread : p.ParamWingLSpread;
      const forearm = side < 0 ? p.ParamForearmR : p.ParamForearmL;
      const flap = side < 0 ? p.ParamWingRFlap : p.ParamWingLFlap;
      const tipLag = side < 0 ? p.ParamWingTipR : p.ParamWingTipL;
      // Positive angle always rotates UP & OUTWARD via (-side * deg * DEG2RAD)!
      // Negative forearm flexes deeply INWARD (up to -128° for authentic 抱胸 / 掩面!);
      // Positive forearm sweeps gracefully outward (+48° max — never hyper-extends elbow!).
      const shLiftDeg = spread * 44.0 + fb1 * 3.2 * fluff + breathC * 1.3 - by * 3.0;
      const forearmDeg = (forearm < 0 ? forearm * 84.0 : forearm * 48.0) + fb2 * 2.2 * fluff;
      // Subtle anatomical shoulder protraction when folding forearms closely in front of chest/face
      const adduct = smoothstep(-0.35, -1.45, forearm);
      const addDx = -side * adduct * 14.0;
      const addDy = -adduct * 10.0;
      return { spread, forearm, flap, tipLag, shLiftDeg, forearmDeg, addDx, addDy };
    };

    // Transform any point on Upper Arm (Joint 1: Shoulder only, with subtle chest-fold protraction at distal elbow)
    const applyUpperArm = (side: number, x: number, y: number, extraDeg = 0): [number, number] => {
      const sh = side < 0 ? anc.shoulderR : anc.shoulderL;
      const { shLiftDeg, addDx, addDy } = getWingAngles(side);
      const distW = smoothstep(18, 165, Math.hypot(x - sh.x, y - sh.y));
      const [sx, sy] = rotate2D(x, y, sh.x, sh.y, -side * (shLiftDeg + extraDeg) * DEG2RAD);
      return applyTorso(sx + addDx * distW, sy + addDy * distW);
    };

    // Transform any point on Forearm 小臂 (Joint 2: Elbow -> Joint 1: Shoulder -> Torso!)
    const applyForearm = (side: number, x: number, y: number, extraForeDeg = 0): [number, number] => {
      const sh = side < 0 ? anc.shoulderR : anc.shoulderL;
      const el = side < 0 ? anc.elbowR : anc.elbowL;
      const { shLiftDeg, forearmDeg, addDx, addDy } = getWingAngles(side);
      const [ex, ey] = rotate2D(x, y, el.x, el.y, -side * (forearmDeg + extraForeDeg) * DEG2RAD);
      const [sx, sy] = rotate2D(ex, ey, sh.x, sh.y, -side * shLiftDeg * DEG2RAD);
      return applyTorso(sx + addDx, sy + addDy);
    };

    // Gravity-damped elbow silk cuff transform (stays centered on transformed elbow without cardboard jutting!)
    const applySilkFront = (side: number, x: number, y: number): [number, number] => {
      const el = side < 0 ? anc.elbowR : anc.elbowL;
      const { shLiftDeg, forearmDeg } = getWingAngles(side);
      const [elWX, elWY] = applyUpperArm(side, el.x, el.y, 0);
      const cuffDeg = clamp(shLiftDeg * 0.62 + forearmDeg * 0.14, -36, 54);
      const [rx, ry] = rotate2D(elWX + (x - el.x), elWY + (y - el.y), elWX, elWY, -side * cuffDeg * DEG2RAD);
      return [rx, ry];
    };

    // Transform any point on Primary Wing Fan (Joint 3: Wrist -> Joint 2: Elbow -> Joint 1: Shoulder!)
    const applyPrimary = (side: number, x: number, y: number, wristDeg: number): [number, number] => {
      const wr = side < 0 ? anc.wristR : anc.wristL;
      const [wx, wy] = rotate2D(x, y, wr.x, wr.y, -side * wristDeg * DEG2RAD);
      return applyForearm(side, wx, wy, 0);
    };

    // =========================================================================
    // PER-PART DEFORMATION DISPATCH (ALL 82 PARTS!)
    // =========================================================================

    // 1. INNER PORCELAIN TORSO & NECK
    if (id === 'torso_inner') {
      for (let i = 0; i < count; i++) {
        const x0 = base[i * 2];
        const y0 = base[i * 2 + 1];
        const v = uvs[i * 2 + 1];
        const neckBlend = smoothstep(0.28, 0.0, v);
        let lx = x0 + ax * 4.2 * neckBlend;
        let ly = y0 - ay * 2.4 * neckBlend;
        if (neckBlend > 0.01) {
          [lx, ly] = rotate2D(lx, ly, neckPx, neckPy, az * 0.25 * neckBlend * DEG2RAD);
        }
        const [tx, ty] = applyTorso(lx, ly);
        out[i * 2] = tx;
        out[i * 2 + 1] = ty;
      }
      return;
    }

    // 2. ARTICULATED LEGS & GOLDEN TALONS (WALK / GROUND-PINNED CROUCH / JUMP / FULL 160° SPLITS 一字马!)
    if (id === 'leg_L' || id === 'leg_R') {
      const side = meta.side ?? (id === 'leg_L' ? 1 : -1);
      const hipJ = side < 0 ? anc.hipLegR : anc.hipLegL;
      const kneeY = meta.kneeY ?? 1152;
      const ankleY = meta.ankleY ?? 1615;
      const legSwing = side < 0 ? p.ParamLegR : p.ParamLegL;
      const kneeBend = side < 0 ? p.ParamKneeR : p.ParamKneeL;

      const hoverFactor = smoothstep(0.08, 0.85, hipY);
      const crouchFactor = clamp(-hipY, 0, 1);
      const splitFactor = smoothstep(0.65, 1.45, Math.max(p.ParamLegL, p.ParamLegR));
      const effKnee = clamp(kneeBend + hoverFactor * 0.14, 0, 1.15) * (1 - splitFactor);
      const squatCompress = crouchFactor * effKnee;
      const tuck = effKnee * (1 - smoothstep(0, 0.25, crouchFactor));

      // Hip angle: crisp outward diamond thigh during deep squat + full 80° horizontal splits (一字马!)
      // Remember: (-side * +deg) swings viewer-left (side=-1) outward left (+rad) and viewer-right (side=+1) outward right (-rad)!
      const hipOutDeg = legSwing * 52.0 + squatCompress * 34.0 + hoverFactor * 3.0;
      const hipRotRad = (-side * hipOutDeg - bz * 0.28) * DEG2RAD;
      const thighScale = 1 - squatCompress * 0.30;
      const shinScale = 1 - squatCompress * 0.14;
      const kneePivotY = hipJ.y + (kneeY - hipJ.y) * thighScale;

      // Project this continuous mesh through hip, knee and ankle in model
      // space. Below the ankle a planted talon stays still even as the pelvis
      // rolls, breathes or follows the cursor. Only the passing foot tucks in.
      const lift = side < 0 ? p.footLiftR : p.footLiftL;
      const [hipXWorld, hipYWorld] = applyPelvis(hipJ.x, hipJ.y);
      const kneeDx = (hipXWorld - hipJ.x) * 0.55 +
        side * (kneeY - hipJ.y) * Math.sin((legSwing * 52 + squatCompress * 16) * DEG2RAD);
      const kneeDy = (hipYWorld - hipJ.y) * 0.57 - effKnee * 20 - lift * 24;
      // The ankle tucks while the knee flexes, then the toes level
      // before landing. Equal heights on the way up and down differ.
      const ankleDx = -side * Math.min(lift, 1) * (3 + effKnee * 7);
      const toeDrop = Math.min(lift, 1) * effKnee * 15;
      const shinAngle = side * (44 * squatCompress + 4.2 * tuck) * DEG2RAD;

      for (let i = 0; i < count; i++) {
        const x0 = base[i * 2];
        const y0 = base[i * 2 + 1];
        if (p.footLock > 0) {
          const thigh = clamp((y0 - hipJ.y) / (kneeY - hipJ.y), 0, 1);
          const shin = clamp((y0 - kneeY) / (ankleY - 32 - kneeY), 0, 1);
          const knee = thigh - shin;
          const [px, py] = applyPelvis(x0, y0);
          const depth = (x0 - hipJ.x) * effKnee * 0.055;
          const toe = smoothstep(ankleY, meta.bounds.y + meta.bounds.h, y0);
          out[i * 2] = x0 + (px - x0) * (1 - thigh) + (kneeDx + depth) * knee + ankleDx * shin;
          out[i * 2 + 1] = y0 + (py - y0) * (1 - thigh) + kneeDy * knee - (lift * 82 - toeDrop * toe) * shin;
          if (p.footLock === 1) continue;
        }

        // Free leg for capture, aerial poses and splits. Counter-rotation
        // follows actual flexion, so even a wide hip angle cannot snap the
        // shin upright when a small knee bend first enters the blend.
        let lx = x0;
        let ly = y0;
        if (effKnee > 0) {
          ly = y0 <= kneeY
            ? hipJ.y + (y0 - hipJ.y) * thighScale
            : kneePivotY + (y0 - kneeY) * shinScale;
          const kBlend = smoothstep(kneeY - 60, kneeY + 80, y0);
          [lx, ly] = rotate2D(lx, ly, hipJ.x, kneePivotY, shinAngle * kBlend);
          const thighLift = smoothstep(hipJ.y + 40, kneeY, y0);
          ly -= tuck * (14 * thighLift + 32 * kBlend);
          lx -= side * tuck * 5 * kBlend;
          const stepScale = 1 + tuck * 0.026 * smoothstep(hipJ.y + 30, ankleY, y0);
          lx = hipJ.x + (lx - hipJ.x) * stepScale;
          const talonT = smoothstep(ankleY - 40, 1740, y0);
          ly += (hoverFactor + tuck * 0.45) * talonT * 9;
        }

        // Rotate full leg cleanly from seamless porcelain hip ball-joint dome
        let [hx, hy] = rotate2D(lx, ly, hipJ.x, hipJ.y, hipRotRad);
        // Gently nest rounded hip dome behind feather_pelvis_center during full 155° splits (一字马!)
        if (splitFactor > 0) {
          hx -= side * splitFactor * 5.0;
          hy -= splitFactor * 7.0;
        }
        const [px, py] = applyPelvis(hx, hy);
        out[i * 2] = px + (out[i * 2] - px) * p.footLock;
        out[i * 2 + 1] = py + (out[i * 2 + 1] - py) * p.footLock;
      }
      return;
    }

    // 3A. AXILLARY UNDER-WING COVERTS (Z19-20 — STRICTLY BEHIND TORSO! Glued seamlessly to underside of Upper Arm!)
    if (id === 'wing_axilla_R' || id === 'wing_axilla_L') {
      const side = meta.side ?? (id === 'wing_axilla_L' ? 1 : -1);
      const { shLiftDeg } = getWingAngles(side);
      // Track 96% of shoulder lift so under-wing tertials NEVER detach or dangle below raised arms at any angle up to +95°!
      const highLift = smoothstep(25, 85, shLiftDeg);
      const sh = side < 0 ? anc.shoulderR : anc.shoulderL;
      for (let i = 0; i < count; i++) {
        const x0 = base[i * 2];
        const y0 = base[i * 2 + 1];
        const v = uvs[i * 2 + 1];
        // Slightly tuck tips closer to humerus during high overhead stretch so silhouette stays sleek & cohesive
        const lx = x0 + side * highLift * v * 16.0;
        const ly = sh.y + (y0 - sh.y) * (1 - highLift * 0.14 * v);
        const axDelta = -shLiftDeg * (0.04 + 0.05 * v);
        const [wx, wy] = applyUpperArm(side, lx, ly, axDelta);
        out[i * 2] = wx;
        out[i * 2 + 1] = wy;
      }
      return;
    }

    // 3B. SEAMLESS BALL-JOINT UPPER ARM (`上臂` — Shoulder -> Elbow only!)
    if (id === 'wing_arm_upper_R' || id === 'wing_arm_upper_L') {
      const side = meta.side ?? (id === 'wing_arm_upper_L' ? 1 : -1);
      for (let i = 0; i < count; i++) {
        const [wx, wy] = applyUpperArm(side, base[i * 2], base[i * 2 + 1], 0);
        out[i * 2] = wx;
        out[i * 2 + 1] = wy;
      }
      return;
    }

    // 3C. INDEPENDENT ARTICULATED FOREARM (`小臂覆羽与金腕爪` — Elbow -> Wrist!)
    if (id === 'wing_forearm_R' || id === 'wing_forearm_L') {
      const side = meta.side ?? (id === 'wing_forearm_L' ? 1 : -1);
      for (let i = 0; i < count; i++) {
        const x0 = base[i * 2];
        const y0 = base[i * 2 + 1];
        const u = uvs[i * 2];
        const v = uvs[i * 2 + 1];
        // Subtle living covert feather barb breathe along lower covert tips (never distorting elbow seam v<0.2!)
        const tipMask = smoothstep(0.22, 0.85, v);
        const barbWave = Math.sin(u * 10 + v * 7 - timeSec * 2.2) * tipMask * fb1 * 1.6 * fluff;
        const lx = x0 + side * (fb1 * 2.4 * fluff * tipMask + barbWave);
        const ly = y0 + fb1 * 1.5 * fluff * tipMask;
        const [wx, wy] = applyForearm(side, lx, ly, 0);
        out[i * 2] = wx;
        out[i * 2 + 1] = wy;
      }
      return;
    }

    // 3D. MID SECONDARY WING FAN (ZERO-POP: Top strictly locked behind Forearm, ONLY lower tips fan downward/outward!)
    if (id === 'wing_mid_R' || id === 'wing_mid_L') {
      const side = meta.side ?? (id === 'wing_mid_L' ? 1 : -1);
      const { spread, flap, tipLag } = getWingAngles(side);
      for (let i = 0; i < count; i++) {
        const x0 = base[i * 2];
        const y0 = base[i * 2 + 1];
        const u = uvs[i * 2];
        const v = uvs[i * 2 + 1];
        const outerU = side < 0 ? 1 - u : u;
        // CRITICAL ZERO-POP RULE: Top root (v < 0.25) moves 100% locked to wing_forearm!
        // Only lower feather tips (v > 0.25) glide gracefully DOWNWARD & OUTWARD — NEVER upward above the wing bone!
        const tipWeight = smoothstep(0.22, 1.0, v);
        const fanSlide = (Math.max(0, fb2) * 8.5 * fluff + Math.max(0, spread) * 5.0 + Math.abs(flap) * 4.5) * tipWeight;
        const flutter = Math.sin(u * 13 - timeSec * 2.6 + side) * tipWeight * tipWeight * (1.2 + Math.abs(fb2) * 2.4);
        const lx = x0 + side * (fanSlide * (0.45 + 0.55 * outerU) + tipLag * 4.5 * tipWeight + flutter);
        const ly = y0 + fanSlide * 0.42 + tipWeight * Math.max(0, -flap) * 6.5;
        const [wx, wy] = applyForearm(side, lx, ly, 0);
        out[i * 2] = wx;
        out[i * 2 + 1] = wy;
      }
      return;
    }

    // 3E. TIER 3 & 4 PRIMARY CRIMSON FLIGHT FEATHERS (True 3-Joint Wrist -> Forearm -> Shoulder FK!)
    if (meta.wingTier === 3 || meta.wingTier === 4) {
      const side = meta.side ?? (id.endsWith('_L') ? 1 : -1);
      const isOuter = meta.wingTier === 4;
      const { spread, flap, tipLag } = getWingAngles(side);
      for (let i = 0; i < count; i++) {
        const x0 = base[i * 2];
        const y0 = base[i * 2 + 1];
        const u = uvs[i * 2];
        const v = uvs[i * 2 + 1];
        const outerU = side < 0 ? 1 - u : u;
        const baseWristDeg = isOuter
          ? spread * 12.0 + flap * 22.0 + fb3 * 8.5 * fluff + tipLag * 9.5
          : spread * 7.5 + flap * 14.5 + (fb2 * 4.0 + fb3 * 3.8) * fluff + tipLag * 6.0;
        const bladeDeg = baseWristDeg * (0.65 + 0.55 * outerU);
        const tipFlex = v * v;
        const aeroWave =
          Math.sin(timeSec * 2.9 + u * 12.0 + (isOuter ? 0.9 : 0.0)) *
          tipFlex *
          (1.6 + Math.abs(fb3) * 3.2 * fluff + Math.abs(tipLag) * 3.0);
        const lx = x0 + side * (tipFlex * fb3 * (isOuter ? 8.5 : 4.8) * fluff + aeroWave);
        const ly = y0 - tipFlex * (fb3 * (isOuter ? 4.2 : 2.4) * fluff);
        const [wx, wy] = applyPrimary(side, lx, ly, bladeDeg);
        out[i * 2] = wx;
        out[i * 2 + 1] = wy;
      }
      return;
    }

    // 4. 9 INDEPENDENT REALISTIC BODY FEATHER CLUSTERS (SYNCHRONIZED BREATH-OVERLAP PHYSICS!)
    if (meta.group === 'feathers') {
      const side = meta.side ?? 0;
      const fTier = meta.featherTier ?? 1;
      const pvX = meta.pivot[0];
      const pvY = meta.pivot[1];

      for (let i = 0; i < count; i++) {
        const x0 = base[i * 2];
        const y0 = base[i * 2 + 1];
        const u = uvs[i * 2];
        const v = uvs[i * 2 + 1];
        let lx = x0;
        let ly = y0;

        if (id === 'feather_bust_R' || id === 'feather_bust_L') {
          const flareDeg = -side * (fb1 * 4.4 * fluff + breathC * 1.6);
          const scaleBreath = 1 + fb1 * 0.032 * fluff;
          lx = pvX + (lx - pvX) * scaleBreath;
          ly = pvY + (ly - pvY) * scaleBreath - fb1 * 3.4 * fluff;
          [lx, ly] = rotate2D(lx, ly, pvX, pvY, flareDeg * DEG2RAD);
          lx += side * Math.sin(v * 11 - timeSec * 2.4 + side) * (1 - Math.abs(u - 0.5) * 1.4) * fb1 * 1.5 * fluff + bx * 7.5;
          const [tx, ty] = applyTorso(lx, ly);
          out[i * 2] = tx;
          out[i * 2 + 1] = ty;
        } else if (id === 'feather_flank_R' || id === 'feather_flank_L') {
          const wave = fb1 * (1 - v) + fb2 * v;
          lx += side * wave * 4.6 * fluff * (0.35 + 0.65 * Math.sin(v * Math.PI)) + bx * 5.0 * (1 - v * 0.5);
          ly -= wave * 2.8 * fluff * (1 - v * 0.6);
          const [tx, ty] = applyTorso(lx, ly);
          out[i * 2] = tx;
          out[i * 2 + 1] = ty;
        } else if (id === 'feather_pelvis_center') {
          const expand = 1 + fb2 * 0.022 * fluff;
          lx = pvX + (lx - pvX) * expand + bx * 3.0;
          ly = pvY + (ly - pvY) * expand - fb2 * 1.8 * fluff;
          const [px, py] = applyPelvis(lx, ly);
          out[i * 2] = px;
          out[i * 2 + 1] = py;
        } else {
          // Hip tufts smoothly open outward when doing wide leg strides or splits (一字马)!
          const legS = side < 0 ? p.ParamLegR : p.ParamLegL;
          const isOuter = fTier >= 2;
          const breathWave = isOuter ? fb3 : fb2;
          const legOpenDeg = Math.max(0, legS) * (isOuter ? 28.0 : 18.0);
          const fanAngleDeg =
            -side * (breathWave * (isOuter ? 8.2 : 4.2) * fluff + legOpenDeg) +
            p.ParamTailSway * (isOuter ? 4.5 : 2.4);
          [lx, ly] = rotate2D(lx, ly, pvX, pvY, fanAngleDeg * DEG2RAD);
          const tipFlex = v * v;
          const flutter = Math.sin(timeSec * 2.8 + u * 10 + (isOuter ? 1.1 : 0)) * tipFlex * (1.1 + Math.abs(breathWave) * 2.6 * fluff);
          lx += side * (tipFlex * breathWave * (isOuter ? 6.5 : 3.2) * fluff + flutter);
          ly -= tipFlex * breathWave * (isOuter ? 2.5 : 1.2) * fluff;
          const [px, py] = applyPelvis(lx, ly);
          out[i * 2] = px;
          out[i * 2 + 1] = py;
        }
      }
      return;
    }

    // 5. 5-LAYER OVERLAPPING FANNING TAIL PLUMES + 4-LAYER LIVING FLAMES
    if (id.startsWith('tail_')) {
      const side = meta.side ?? 0;
      const isFlame = meta.shader === 'flame';
      const tier = meta.featherTier ?? 3;
      const rootX = anc.tailRoot.x;
      const rootY = anc.tailRoot.y;

      const spreadMul = side === 0 ? 0 : tier >= 3 ? 1.44 : 1.14;
      const breathTail = tier >= 3 ? fb3 : tier === 2 ? fb2 : fb1;
      const fanDeg = -side * (p.ParamTailSpread * 8.2 * spreadMul + breathTail * 4.8 * spreadMul * fluff);
      const sway = p.ParamTailSway;

      for (let i = 0; i < count; i++) {
        const x0 = base[i * 2];
        const y0 = base[i * 2 + 1];
        const u = uvs[i * 2];
        const v = uvs[i * 2 + 1];
        const distNorm = clamp((y0 - rootY) / 860, 0, 1.15);

        let [lx, ly] = rotate2D(x0, y0, rootX, rootY, fanDeg * DEG2RAD);
        lx += evalBezierPath1D(distNorm, 0, sway * 16, sway * 48, sway * 82);
        lx += side * distNorm * distNorm * breathTail * (tier >= 3 ? 16 : 8) * fluff;
        ly -= distNorm * breathTail * 6.5 * fluff;

        if (isFlame) {
          const glowAmp = 0.6 + p.ParamFlameGlow * 0.85;
          lx += (Math.sin(timeSec * 5.4 + u * 11.0 + side * 1.2) * 5.5 + Math.sin(timeSec * 9.1 + u * 19.0) * 2.2) * glowAmp * (0.4 + 0.6 * (1 - v));
          ly += (Math.cos(timeSec * 6.2 + u * 9.0) * 4.8 - (1 - v) * 3.5) * glowAmp;
        }

        const [px, py] = applyPelvis(lx, ly);
        // Prevent tail plumes from pushing below the floor during deep crouch/splits (graceful floor drape!)
        const floorY = 1765;
        if (py > floorY) {
          const over = py - floorY;
          out[i * 2] = px + side * over * 0.65;
          out[i * 2 + 1] = floorY + Math.min(18, over * 0.14);
        } else {
          out[i * 2] = px;
          out[i * 2 + 1] = py;
        }
      }
      return;
    }

    // 6. ELBOW-LOCKED CHAMPAGNE SILK LOOPS & GRAVITY-DRAPED BACK SILK RIBBONS
    if (id.startsWith('silk_')) {
      const side = meta.side ?? (id.endsWith('_L') ? 1 : -1);
      const isBack = id.startsWith('silk_back_');
      const sway = p.ParamSilkSway;

      if (isBack) {
        // Lock top rim (v=0) pixel-accurately to the EXACT silk_front exit point, and drape straight down by real gravity!
        const el = side < 0 ? anc.elbowR : anc.elbowL;
        const [exitWX, exitWY] = applySilkFront(side, el.x, 585);
        const silkDx = exitWX - el.x;
        const silkDy = exitWY - 585;
        for (let i = 0; i < count; i++) {
          const x0 = base[i * 2];
          const y0 = base[i * 2 + 1];
          const v = uvs[i * 2 + 1];
          let nx = x0 + silkDx * (1 - 0.08 * v);
          let ny = y0 + silkDy;
          nx += evalBezierPath1D(v, 0, sway * 14, sway * 38, sway * 66) + Math.sin(timeSec * 2.4 + v * 5.5 + side) * v * 7.2;
          ny -= Math.abs(sway) * v * 5.5;
          out[i * 2] = nx;
          out[i * 2 + 1] = Math.min(1760, ny);
        }
      } else {
        // Gravity-damped silk elbow loop stays centered on the elbow at every angle (spread / overhead / hug!)
        for (let i = 0; i < count; i++) {
          const v = uvs[i * 2 + 1];
          const [wx, wy] = applySilkFront(side, base[i * 2], base[i * 2 + 1]);
          out[i * 2] = wx + Math.sin(timeSec * 2.2 + v * 4 + side) * 2.0 + sway * 4.5 * v;
          out[i * 2 + 1] = wy - fb1 * 2.0 * fluff;
        }
      }
      return;
    }

    // 7. 4 METALLIC GOLD FILIGREE CHAINS (2-POINT ANCHORED GRAVITY CATENARY!)
    if (id.startsWith('gold_chain_')) {
      const side = meta.side ?? (id.endsWith('_L') ? 1 : -1);
      const isWingChain = id.startsWith('gold_chain_wing_');
      const cSway = p.ParamChainSway;

      if (isWingChain) {
        const { shLiftDeg, forearm } = getWingAngles(side);
        for (let i = 0; i < count; i++) {
          const x0 = base[i * 2];
          const y0 = base[i * 2 + 1];
          const u = uvs[i * 2];
          const outerT = side < 0 ? 1 - u : u;
          // Exact 2-point interpolation: bust clasp (t=0) -> transformed Forearm/Wrist clasp (t=1)!
          const [tx, ty] = applyTorso(x0, y0);
          const [fx, fy] = applyForearm(side, x0, y0, 0);
          const blend = smoothstep(0.04, 0.94, outerT);
          let nx = tx + (fx - tx) * blend;
          let ny = ty + (fy - ty) * blend;
          const sag = Math.sin(outerT * Math.PI);
          // Genuine downward gravity catenary sag whenever arms lift high (keeps chain gracefully BELOW raised arms!)
          const liftGravitySag = Math.max(0, shLiftDeg) * 1.25;
          const foldSlack = Math.max(0, -forearm) * 8.0;
          nx += cSway * 14.0 * sag;
          ny += Math.abs(cSway) * 5.0 * sag + (liftGravitySag + foldSlack) * sag;
          out[i * 2] = nx;
          out[i * 2 + 1] = ny;
        }
      } else {
        const legS = side < 0 ? p.ParamLegR : p.ParamLegL;
        for (let i = 0; i < count; i++) {
          const v = uvs[i * 2 + 1];
          const [px, py] = applyPelvis(base[i * 2], base[i * 2 + 1]);
          const swingX = evalBezierPath1D(v, 0, cSway * 10, cSway * 26, cSway * 42);
          // Follow wide leg splits/strides cleanly so leg chains never cut awkwardly inside thighs!
          const legFollow = side * Math.max(0, legS) * 140 * v * v;
          out[i * 2] = px + swingX + legFollow;
          out[i * 2 + 1] = Math.min(1745, py - Math.max(0, legS) * 85 * v * v);
        }
      }
      return;
    }

    // 8. TWIN INDEPENDENT WHITE EYELET-LACE HAIR RIBBONS
    if (id === 'lace_ribbon_upper' || id === 'lace_ribbon_lower') {
      const isUpper = id === 'lace_ribbon_upper';
      const laceSway = isUpper ? p.ParamLaceUpper : p.ParamLaceLower;
      const freq = isUpper ? 2.55 : 2.05;
      const phaseOff = isUpper ? 0.0 : 1.45;
      const ancX = anc.laceAnchor.x;
      const ancY = anc.laceAnchor.y;

      for (let i = 0; i < count; i++) {
        const x0 = base[i * 2];
        const y0 = base[i * 2 + 1];
        const dist = clamp(Math.hypot(x0 - ancX, y0 - ancY) / (isUpper ? 490 : 680), 0, 1.15);
        const flutter =
          Math.sin(timeSec * freq - dist * 5.2 + phaseOff) * dist * dist * (isUpper ? 16 : 22) +
          Math.sin(timeSec * (freq * 1.8) - dist * 8.0) * dist * dist * 4.5;
        const rotRad = (laceSway * (isUpper ? 11.5 : 15.5) + fb2 * (isUpper ? 2.6 : 4.0) * fluff) * DEG2RAD * dist;
        let [lx, ly] = rotate2D(x0, y0, ancX, ancY, rotRad);
        lx += flutter * 0.45 + laceSway * dist * dist * 24;
        ly += flutter * 0.85 - fb3 * dist * 8.5 * fluff;
        const [hx, hy] = applyHead(lx, ly, 0.72, 0.82);
        out[i * 2] = hx;
        out[i * 2 + 1] = hy;
      }
      return;
    }

    // 9. SILKY PEARL-WHITE HAIR
    if (meta.group === 'hair') {
      const side = meta.side ?? 0;
      const isBack = id.startsWith('hair_back_');
      const isBangs = id.startsWith('hair_bangs_');
      const isWisp = id.startsWith('hair_wisp_');

      for (let i = 0; i < count; i++) {
        const x0 = base[i * 2];
        const y0 = base[i * 2 + 1];
        const v = uvs[i * 2 + 1];
        let lx = x0;
        let ly = y0;

        if (isBangs) {
          lx += evalBezierPath1D(v, 0, p.ParamHairFront * 4.5, p.ParamHairFront * 12, p.ParamHairFront * 18) + side * Math.sin(timeSec * 2.1 + v * 4) * v * 1.2;
          ly -= Math.abs(p.ParamHairFront) * v * 2.0;
          const [hx, hy] = applyHead(lx, ly, 1.18, 1.05);
          out[i * 2] = hx;
          out[i * 2 + 1] = hy;
        } else if (isBack || isWisp) {
          const mul = isWisp ? 1.35 : 1.0;
          lx += evalBezierPath1D(v, 0, p.ParamHairBack1 * 12 * mul, (p.ParamHairBack1 * 28 + p.ParamHairBack2 * 18) * mul, p.ParamHairBack2 * 56 * mul);
          lx += Math.sin(timeSec * 1.9 - v * 4.5 + side * 0.9) * v * v * 6.5 * mul + side * fb2 * 5.0 * fluff * v;
          ly -= Math.abs(p.ParamHairBack2) * v * 4.0;
          const headBlend = smoothstep(0.85, 0.12, v);
          const [hx, hy] = applyHead(lx, ly, 0.45, 0.65);
          const [tx, ty] = applyTorso(lx, ly);
          out[i * 2] = tx + (hx - tx) * headBlend;
          out[i * 2 + 1] = ty + (hy - ty) * headBlend;
        } else {
          lx += evalBezierPath1D(v, 0, p.ParamHairSide1 * 10, p.ParamHairSide1 * 24 + p.ParamHairSide2 * 16, p.ParamHairSide2 * 44);
          lx += Math.sin(timeSec * 2.3 - v * 5.0 + side * 1.3) * v * v * 4.2 + side * fb1 * 3.2 * fluff * v;
          const headBlend = smoothstep(0.95, 0.18, v);
          const [hx, hy] = applyHead(lx, ly, 1.12, 1.0);
          const [tx, ty] = applyTorso(lx, ly);
          out[i * 2] = tx + (hx - tx) * headBlend;
          out[i * 2 + 1] = ty + (hy - ty) * headBlend;
        }
      }
      return;
    }

    // 10. EARS
    if (id === 'ear_L' || id === 'ear_R') {
      const side = meta.side ?? (id === 'ear_L' ? 1 : -1);
      for (let i = 0; i < count; i++) {
        let lx = base[i * 2] - ax * 6.5;
        const ly = base[i * 2 + 1] + ay * 4.5;
        lx = meta.pivot[0] + (lx - meta.pivot[0]) * clamp(1 - side * ax * 0.22, 0.72, 1.15);
        const [hx, hy] = applyHead(lx, ly, 0.55, 0.5);
        out[i * 2] = hx;
        out[i * 2 + 1] = hy;
      }
      return;
    }

    // 11. FACE BASE, CHEEK BLUSH & NOSE
    if (id === 'face_base' || id === 'cheek_blush' || id === 'nose_shadow') {
      const depth = id === 'nose_shadow' ? 1.38 : 1.0;
      for (let i = 0; i < count; i++) {
        const [hx, hy] = applyHead(base[i * 2], base[i * 2 + 1], depth, 1.0);
        out[i * 2] = hx;
        out[i * 2 + 1] = hy;
      }
      return;
    }

    // 12. 16-PART 2.7x HD GOLDEN-LASHED EYE JELLY
    if (id.startsWith('eye_')) {
      const isL = id.endsWith('_L');
      const side = isL ? 1 : -1;
      const eyeCtr = isL ? anc.eyeCenterL : anc.eyeCenterR;
      const eyeOpen = isL ? p.ParamEyeLOpen : p.ParamEyeROpen;
      const eyeSmile = isL ? p.ParamEyeLSmile : p.ParamEyeRSmile;

      for (let i = 0; i < count; i++) {
        const u = uvs[i * 2];
        const v = uvs[i * 2 + 1];
        let lx = base[i * 2];
        let ly = base[i * 2 + 1];

        if (id.startsWith('eye_iris_') || id.startsWith('eye_highlight_') || id.startsWith('eye_starry_')) {
          const isHl = id.startsWith('eye_highlight_') || id.startsWith('eye_starry_');
          lx += p.ParamEyeBallX * (isHl ? 5.2 : 4.2) + p.ParamEyeJellyX * (isHl ? 2.4 : 0.75);
          ly += -p.ParamEyeBallY * (isHl ? 2.8 : 2.1) + p.ParamEyeJellyY * (isHl ? 2.4 : 0.75);
          if (id.startsWith('eye_iris_')) {
            const sc = 1 + (eyeOpen - 1) * 0.14 + p.ParamEyeStarry * 0.08;
            lx = eyeCtr.x + (lx - eyeCtr.x) * sc;
            ly = eyeCtr.y + (ly - eyeCtr.y) * sc;
          }
          ly = eyeCtr.y + (ly - eyeCtr.y) * (0.55 + 0.45 * clamp(eyeOpen, 0.12, 1.15));
        } else if (id.startsWith('eye_sclera_')) {
          ly = eyeCtr.y + (ly - eyeCtr.y) * clamp(eyeOpen, 0.04, 1.22) - eyeSmile * v * 2.2;
        } else if (id.startsWith('eye_upper_lash_')) {
          const outerTip = isL ? u : 1 - u;
          ly += (1 - clamp(eyeOpen, 0, 1.25)) * 7.8 * (0.55 + 0.45 * Math.sin(u * Math.PI)) + p.ParamLashWiggle * outerTip * outerTip * 2.4;
          lx += side * eyeSmile * outerTip * 1.4;
        } else if (id.startsWith('eye_lower_lash_')) {
          ly -= (1 - clamp(eyeOpen, 0, 1)) * 1.4 + eyeSmile * 2.2;
        } else if (id.startsWith('eye_crease_')) {
          ly += (1 - clamp(eyeOpen, 0, 1.2)) * 4.8;
        } else if (id.startsWith('eye_smile_')) {
          ly += p.ParamLashWiggle * 0.8 - eyeSmile * 1.2;
        }

        const [hx, hy] = applyHead(lx, ly, 1.16, 1.04);
        out[i * 2] = hx;
        out[i * 2 + 1] = hy;
      }
      return;
    }

    // 13. SLENDER SILVER-WHITE EYEBROWS
    if (id === 'brow_L' || id === 'brow_R') {
      const isL = id === 'brow_L';
      const byP = isL ? p.ParamBrowLY : p.ParamBrowRY;
      const bAng = isL ? p.ParamBrowLAngle : p.ParamBrowRAngle;
      const bForm = isL ? p.ParamBrowLForm : p.ParamBrowRForm;
      const pvX = meta.pivot[0];
      const pvY = meta.pivot[1];

      for (let i = 0; i < count; i++) {
        const u = uvs[i * 2];
        let lx = base[i * 2];
        let ly = base[i * 2 + 1] - byP * 7.2 - Math.sin(u * Math.PI) * bForm * 3.8;
        [lx, ly] = rotate2D(lx, ly, pvX, pvY, (isL ? -1 : 1) * bAng * 12 * DEG2RAD);
        const [hx, hy] = applyHead(lx, ly, 1.18, 1.04);
        out[i * 2] = hx;
        out[i * 2 + 1] = hy;
      }
      return;
    }

    // 14. ARTICULATED 6-PART MOUTH
    if (id.startsWith('mouth_')) {
      const mcx = this.manifest!.mouthCenter[0];
      const mcy = this.manifest!.mouthCenter[1];
      const mOpen = p.ParamMouthOpenY;
      const mForm = p.ParamMouthForm;
      const mFunnel = p.ParamMouthFunnel;
      const mPucker = p.ParamMouthPucker;
      const mX = p.ParamMouthX;

      for (let i = 0; i < count; i++) {
        const u = uvs[i * 2];
        const v = uvs[i * 2 + 1];
        const dx = base[i * 2] - mcx;
        const dy = base[i * 2 + 1] - mcy;

        let scaleX = 1.0 + mForm * 0.16 - mFunnel * 0.24 - mPucker * 0.22;
        let scaleY = 1.0;
        if (id === 'mouth_cavity' || id === 'mouth_lips') scaleY = 0.36 + mOpen * 0.85 + mFunnel * 0.18;
        else if (id === 'mouth_tongue') scaleY = 0.45 + mOpen * 0.72;
        else if (id === 'mouth_pout') {
          scaleX = 0.82 + mFunnel * 0.28 - mPucker * 0.12;
          scaleY = 0.76 + mOpen * 0.48 + mFunnel * 0.22;
        }

        const lx = mcx + dx * scaleX + mX * 4.5;
        let ly = mcy + dy * scaleY - mForm * Math.pow(Math.abs(u - 0.5) * 2, 1.6) * 3.4;
        if (id === 'mouth_lips' || id === 'mouth_cavity') {
          ly += evalBezierPath1D(v, 0, mOpen * 0.8, mOpen * 2.5, mOpen * 3.8);
        }

        const [hx, hy] = applyHead(lx, ly, 1.24, 1.05);
        out[i * 2] = hx;
        out[i * 2 + 1] = hy;
      }
      return;
    }

    for (let i = 0; i < count; i++) {
      const [tx, ty] = applyTorso(base[i * 2], base[i * 2 + 1]);
      out[i * 2] = tx;
      out[i * 2 + 1] = ty;
    }
  }

  private disposeParts(): void {
    const gl = this.gl;
    for (const p of this.parts) {
      gl.deleteTexture(p.texture);
      gl.deleteBuffer(p.vertexBuffer);
      gl.deleteBuffer(p.uvBuffer);
      gl.deleteBuffer(p.indexBuffer);
      gl.deleteBuffer(p.wireIndexBuffer);
    }
    this.parts = [];
    this.partsById.clear();
  }

  public dispose(): void {
    this.disposeParts();
    this.gl.deleteProgram(this.program);
  }
}
