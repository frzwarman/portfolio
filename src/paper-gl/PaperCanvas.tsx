"use client";

import { useEffect, useRef } from "react";
import { BOX, CHIT_BOXES, CHIT_H, CHIT_RULES, CHIT_TEXT, CHIT_W, TICK, TICK_PATH } from "./chit";
import {
  CURL,
  REST,
  R_DRAG,
  SHEET_FRACTION,
  SHEET_H,
  W_FOLLOW,
  W_LIFT,
  W_SETTLE,
  fitDistance,
  foldLine,
  followArc,
  grabAngle,
  makeCamera,
  pickCounter,
  springStep,
  unwrap,
  type Camera,
  type Pose,
} from "./curl";

/**
 * The WebGL2 half of PaperGL: a 41 x 49 grid (2,009 vertices) bent by a cylinder wrap in the vertex
 * shader, with analytic normals, a lit back face, a shadow map for the counter, and the chit's yellow
 * carbon copy lying beneath. Loaded with next/dynamic (ssr: false) after the page is idle; until then,
 * and whenever WebGL is missing or lost, PaperGL shows the same chit drawn in CSS.
 */
export type PaperCanvasProps = {
  lifted: boolean;
  /** Dragging the sheet puts it down from the lifted pose. */
  onLiftedChange: (lifted: boolean) => void;
  /** "gl" once the first frame is drawn; "flat" when WebGL is unavailable or the context is lost. */
  onState: (state: "gl" | "flat") => void;
  className?: string;
};

const NX = 40;
const NY = 48;
const S = 1.2; // shadow map covers the counter patch [-S, S]^2
const SM = 512;
const ZMAX = 0.6; // highest point the shadow map stores
const YAW = 0.045;
const FOV = (17 * Math.PI) / 180;
const TILT = (30 * Math.PI) / 180;
/** The carbon copy: offset down-right and turned 1.5 degrees, as the CSS chit's copy is. */
const COPY_DX = 0.032;
const COPY_DY = -0.032;
const COPY_YAW = YAW - (1.5 * Math.PI) / 180;
const FLAT = 10; // a fold line no point reaches: the copy never bends
const L = (() => {
  const l = [-0.42, 0.5, 0.76];
  const n = Math.hypot(l[0], l[1], l[2]);
  return [l[0] / n, l[1] / n, l[2] / n] as const;
})();

const HEAD = `#version 300 es
precision highp float;
#define H ${SHEET_H.toFixed(4)}
#define S ${S.toFixed(4)}
#define ZMAX ${ZMAX.toFixed(4)}
#define SMR ${SM.toFixed(1)}
#define PI 3.14159265
`;
// Same maths as bend() in curl.ts, then the sheet's placement on the counter (turn, then offset).
const BEND = `uniform vec2 uDir; uniform float uFold; uniform float uR; uniform vec4 uPlace;
vec3 bend(vec2 p, out vec3 n) {
  vec2 perp = vec2(-uDir.y, uDir.x);
  float d = dot(p, uDir) - uFold;
  vec3 q = vec3(p, 0.0); n = vec3(0.0, 0.0, 1.0);
  if (d > 0.0) {
    float a = min(d / uR, PI);
    float along = uFold + uR * sin(a) - max(d - PI * uR, 0.0);
    q = vec3(uDir * along + perp * dot(p, perp), uR * (1.0 - cos(a)));
    n = vec3(-uDir * sin(a), cos(a));
  }
  mat2 rot = mat2(uPlace.x, uPlace.y, -uPlace.y, uPlace.x);
  q.xy = rot * q.xy + uPlace.zw; n.xy = rot * n.xy;
  return q;
}
vec2 sheetUv(vec2 p) { return vec2(p.x + 0.5, 0.5 - p.y / H); }
vec2 castUv(vec3 q, vec3 l) { return (q.xy - l.xy / l.z * (q.z + 0.007)) / (2.0 * S) + 0.5; }
`;
const VS_SHEET = `${HEAD}${BEND}in vec2 aPos; uniform mat4 uVP; out vec3 vW; out vec3 vN; out vec2 vUv;
void main() { vec3 n; vec3 q = bend(aPos, n); vW = q; vN = n; vUv = sheetUv(aPos); gl_Position = uVP * vec4(q, 1.0); }
`;
// The back is plain stock with the writing faintly through it, mirrored, and a little light passing through.
const FS_SHEET = `${HEAD}${BEND}in vec3 vW; in vec3 vN; in vec2 vUv; out vec4 o;
uniform sampler2D uTex; uniform sampler2D uSM; uniform vec3 uL; uniform vec3 uEye; uniform vec3 uStock;
void main() {
  vec4 tex = texture(uTex, vUv);
  if (tex.a < 0.02) discard;
  vec3 N = normalize(vN); vec3 alb = tex.rgb / max(tex.a, 1e-3); float glow = 0.0;
  if (!gl_FrontFacing) { N = -N; alb = mix(uStock, alb, 0.13) * 0.95; glow = 0.12 * max(dot(-N, uL), 0.0); }
  vec2 px = min(vUv, 1.0 - vUv) / fwidth(vUv);
  alb *= 1.0 - 0.12 * (1.0 - smoothstep(0.0, 1.6, min(px.x, px.y)));
  float ndl = max(dot(N, uL), 0.0);
  float lit = min(0.4 + 0.6 * ndl / uL.z, 1.05) + glow;
  float occ = textureLod(uSM, castUv(vW, uL), 1.0).g * ZMAX;
  lit *= 1.0 - 0.3 * smoothstep(0.015, 0.07, occ - vW.z) * (1.0 - smoothstep(0.0, 0.03, vW.z));
  vec3 V = normalize(uEye - vW);
  float graze = pow(1.0 - max(dot(N, V), 0.0), 4.0);
  o = vec4((alb * lit + 0.07 * graze * ndl) * tex.a, tex.a);
}
`;
const VS_SHADOW = `${HEAD}${BEND}in vec2 aPos; uniform vec3 uL; out float vH; out vec2 vUv;
void main() { vec3 n; vec3 q = bend(aPos, n); vH = q.z; vUv = sheetUv(aPos); gl_Position = vec4(castUv(q, uL) * 2.0 - 1.0, 0.0, 1.0); }
`;
const FS_SHADOW = `${HEAD}in float vH; in vec2 vUv; uniform sampler2D uTex; out vec4 o;
void main() { if (texture(uTex, vUv).a < 0.5) discard; o = vec4(1.0, vH / ZMAX, 0.0, 1.0); }
`;
// The counter: a soft shadow whose blur and lightness grow with the height of whatever casts it.
const VS_TABLE = `${HEAD}in vec2 aPos; uniform mat4 uVP; out vec2 vUv;
void main() { vUv = aPos / (2.0 * S) + 0.5; gl_Position = uVP * vec4(aPos, 0.0, 1.0); }
`;
const FS_TABLE = `${HEAD}in vec2 vUv; uniform sampler2D uSM; uniform vec3 uShade; uniform float uK; out vec4 o;
void main() {
  vec4 near = textureLod(uSM, vUv, 5.0);
  float k = clamp(near.g / max(near.r, 0.2) * ZMAX / 0.3, 0.0, 1.0);
  float lod = 1.0 + 3.4 * k; float r = (0.6 + 9.0 * k) / SMR;
  float occ = 0.25 * (textureLod(uSM, vUv + vec2(r, 0.4 * r), lod).r + textureLod(uSM, vUv - vec2(r, 0.4 * r), lod).r
    + textureLod(uSM, vUv + vec2(-0.4 * r, r), lod).r + textureLod(uSM, vUv + vec2(0.4 * r, -r), lod).r);
  float a = (occ * mix(0.5, 0.2, k) + textureLod(uSM, vUv, 5.0).r * 0.025) * uK;
  o = vec4(uShade * a, a);
}
`;

/** Shadow strength on the counter. A calibration knob: --shade is opaque, so its alpha cannot set it. */
const SHADE_K = 0.9;

type Program = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };
type Engine = { setLifted(on: boolean): void; destroy(): void };
type Rgba = [number, number, number, number];

/** Any CSS colour (oklch, color-mix, var()) as 0..255 RGBA, resolved by the browser inside `host`. */
function colours(host: HTMLElement, names: readonly string[]): Record<string, Rgba> {
  const probe = document.createElement("span");
  probe.style.display = "none";
  host.appendChild(probe);
  const cv = document.createElement("canvas");
  cv.width = cv.height = 1;
  const g = cv.getContext("2d", { willReadFrequently: true });
  const out: Record<string, Rgba> = {};
  for (const name of names) {
    probe.style.color = `var(${name})`;
    let rgba: Rgba = [0, 0, 0, 255];
    if (g) {
      g.clearRect(0, 0, 1, 1);
      g.fillStyle = "#000";
      g.fillStyle = getComputedStyle(probe).color;
      g.fillRect(0, 0, 1, 1);
      const d = g.getImageData(0, 0, 1, 1).data;
      rgba = [d[0], d[1], d[2], d[3]];
    }
    out[name] = rgba;
  }
  probe.remove();
  return out;
}
const css = (c: Rgba, alpha = 1) => `rgba(${c[0]},${c[1]},${c[2]},${((c[3] / 255) * alpha).toFixed(3)})`;

/** The chit in Canvas 2D, from the same layout as the CSS fallback. `copy` is the yellow carbon copy. */
function paintChit(tw: number, th: number, family: { print: string; hand: string }, c: Record<string, Rgba>, copy: boolean) {
  const cv = document.createElement("canvas");
  cv.width = tw;
  cv.height = th;
  const g = cv.getContext("2d");
  if (!g) throw new Error("2d");
  const u = tw / CHIT_W;
  const v = th / CHIT_H;
  let seed = 41;
  const rnd = () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647);

  // silhouette, torn along the pad's perforation at the top
  g.beginPath();
  g.moveTo(0, th);
  g.lineTo(0, 15 * v);
  for (let i = 0; i <= CHIT_W; i += 6) g.lineTo(i * u, (8 + rnd() * 6 + (i % 12 ? 0 : 3)) * v);
  g.lineTo(tw, 15 * v);
  g.lineTo(tw, th);
  g.closePath();
  g.fillStyle = css(c[copy ? "--paper-yellow" : "--paper-pink"]);
  g.fill();
  g.save();
  g.clip();

  for (const r of CHIT_RULES) {
    g.fillStyle = css(r.ink === "print" ? c["--print"] : c["--print-hair"]);
    g.fillRect(r.x * u, r.y * v, r.w * u, r.h * v);
  }
  g.strokeStyle = css(c["--print"]);
  g.lineWidth = 4 * u;
  for (const b of CHIT_BOXES) g.strokeRect((b.x + 2) * u, (b.y + 2) * v, (BOX - 4) * u, (BOX - 4) * v);

  const ink = (k: "print" | "number" | "hand") =>
    k === "hand" ? css(c["--carbon"], copy ? 0.5 : 0.95) : css(k === "number" ? c["--numbering"] : c["--print"]);
  for (const t of CHIT_TEXT) {
    g.save();
    g.translate(t.x * u, t.y * v);
    g.rotate(((t.tilt ?? 0) * Math.PI) / 180);
    g.font = `${t.weight} ${t.size * u}px ${t.font === "hand" ? family.hand : family.print}`;
    if ("letterSpacing" in g) g.letterSpacing = `${(t.spacing ?? 0) * t.size * u}px`;
    g.textAlign = t.align ?? "left";
    g.fillStyle = ink(t.ink);
    g.fillText(t.text, 0, 0);
    if (t.underline) {
      const w = g.measureText(t.text).width;
      const x0 = t.align === "right" ? -w : t.align === "center" ? -w / 2 : 0;
      g.fillRect(x0, 0.14 * t.size * u, w, 3 * u);
      g.fillRect(x0, 0.24 * t.size * u, w, 3 * u);
    }
    g.restore();
  }

  g.save();
  g.translate(TICK.x * u, TICK.y * v);
  g.scale((TICK.size / 24) * u, (TICK.size / 24) * v);
  g.strokeStyle = ink("hand");
  g.lineWidth = 2.1;
  g.lineCap = g.lineJoin = "round";
  g.stroke(new Path2D(TICK_PATH));
  g.restore();
  g.restore();
  return cv;
}

function startPaper(canvas: HTMLCanvasElement, cb: { current: Omit<PaperCanvasProps, "lifted" | "className"> }): Engine {
  const host = canvas.parentElement ?? document.body;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dpr = Math.min(window.devicePixelRatio || 1, matchMedia("(pointer: coarse)").matches ? 1.5 : 2);

  const x = Float64Array.from(REST);
  const t = Float64Array.from(REST);
  const v = new Float64Array(3);
  let w = W_SETTLE;
  let lifted = false;
  let dragging = false;
  let gc = 1;
  let gs = 0;
  let dGrab = 0;
  let dEdge = 0;
  let raf = 0;
  let last = 0;
  let onScreen = true;
  let dead = false;
  let cam: Camera = makeCamera(1, fitDistance(FOV), TILT, FOV);

  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true });
  } catch {
    gl = null;
  }

  type Res = {
    sheet: Program;
    shadow: Program;
    table: Program;
    vaoSheet: WebGLVertexArrayObject;
    vaoTable: WebGLVertexArrayObject;
    nIdx: number;
    fbo: WebGLFramebuffer;
    smTex: WebGLTexture;
    texTop: WebGLTexture;
    texCopy: WebGLTexture;
  };
  let res: Res | null = null;

  const fail = () => {
    res = null;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (!dead) cb.current.onState("flat");
  };

  function program(g: WebGL2RenderingContext, vs: string, fs: string): Program {
    const p = g.createProgram();
    if (!p) throw new Error("program");
    for (const [type, src] of [
      [g.VERTEX_SHADER, vs],
      [g.FRAGMENT_SHADER, fs],
    ] as const) {
      const s = g.createShader(type);
      if (!s) throw new Error("shader");
      g.shaderSource(s, src);
      g.compileShader(s);
      g.attachShader(p, s);
    }
    g.bindAttribLocation(p, 0, "aPos");
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p) ?? "link");
    const u: Program["u"] = {};
    const n = g.getProgramParameter(p, g.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const info = g.getActiveUniform(p, i);
      if (info) u[info.name] = g.getUniformLocation(p, info.name);
    }
    return { p, u };
  }

  function texture(g: WebGL2RenderingContext, img: HTMLCanvasElement) {
    const tex = g.createTexture();
    if (!tex) throw new Error("texture");
    g.bindTexture(g.TEXTURE_2D, tex);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, img);
    g.generateMipmap(g.TEXTURE_2D);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    const aniso = g.getExtension("EXT_texture_filter_anisotropic");
    if (aniso) g.texParameterf(g.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, g.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return tex;
  }

  function init(g: WebGL2RenderingContext, top: HTMLCanvasElement, copy: HTMLCanvasElement, col: Record<string, Rgba>) {
    const sheet = program(g, VS_SHEET, FS_SHEET);
    const shadow = program(g, VS_SHADOW, FS_SHADOW);
    const table = program(g, VS_TABLE, FS_TABLE);

    const pos = new Float32Array((NX + 1) * (NY + 1) * 2);
    const idx = new Uint16Array(NX * NY * 6);
    let k = 0;
    for (let j = 0; j <= NY; j++)
      for (let i = 0; i <= NX; i++) {
        pos[k++] = i / NX - 0.5;
        pos[k++] = (j / NY - 0.5) * SHEET_H;
      }
    k = 0;
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const a = j * (NX + 1) + i;
        const b = a + NX + 1;
        idx.set([a, a + 1, b + 1, a, b + 1, b], k);
        k += 6;
      }
    const vaoSheet = g.createVertexArray();
    const vaoTable = g.createVertexArray();
    if (!vaoSheet || !vaoTable) throw new Error("vao");
    g.bindVertexArray(vaoSheet);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, pos, g.STATIC_DRAW);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ELEMENT_ARRAY_BUFFER, idx, g.STATIC_DRAW);
    g.bindVertexArray(vaoTable);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-S, -S, S, -S, -S, S, S, S]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    g.bindVertexArray(null);

    g.activeTexture(g.TEXTURE0);
    const texTop = texture(g, top);
    const texCopy = texture(g, copy);
    g.activeTexture(g.TEXTURE1);
    const smTex = g.createTexture();
    const fbo = g.createFramebuffer();
    if (!smTex || !fbo) throw new Error("shadow map");
    g.bindTexture(g.TEXTURE_2D, smTex);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, SM, SM, 0, g.RGBA, g.UNSIGNED_BYTE, null);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.generateMipmap(g.TEXTURE_2D);
    g.bindFramebuffer(g.FRAMEBUFFER, fbo);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, smTex, 0);
    if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE) throw new Error("fbo");
    g.bindFramebuffer(g.FRAMEBUFFER, null);

    const rgb = (c: Rgba) => [c[0] / 255, c[1] / 255, c[2] / 255] as const;
    g.useProgram(shadow.p);
    g.uniform1i(shadow.u.uTex, 0);
    g.uniform3f(shadow.u.uL, L[0], L[1], L[2]);
    g.useProgram(sheet.p);
    g.uniform1i(sheet.u.uTex, 0);
    g.uniform1i(sheet.u.uSM, 1);
    g.uniform3f(sheet.u.uL, L[0], L[1], L[2]);
    g.useProgram(table.p);
    g.uniform1i(table.u.uSM, 1);
    g.uniform3f(table.u.uShade, ...rgb(col["--shade"]));
    g.uniform1f(table.u.uK, SHADE_K);

    g.clearColor(0, 0, 0, 0);
    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); // premultiplied; MAX ignores it in the shadow pass
    g.depthFunc(g.LEQUAL);
    res = { sheet, shadow, table, vaoSheet, vaoTable, nIdx: idx.length, fbo, smTex, texTop, texCopy };
    stock = { top: rgb(col["--paper-pink"]), copy: rgb(col["--paper-yellow"]) };
    resize();
  }
  let stock = { top: [1, 1, 1] as readonly number[], copy: [1, 1, 1] as readonly number[] };

  function drawSheet(g: WebGL2RenderingContext, r: Res, prog: Program, copy: boolean) {
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, copy ? r.texCopy : r.texTop);
    const yaw = copy ? COPY_YAW : YAW;
    const cy = Math.cos(YAW);
    const sy = Math.sin(YAW);
    g.uniform4f(prog.u.uPlace, Math.cos(yaw), Math.sin(yaw), copy ? cy * COPY_DX - sy * COPY_DY : 0, copy ? sy * COPY_DX + cy * COPY_DY : 0);
    g.uniform2f(prog.u.uDir, Math.cos(x[2]), Math.sin(x[2]));
    g.uniform1f(prog.u.uFold, copy ? FLAT : foldLine(x as unknown as Pose));
    g.uniform1f(prog.u.uR, x[1]);
    if (prog.u.uStock) g.uniform3f(prog.u.uStock, ...((copy ? stock.copy : stock.top) as [number, number, number]));
    g.bindVertexArray(r.vaoSheet);
    g.drawElements(g.TRIANGLES, r.nIdx, g.UNSIGNED_SHORT, 0);
  }

  function draw() {
    const g = gl;
    const r = res;
    if (!g || !r) return;
    // 1. shadow map: both sheets projected along the light, keeping coverage and the highest point
    g.bindFramebuffer(g.FRAMEBUFFER, r.fbo);
    g.viewport(0, 0, SM, SM);
    g.clear(g.COLOR_BUFFER_BIT);
    g.disable(g.DEPTH_TEST);
    g.blendEquation(g.MAX);
    g.useProgram(r.shadow.p);
    drawSheet(g, r, r.shadow, true);
    drawSheet(g, r, r.shadow, false);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, r.smTex);
    g.generateMipmap(g.TEXTURE_2D);
    // 2. the counter's shadow, then the copy, then the top sheet over it
    g.viewport(0, 0, canvas.width, canvas.height);
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    g.blendEquation(g.FUNC_ADD);
    g.useProgram(r.table.p);
    g.bindVertexArray(r.vaoTable);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    g.enable(g.DEPTH_TEST);
    g.useProgram(r.sheet.p);
    // the copy lies flat under everything: it writes no depth, so the top sheet always covers it
    g.depthMask(false);
    drawSheet(g, r, r.sheet, true);
    g.depthMask(true);
    drawSheet(g, r, r.sheet, false);
  }

  function resize() {
    const g = gl;
    if (!g || g.isContextLost()) return;
    const rc = canvas.getBoundingClientRect();
    if (!rc.width || !rc.height) return;
    canvas.width = Math.round(rc.width * dpr);
    canvas.height = Math.round(rc.height * dpr);
    // keep the sheet at SHEET_FRACTION of the stage width, the size the CSS chit is drawn at
    const aspect = rc.width / rc.height;
    cam = makeCamera(aspect, fitDistance(FOV) / aspect, TILT, FOV);
    const r = res;
    if (!r) return;
    g.useProgram(r.sheet.p);
    g.uniformMatrix4fv(r.sheet.u.uVP, false, cam.vp);
    g.uniform3f(r.sheet.u.uEye, cam.eye[0], cam.eye[1], cam.eye[2]);
    g.useProgram(r.table.p);
    g.uniformMatrix4fv(r.table.u.uVP, false, cam.vp);
    draw();
  }

  function frame(now: number) {
    raf = 0;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
    last = now;
    // turn back to the resting corner once nearly flat
    if (!dragging && !lifted && x[0] < REST[0] + 0.08) t[2] = unwrap(REST[2], x[2]);
    const moving = springStep(x, v, t, w, dt);
    draw();
    if (moving && onScreen && !document.hidden) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  const kick = () => {
    if (res && !raf && onScreen && !document.hidden) raf = requestAnimationFrame(frame);
  };

  function pick(e: PointerEvent) {
    const rc = canvas.getBoundingClientRect();
    return pickCounter(cam, ((e.clientX - rc.left) / rc.width) * 2 - 1, 1 - ((e.clientY - rc.top) / rc.height) * 2, YAW);
  }
  function follow(hit: readonly [number, number]) {
    t[0] = followArc(dGrab - (hit[0] * gc + hit[1] * gs), dGrab, dEdge);
  }
  const onDown = (e: PointerEvent) => {
    if (reduce || !res || e.button > 0) return;
    const hit = pick(e);
    if (!hit) return;
    const a = grabAngle(hit[0], hit[1]);
    if (a === null) return;
    gc = Math.cos(a);
    gs = Math.sin(a);
    dGrab = hit[0] * gc + hit[1] * gs;
    dEdge = Math.abs(gc) * 0.5 + Math.abs(gs) * SHEET_H * 0.5;
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
    canvas.dataset.dragging = "";
    if (lifted) {
      lifted = false;
      cb.current.onLiftedChange(false);
    }
    t[1] = R_DRAG;
    t[2] = unwrap(a, x[2]);
    w = W_FOLLOW;
    follow(hit);
    kick();
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging) return;
    const hit = pick(e);
    if (!hit) return;
    follow(hit);
    kick();
  };
  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    delete canvas.dataset.dragging;
    t[0] = REST[0];
    t[1] = REST[1];
    w = W_SETTLE;
    kick();
  };
  const onLost = (e: Event) => {
    e.preventDefault(); // allows webglcontextrestored
    fail();
  };
  const onRestored = () => start();
  const onVisible = () => kick();

  const ro = new ResizeObserver(() => resize());
  const io = new IntersectionObserver((es) => {
    onScreen = es[es.length - 1].isIntersecting;
    kick();
  });

  function start() {
    const g = gl;
    if (!g || dead) return;
    const col = colours(host, ["--paper-pink", "--paper-yellow", "--print", "--print-hair", "--carbon", "--numbering", "--shade"]);
    const cs = getComputedStyle(host);
    const family = { print: cs.getPropertyValue("--f-print").trim() || "sans-serif", hand: cs.getPropertyValue("--f-hand").trim() || "cursive" };
    const tw = Math.min(2048, Math.ceil((SHEET_FRACTION * Math.max(host.clientWidth, 640) * dpr * 2) / 128) * 128);
    const th = Math.round(tw * SHEET_H);
    Promise.all([`700 64px ${family.print}`, `600 64px ${family.print}`, `400 64px ${family.hand}`, `700 64px ${family.hand}`].map((f) => document.fonts.load(f)))
      .catch(() => undefined)
      .then(() => document.fonts.ready)
      .then(() => {
        if (dead || g.isContextLost()) return;
        try {
          init(g, paintChit(tw, th, family, col, false), paintChit(tw, th, family, col, true), col);
          cb.current.onState("gl");
        } catch {
          fail();
        }
      });
  }

  if (!gl) {
    fail();
  } else {
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("lostpointercapture", onUp);
    document.addEventListener("visibilitychange", onVisible);
    ro.observe(canvas);
    io.observe(canvas);
    start();
  }

  return {
    setLifted(on) {
      if (on === lifted) return;
      lifted = on;
      const p = on ? CURL : REST;
      if (reduce) {
        x.set(p);
        t.set(p);
        v.fill(0);
        draw();
        return;
      }
      t[0] = p[0];
      t[1] = p[1];
      if (on) t[2] = unwrap(p[2], x[2]);
      w = on ? W_LIFT : W_SETTLE;
      kick();
    },
    destroy() {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisible);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("lostpointercapture", onUp);
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

export default function PaperCanvas({ lifted, onLiftedChange, onState, className }: PaperCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const cb = useRef({ onLiftedChange, onState });
  useEffect(() => {
    cb.current = { onLiftedChange, onState };
  });
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const e = startPaper(canvas, cb);
    engine.current = e;
    return () => {
      engine.current = null;
      e.destroy();
    };
  }, []);
  useEffect(() => {
    engine.current?.setLifted(lifted);
  }, [lifted]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
