"use client";

import { useEffect, useRef } from "react";
import styles from "./HeroLiquid.module.css";

const FILTER = "hero-smoke-warp";
const SIM = 128; // velocity grid (short side)
const DYE = 512; // colour grid (short side)
const PRESSURE_STEPS = 10;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv; in vec2 vL; in vec2 vR; in vec2 vT; in vec2 vB;
out vec4 o;
`;
const VERT = `#version 300 es
precision highp float;
in vec2 aPos;
uniform vec2 texel;
out vec2 vUv; out vec2 vL; out vec2 vR; out vec2 vT; out vec2 vB;
void main() {
  vUv = aPos * 0.5 + 0.5;
  vL = vUv - vec2(texel.x, 0.0); vR = vUv + vec2(texel.x, 0.0);
  vT = vUv + vec2(0.0, texel.y); vB = vUv - vec2(0.0, texel.y);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;
const FRAG = {
  splat: `uniform sampler2D uTarget; uniform float aspect; uniform vec3 color; uniform vec2 point; uniform float radius;
void main() { vec2 p = vUv - point; p.x *= aspect; o = vec4(texture(uTarget, vUv).xyz + exp(-dot(p, p) / radius) * color, 1.0); }`,
  advect: `uniform sampler2D uVelocity; uniform sampler2D uSource; uniform vec2 simTexel; uniform float dt; uniform float fade;
void main() { vec2 c = vUv - dt * texture(uVelocity, vUv).xy * simTexel; o = vec4(fade * texture(uSource, c).xyz, 1.0); }`,
  divergence: `uniform sampler2D uVelocity;
void main() {
  float L = texture(uVelocity, vL).x, R = texture(uVelocity, vR).x, T = texture(uVelocity, vT).y, B = texture(uVelocity, vB).y;
  vec2 C = texture(uVelocity, vUv).xy;
  if (vL.x < 0.0) L = -C.x; if (vR.x > 1.0) R = -C.x; if (vT.y > 1.0) T = -C.y; if (vB.y < 0.0) B = -C.y;
  o = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}`,
  curl: `uniform sampler2D uVelocity;
void main() {
  float L = texture(uVelocity, vL).y, R = texture(uVelocity, vR).y, T = texture(uVelocity, vT).x, B = texture(uVelocity, vB).x;
  o = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
}`,
  vorticity: `uniform sampler2D uVelocity; uniform sampler2D uCurl; uniform float curl; uniform float dt;
void main() {
  float L = texture(uCurl, vL).x, R = texture(uCurl, vR).x, T = texture(uCurl, vT).x, B = texture(uCurl, vB).x, C = texture(uCurl, vUv).x;
  vec2 f = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  f = f / (length(f) + 0.0001) * curl * C; f.y *= -1.0;
  o = vec4(clamp(texture(uVelocity, vUv).xy + f * dt, -1000.0, 1000.0), 0.0, 1.0);
}`,
  pressure: `uniform sampler2D uPressure; uniform sampler2D uDivergence;
void main() {
  float L = texture(uPressure, vL).x, R = texture(uPressure, vR).x, T = texture(uPressure, vT).x, B = texture(uPressure, vB).x;
  o = vec4((L + R + B + T - texture(uDivergence, vUv).x) * 0.25, 0.0, 0.0, 1.0);
}`,
  gradient: `uniform sampler2D uPressure; uniform sampler2D uVelocity;
void main() {
  float L = texture(uPressure, vL).x, R = texture(uPressure, vR).x, T = texture(uPressure, vT).x, B = texture(uPressure, vB).x;
  o = vec4(texture(uVelocity, vUv).xy - vec2(R - L, T - B), 0.0, 1.0);
}`,
  scale: `uniform sampler2D uTexture; uniform float value;
void main() { o = value * texture(uTexture, vUv); }`,
  // soft relief from the dye's own slope, then premultiplied so it lies over the cream page
  display: `uniform sampler2D uTexture; uniform vec2 dyeTexel;
void main() {
  vec3 c = texture(uTexture, vUv).rgb;
  float dx = length(texture(uTexture, vUv + vec2(dyeTexel.x, 0.0)).rgb) - length(texture(uTexture, vUv - vec2(dyeTexel.x, 0.0)).rgb);
  float dy = length(texture(uTexture, vUv + vec2(0.0, dyeTexel.y)).rgb) - length(texture(uTexture, vUv - vec2(0.0, dyeTexel.y)).rgb);
  vec3 n = normalize(vec3(dx, dy, length(dyeTexel)));
  c *= clamp(n.z + 0.7, 0.7, 1.0);
  float a = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);
  o = vec4(min(c, vec3(a)), a);
}`,
};

type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };
type Target = { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number };
type Pair = { read: Target; write: Target; swap: () => void };

/**
 * Coloured ink that the cursor stirs behind the laptop: a small GPU fluid (advection, curl, pressure solve) after the
 * well-known stable-fluids approach. Where the cursor sweeps the hero statement, an SVG displacement filter bends the
 * letters. It runs only on a fine pointer with motion allowed, in the pinned layouts, with WebGL2 float targets, and
 * stops drawing a few seconds after the cursor rests. Strength, curl, fade and colours come from tokens (--fluid-*).
 */
export function HeroLiquid() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const map = useRef<SVGFEDisplacementMapElement>(null);
  const noise = useRef<SVGFETurbulenceElement>(null);

  useEffect(() => {
    const c = canvas.current;
    const pin = c?.closest<HTMLElement>("[data-laptop-pin]");
    const warp = map.current;
    const turb = noise.current;
    if (!c || !pin || !warp || !turb || typeof matchMedia !== "function") return;
    const gl = c.getContext("webgl2", { alpha: true, premultipliedAlpha: true, depth: false, stencil: false, antialias: false });
    if (!gl || !gl.getExtension("EXT_color_buffer_float")) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const fine = matchMedia("(pointer: fine)");
    const title = document.getElementById("statement");

    // ---- GL plumbing -------------------------------------------------------------------------------------------
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const vert = shader(gl.VERTEX_SHADER, VERT);
    const prog = (frag: string): Prog => {
      const p = gl.createProgram()!;
      gl.attachShader(p, vert);
      gl.attachShader(p, shader(gl.FRAGMENT_SHADER, HEAD + frag));
      gl.bindAttribLocation(p, 0, "aPos");
      gl.linkProgram(p);
      const u: Prog["u"] = {};
      for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
        const name = gl.getActiveUniform(p, i)!.name;
        u[name] = gl.getUniformLocation(p, name);
      }
      return { p, u };
    };
    const P = Object.fromEntries(Object.entries(FRAG).map(([k, v]) => [k, prog(v)])) as Record<keyof typeof FRAG, Prog>;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(0);

    const target = (w: number, h: number): Target => {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return { tex, fbo, w, h };
    };
    const pair = (w: number, h: number): Pair => {
      const t = { read: target(w, h), write: target(w, h), swap() { [t.read, t.write] = [t.write, t.read]; } };
      return t;
    };
    const drop = (t: Target) => {
      gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(t.fbo);
    };
    const size = (r: number) => {
      const a = c.width / c.height;
      return a >= 1 ? [Math.round(r * a), r] : [r, Math.round(r / a)];
    };

    let vel: Pair, dye: Pair, prs: Pair, div: Target, crl: Target;
    let made = false;
    const build = () => {
      if (made) [vel.read, vel.write, dye.read, dye.write, prs.read, prs.write, div, crl].forEach(drop);
      const [sw, sh] = size(SIM);
      const [dw, dh] = size(DYE);
      vel = pair(sw, sh);
      prs = pair(sw, sh);
      div = target(sw, sh);
      crl = target(sw, sh);
      dye = pair(dw, dh);
      made = true;
    };

    let unit = 0;
    const use = (pr: Prog, texel: [number, number]) => {
      gl.useProgram(pr.p);
      gl.uniform2f(pr.u.texel, texel[0], texel[1]);
      unit = 0;
      return pr;
    };
    const tex = (pr: Prog, name: string, t: Target) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.uniform1i(pr.u[name], unit++);
    };
    const blit = (to: Target | null) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fbo : null);
      gl.viewport(0, 0, to ? to.w : c.width, to ? to.h : c.height);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    // ---- settings from tokens -----------------------------------------------------------------------------------
    let curl = 5;
    let splatR = 0.6;
    let fade = 0.97;
    let drag = 0.98;
    let strength = 0.15;
    let maxWarp = 24;
    let colors: number[][] = [[1, 0.4, 0.3]];
    const read = () => {
      const cs = getComputedStyle(c);
      const num = (name: string, d: number) => parseFloat(cs.getPropertyValue(name)) || d;
      curl = num("--fluid-curl", curl);
      splatR = num("--fluid-splat", splatR);
      fade = num("--fluid-fade", fade);
      drag = num("--fluid-drag", drag);
      strength = num("--fluid-strength", strength);
      maxWarp = num("--fluid-warp", maxWarp);
      // paint each token colour into a pixel and read it back: works for oklch too
      const g = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const list = ["--fluid-ink-1", "--fluid-ink-2", "--fluid-ink-3", "--fluid-ink-4"].map((n) => cs.getPropertyValue(n).trim()).filter(Boolean);
      if (g && list.length) {
        colors = list.map((css) => {
          g.clearRect(0, 0, 1, 1);
          g.fillStyle = css;
          g.fillRect(0, 0, 1, 1);
          const d = g.getImageData(0, 0, 1, 1).data;
          return [d[0] / 255, d[1] / 255, d[2] / 255];
        });
      }
      const box = c.getBoundingClientRect();
      // the ink is soft, so the canvas runs at half size and the browser stretches it
      c.width = Math.max(2, Math.round(box.width / 2));
      c.height = Math.max(2, Math.round(box.height / 2));
      build();
    };

    // ---- simulation -----------------------------------------------------------------------------------------------
    const splat = (x: number, y: number, dx: number, dy: number, col: number[]) => {
      const sim: [number, number] = [1 / vel.read.w, 1 / vel.read.h];
      let pr = use(P.splat, sim);
      tex(pr, "uTarget", vel.read);
      gl.uniform1f(pr.u.aspect, c.width / c.height);
      gl.uniform2f(pr.u.point, x, y);
      gl.uniform3f(pr.u.color, dx, dy, 0);
      gl.uniform1f(pr.u.radius, splatR / 100);
      blit(vel.write);
      vel.swap();
      pr = use(P.splat, [1 / dye.read.w, 1 / dye.read.h]);
      tex(pr, "uTarget", dye.read);
      gl.uniform1f(pr.u.aspect, c.width / c.height);
      gl.uniform2f(pr.u.point, x, y);
      gl.uniform3f(pr.u.color, col[0] * strength, col[1] * strength, col[2] * strength);
      gl.uniform1f(pr.u.radius, splatR / 100);
      blit(dye.write);
      dye.swap();
    };

    const step = (dt: number) => {
      const sim: [number, number] = [1 / vel.read.w, 1 / vel.read.h];
      gl.disable(gl.BLEND);
      let pr = use(P.curl, sim);
      tex(pr, "uVelocity", vel.read);
      blit(crl);
      pr = use(P.vorticity, sim);
      tex(pr, "uVelocity", vel.read);
      tex(pr, "uCurl", crl);
      gl.uniform1f(pr.u.curl, curl);
      gl.uniform1f(pr.u.dt, dt);
      blit(vel.write);
      vel.swap();
      pr = use(P.divergence, sim);
      tex(pr, "uVelocity", vel.read);
      blit(div);
      pr = use(P.scale, sim);
      tex(pr, "uTexture", prs.read);
      gl.uniform1f(pr.u.value, 0.8);
      blit(prs.write);
      prs.swap();
      for (let i = 0; i < PRESSURE_STEPS; i++) {
        pr = use(P.pressure, sim);
        tex(pr, "uPressure", prs.read);
        tex(pr, "uDivergence", div);
        blit(prs.write);
        prs.swap();
      }
      pr = use(P.gradient, sim);
      tex(pr, "uPressure", prs.read);
      tex(pr, "uVelocity", vel.read);
      blit(vel.write);
      vel.swap();
      pr = use(P.advect, sim);
      tex(pr, "uVelocity", vel.read);
      tex(pr, "uSource", vel.read);
      gl.uniform2f(pr.u.simTexel, sim[0], sim[1]);
      gl.uniform1f(pr.u.dt, dt);
      gl.uniform1f(pr.u.fade, drag);
      blit(vel.write);
      vel.swap();
      pr = use(P.advect, [1 / dye.read.w, 1 / dye.read.h]);
      tex(pr, "uVelocity", vel.read);
      tex(pr, "uSource", dye.read);
      gl.uniform2f(pr.u.simTexel, sim[0], sim[1]);
      gl.uniform1f(pr.u.dt, dt);
      gl.uniform1f(pr.u.fade, fade);
      blit(dye.write);
      dye.swap();
    };

    const show = () => {
      const pr = use(P.display, [1 / dye.read.w, 1 / dye.read.h]);
      tex(pr, "uTexture", dye.read);
      gl.uniform2f(pr.u.dyeTexel, 1 / dye.read.w, 1 / dye.read.h);
      gl.clearColor(0, 0, 0, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clear(gl.COLOR_BUFFER_BIT);
      blit(null);
    };

    // ---- headline warp: follows how hard the cursor stirs over the statement ----------------------------------------
    let filtered = false;
    let stir = 0;
    const filter = (on: boolean) => {
      if (!title || on === filtered) return;
      filtered = on;
      title.style.filter = on ? `url(#${FILTER})` : "";
    };

    // ---- loop and input ----------------------------------------------------------------------------------------------
    const IDLE = 4000; // the ink has faded to nothing by then (0.97 per frame)
    let live = false;
    let onScreen = true;
    let raf = 0;
    let last = 0;
    let lastInput = 0;
    let px = 0;
    let py = 0;
    let have = false;
    let hue = 0;
    let hueAt = 0;

    const frame = (now: number) => {
      raf = 0;
      if (!live || !onScreen) return;
      const dt = Math.min(0.033, (now - (last || now)) / 1000) || 0.016;
      last = now;
      step(dt);
      show();
      stir *= 0.92;
      warp.setAttribute("scale", (maxWarp * Math.min(1, stir)).toFixed(1));
      const f = now * 0.00012;
      turb.setAttribute("baseFrequency", `${(0.008 + Math.sin(f) * 0.002).toFixed(4)} ${(0.02 + Math.cos(f * 1.3) * 0.004).toFixed(4)}`);
      filter(stir > 0.03);
      if (now - lastInput < IDLE) raf = requestAnimationFrame(frame);
      else {
        gl.clear(gl.COLOR_BUFFER_BIT);
        filter(false);
        last = 0;
      }
    };
    const kick = () => {
      if (!raf && live && onScreen) raf = requestAnimationFrame(frame);
    };

    const move = (e: PointerEvent) => {
      if (!live) return;
      const r = c.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      const inside = x > 0 && x < r.width && y > 0 && y < r.height;
      if (have && inside) {
        const dx = x - px;
        const dy = y - py;
        if (dx || dy) {
          const now = performance.now();
          if (now - hueAt > 180) {
            hue = (hue + 1) % colors.length;
            hueAt = now;
          }
          splat(x / r.width, 1 - y / r.height, dx * 5, -dy * 5, colors[hue]);
          lastInput = now;
          const b = title?.getBoundingClientRect();
          if (b && e.clientX > b.left - 40 && e.clientX < b.right + 40 && e.clientY > b.top - 40 && e.clientY < b.bottom + 40) {
            stir = Math.min(1.5, stir + Math.hypot(dx, dy) / 120);
          }
          kick();
        }
      }
      px = x;
      py = y;
      have = inside;
    };
    const leave = () => {
      have = false;
    };

    const sync = () => {
      const layout = getComputedStyle(pin).getPropertyValue("--laptop-layout").trim();
      const was = live;
      live = !calm.matches && fine.matches && layout !== "" && layout !== "flow";
      c.hidden = !live;
      if (live && !was) read();
      if (!live) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        filter(false);
      }
    };
    const resize = () => {
      sync();
      if (live) read();
    };
    sync();

    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", leave);
    window.addEventListener("resize", resize);
    calm.addEventListener?.("change", sync);
    fine.addEventListener?.("change", sync);
    const io = typeof IntersectionObserver === "function" ? new IntersectionObserver((es) => (onScreen = es[es.length - 1].isIntersecting), { threshold: 0 }) : null;
    io?.observe(pin);

    return () => {
      live = false;
      if (raf) cancelAnimationFrame(raf);
      filter(false);
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", leave);
      window.removeEventListener("resize", resize);
      calm.removeEventListener?.("change", sync);
      fine.removeEventListener?.("change", sync);
      io?.disconnect();
    };
  }, []);

  return (
    <div className={styles.field} aria-hidden="true">
      <canvas ref={canvas} className={styles.smoke} hidden />
      <svg className={styles.defs} width="0" height="0" focusable="false">
        <filter id={FILTER} x="-4%" y="-12%" width="108%" height="124%" colorInterpolationFilters="sRGB">
          <feTurbulence ref={noise} type="fractalNoise" baseFrequency="0.008 0.02" numOctaves="2" seed="4" result="n" />
          <feDisplacementMap ref={map} in="SourceGraphic" in2="n" scale="0" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
    </div>
  );
}
