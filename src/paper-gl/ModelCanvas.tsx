"use client";

import { useEffect, useRef } from "react";
import { SHEET_FRACTION, fitDistance, makeCamera } from "./curl";
import { bounds, jointMatrices, multiply, parseGlb, poseAt, type Model } from "./glb";

/**
 * The glTF half of PaperGL: draws a model exported from design/blender/counter.blend and scrubs its
 * fold with one progress value. Same camera and light as the curling chit in PaperCanvas, so the two
 * sit on the same counter. It only draws when progress or size changes; there is no frame loop.
 * ponytail: no shadow on the counter yet. PaperCanvas has the shadow-map pass to port when it is wanted.
 */
export type ModelCanvasProps = {
  /** URL of a .glb under /public. */
  src: string;
  /** 0 = flat as modelled, 1 = the end of its animation. */
  progress: number;
  /** "gl" once the first frame is drawn; "flat" when the model or WebGL is unavailable. */
  onState: (state: "gl" | "flat") => void;
  /**
   * Look straight down, so a flat sheet lands exactly on a DOM drawing of it underneath. The model is
   * then sized by its width alone. Default: the Lab's view, tilted 30 degrees like the curling chit.
   */
  top?: boolean;
  /** The resting model's width as a fraction of the canvas width. Default: the chit's, 0.6. */
  fraction?: number;
  /** Degrees to turn the model on the counter. Undoes the turn it was given in counter.blend. */
  yaw?: number;
  className?: string;
};
type View = { top: boolean; fraction: number; yaw: number };

const FOV = (17 * Math.PI) / 180;
const TILT = (30 * Math.PI) / 180;
const MAX_JOINTS = 8;
const L = (() => {
  const l = [-0.42, 0.5, 0.76];
  const n = Math.hypot(l[0], l[1], l[2]);
  return [l[0] / n, l[1] / n, l[2] / n] as const;
})();

const VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos; layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aJoint; layout(location = 4) in vec4 aWeight;
uniform mat4 uVP; uniform mat4 uFit; uniform mat4 uJoint[${MAX_JOINTS}];
out vec3 vW; out vec2 vUv;
void main() {
  mat4 m = aWeight.x * uJoint[int(aJoint.x)] + aWeight.y * uJoint[int(aJoint.y)] + aWeight.z * uJoint[int(aJoint.z)] + aWeight.w * uJoint[int(aJoint.w)];
  vec4 q = uFit * m * vec4(aPos, 1.0);
  vW = q.xyz; vUv = aUv;
  gl_Position = uVP * q;
}
`;
// Lit like the chit, with one light. The normal is the face's own, from screen-space derivatives and
// turned toward the eye: the exported sheets share vertices across a fold, so vertex normals would
// smear the crease into a gradient. A sheet's back is plain stock with the print faintly through it,
// as the chit's is; the stock colour is the texture's own average, read from its smallest mip.
const FS = `#version 300 es
precision highp float;
in vec3 vW; in vec2 vUv; out vec4 o;
uniform sampler2D uTex; uniform vec4 uColor; uniform vec3 uL; uniform vec3 uEye;
void main() {
  vec3 N = normalize(cross(dFdx(vW), dFdy(vW))); if (dot(N, uEye - vW) < 0.0) N = -N;
  float lit = min(0.4 + 0.6 * max(dot(N, uL), 0.0) / uL.z, 1.05);
  vec3 alb = texture(uTex, vUv).rgb;
  if (!gl_FrontFacing) alb = mix(textureLod(uTex, vec2(0.5), 16.0).rgb, alb, 0.13) * 0.95;
  o = vec4(alb * uColor.rgb * lit, 1.0);
}
`;

type Engine = { setProgress(p: number): void; destroy(): void };

function startModel(canvas: HTMLCanvasElement, src: string, view: View, cb: { current: (state: "gl" | "flat") => void }): Engine {
  const dpr = Math.min(window.devicePixelRatio || 1, matchMedia("(pointer: coarse)").matches ? 1.5 : 2);
  let dead = false;
  let progress = 0;
  let draw: (() => void) | null = null;

  const fail = () => {
    draw = null;
    if (!dead) cb.current("flat");
  };

  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
  } catch {
    gl = null;
  }

  function init(g: WebGL2RenderingContext, model: Model, bitmaps: ImageBitmap[]) {
    const prog = g.createProgram();
    if (!prog) throw new Error("program");
    for (const [type, source] of [
      [g.VERTEX_SHADER, VS],
      [g.FRAGMENT_SHADER, FS],
    ] as const) {
      const sh = g.createShader(type);
      if (!sh) throw new Error("shader");
      g.shaderSource(sh, source);
      g.compileShader(sh);
      g.attachShader(prog, sh);
    }
    g.linkProgram(prog);
    if (!g.getProgramParameter(prog, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(prog) ?? "link");
    g.useProgram(prog);
    const u = (name: string) => g.getUniformLocation(prog, name);
    const uVP = u("uVP");
    const uJoint = u("uJoint[0]");
    const uColor = u("uColor");
    const uEye = u("uEye");
    g.uniform1i(u("uTex"), 0);
    g.uniform3f(u("uL"), L[0], L[1], L[2]);

    // Fit: glTF is y-up, the counter is z-up. Centre the resting model, stand it on z = 0, 1 unit across.
    const yc = Math.cos((view.yaw * Math.PI) / 180);
    const ys = Math.sin((view.yaw * Math.PI) / 180);
    const turn = [yc, 0, -ys, 0, 0, 1, 0, 0, ys, 0, yc, 0, 0, 0, 0, 1];
    const rest = bounds(model, poseAt(model, 0).map((m) => multiply(turn, m, new Float32Array(16))));
    const wide = rest.max[0] - rest.min[0];
    const k = 1 / Math.max(wide, view.top ? 0 : rest.max[2] - rest.min[2], 1e-6);
    const cx = (rest.min[0] + rest.max[0]) / 2;
    const cz = (rest.min[2] + rest.max[2]) / 2;
    const fit = [k, 0, 0, 0, 0, 0, k, 0, 0, -k, 0, 0, -k * cx, k * cz, -k * rest.min[1], 1];
    g.uniformMatrix4fv(u("uFit"), false, multiply(fit, turn, new Float32Array(16)));

    const attrib = (loc: number, data: Float32Array | Uint16Array | null, width: number) => {
      if (!data) return;
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
      g.bufferData(g.ARRAY_BUFFER, data, g.STATIC_DRAW);
      g.enableVertexAttribArray(loc);
      g.vertexAttribPointer(loc, width, data instanceof Uint16Array ? g.UNSIGNED_SHORT : g.FLOAT, false, 0, 0);
    };
    const vaos = model.prims.map((p) => {
      if (p.skin !== null && model.skins[p.skin].joints.length > MAX_JOINTS) throw new Error("too many joints");
      const vao = g.createVertexArray();
      g.bindVertexArray(vao);
      attrib(0, p.position, 3);
      attrib(2, p.uv, 2);
      attrib(3, p.joints, 4);
      attrib(4, p.weights, 4);
      g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer());
      g.bufferData(g.ELEMENT_ARRAY_BUFFER, p.index, g.STATIC_DRAW);
      return vao;
    });
    g.bindVertexArray(null);

    const texture = (source: ImageBitmap | null) => {
      const tex = g.createTexture();
      g.bindTexture(g.TEXTURE_2D, tex);
      if (source) {
        g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, source);
        g.generateMipmap(g.TEXTURE_2D);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
        const aniso = g.getExtension("EXT_texture_filter_anisotropic");
        if (aniso) g.texParameterf(g.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, g.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      } else {
        g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
      }
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      return tex;
    };
    g.activeTexture(g.TEXTURE0);
    const white = texture(null);
    const textures = bitmaps.map((b) => texture(b));

    g.clearColor(0, 0, 0, 0);
    g.enable(g.DEPTH_TEST);
    g.depthFunc(g.LEQUAL);
    const srgb = (c: number) => Math.pow(Math.min(Math.max(c, 0), 1), 1 / 2.2); // glTF colour factors are linear

    draw = () => {
      if (g.isContextLost()) return;
      const rc = canvas.getBoundingClientRect();
      if (!rc.width || !rc.height) return;
      const w = Math.round(rc.width * dpr);
      const h = Math.round(rc.height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const aspect = rc.width / rc.height;
      g.viewport(0, 0, w, h);
      const cam = makeCamera(aspect, fitDistance(FOV, view.fraction) / aspect, view.top ? 0 : TILT, FOV);
      g.uniformMatrix4fv(uVP, false, cam.vp);
      g.uniform3f(uEye, cam.eye[0], cam.eye[1], cam.eye[2]);
      g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
      const world = poseAt(model, progress * model.duration);
      model.prims.forEach((p, i) => {
        g.bindVertexArray(vaos[i]);
        // constant attributes for what a primitive lacks: a rigid mesh is "all of joint 0"
        if (!p.uv) g.vertexAttrib2f(2, 0, 0);
        if (p.skin === null) {
          g.vertexAttrib4f(3, 0, 0, 0, 0);
          g.vertexAttrib4f(4, 1, 0, 0, 0);
        }
        g.uniformMatrix4fv(uJoint, false, p.skin === null ? world[p.node] : jointMatrices(model, p.skin, world));
        g.uniform4f(uColor, srgb(p.color[0]), srgb(p.color[1]), srgb(p.color[2]), 1);
        g.bindTexture(g.TEXTURE_2D, p.image === null ? white : (textures[p.image] ?? white));
        g.drawElements(g.TRIANGLES, p.index.length, p.index instanceof Uint32Array ? g.UNSIGNED_INT : g.UNSIGNED_SHORT, 0);
      });
    };
    draw();
  }

  const onLost = (e: Event) => {
    e.preventDefault();
    fail();
  };
  const ro = new ResizeObserver(() => draw?.());

  if (!gl) {
    fail();
  } else {
    const g = gl;
    canvas.addEventListener("webglcontextlost", onLost);
    ro.observe(canvas);
    fetch(src)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then(async (buf) => {
        const model = parseGlb(buf);
        const bitmaps = await Promise.all(model.images.map((im) => createImageBitmap(new Blob([im.bytes], { type: im.mime }))));
        if (dead || g.isContextLost()) return;
        init(g, model, bitmaps);
        cb.current("gl");
      })
      .catch(fail);
  }

  return {
    setProgress(p) {
      progress = Number.isFinite(p) ? Math.min(Math.max(p, 0), 1) : 0;
      draw?.();
    },
    destroy() {
      dead = true;
      draw = null;
      ro.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      // the context is left alive: React's strict mode restarts the effect on this same canvas
    },
  };
}

export default function ModelCanvas({ src, progress, onState, top = false, fraction = SHEET_FRACTION, yaw = 0, className }: ModelCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const cb = useRef(onState);
  const latest = useRef(progress);
  useEffect(() => {
    cb.current = onState;
  });
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const e = startModel(canvas, src, { top, fraction, yaw }, cb);
    e.setProgress(latest.current);
    engine.current = e;
    return () => {
      engine.current = null;
      e.destroy();
    };
  }, [src, top, fraction, yaw]);
  useEffect(() => {
    latest.current = progress;
    engine.current?.setProgress(progress);
  }, [progress]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
