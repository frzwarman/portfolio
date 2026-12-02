import { EASE, applyEase, sampleClip, sampleTrack, type Clip, type Track } from "@/motion/keyframes";
import { clamp01, scrollForProgress, sectionProgress, window01 } from "@/motion/progress";

/**
 * The turn engine: one progress value p (0..1) drives an authored clip over server-rendered markup.
 *
 * Markup contract inside `root`:
 * - `[data-turn-section]` the tall section, `[data-turn-stage]` its sticky stage (all geometry is stage-relative)
 * - `[data-turn-sheet]` (optional `data-tilt` in deg, its resting rotation) with `[data-fold="top"|"bottom"]`
 *   flaps (each may hold `[data-shade]`), optional `[data-crease="top"|"bottom"]`, and `[data-turn-shadow]`
 *   (soft, lifted) or `[data-turn-shadow="contact"]`
 * - `[data-turn-panel]` with `[data-step="<track name after 'panel.'>"]`; `data-reveal="down"|"right"` steps by
 *   clip-path, otherwise by opacity. Never put a traveller inside a step element: its clip would cut the traveller.
 * - per traveller id: `[data-traveller]` (in-flow in its panel slot, `position: relative`, `transform-origin: 0 0`)
 *   holding `[data-hand]` (absolute at 0 0, aria-hidden) and `[data-type]` (the text); `[data-from]` its place on
 *   the sheet (optional `data-tilt`, `transform-origin: 0 0`), `[data-slot]` its place in the panel (markup only:
 *   the traveller lands on its own in-flow rest box, so padding or alignment in the slot cannot displace it), and
 *   any `[data-ghost]` pen impressions left behind as it leaves.
 * - controls: `[data-turn-range]` (range 0..1000), `[data-turn-to="paper"|"software"]`, `[data-turn-readout]`.
 *
 * CSS must zero every transform under `.is-measuring` (`transform: none !important` on the sheet, its flaps, the
 * panel, travellers and `[data-from]`), and should stack sheet and panel centred in one cell under `.is-live`: the
 * engine spreads them apart while the order is read and brings them back so the end state is centred.
 *
 * The engine clones each `[data-type]` into an aria-hidden `[data-mid]` layer: on wide stages the words cross bare
 * counter between paper and panel, where neither pen ink nor product ink reads, so that layer should be styled in
 * the page's ink. Hand shows over the paper, mid over the counter, type over the panel.
 */

export type Rect = { x: number; y: number; w: number; h: number };
export type Pose = { x: number; y: number; scale: number };
export type TurnConfig = {
  clip: Clip;
  travellers: readonly { id: string; start: number; end: number; arc: number }[];
  /** Narrow stages play the panel's own timeline (`panel.*` tracks) while p runs through panelSpan. */
  narrow?: { panelSpan: readonly [number, number] };
  /** Called after every rendered frame with p, for chrome outside the clip (a handle, a live flag). */
  onFrame?: (p: number) => void;
};
export type TurnHandle = {
  /**
   * Show progress p at once and scroll the page to match (that scroll is the engine's own, so it keeps p). p is held
   * through a relayout until the visitor scrolls or uses a control. Callers need no scroll of their own.
   */
  setProgress(p: number): void;
  getProgress(): number;
  /** Scroll the page to p with an eased tween; any user scroll cancels it. */
  goTo(p: number): void;
  remeasure(): void;
  destroy(): void;
};

const FOLLOW_MS = 70;
const TWEEN_MS = 1400;
const NARROW_BELOW = 760;
const FOLD_TOP_DEG = 178;
const FOLD_BOTTOM_DEG = 176;
const TUCK_TILT = 1.5;
const D2R = Math.PI / 180;
const KEY_STEP: Record<string, number> = { ArrowRight: 50, ArrowUp: 50, ArrowLeft: -50, ArrowDown: -50, PageUp: 250, PageDown: -250 };

/**
 * A traveller's pose at eased progress e: a quadratic bezier from `from` to `to` whose control point sits `arc` px
 * off the midpoint along the path's left-hand normal (dy, -dx): positive arc bends a left-to-right path up the
 * screen and a downward path to the right. The normal never flips, so a path whose direction changes while in
 * flight bends continuously. The displacement is arc * 2e(1-e).
 * Scale runs from from.h / to.h to exactly 1; position ends exactly at `to`.
 */
export function travelPose(from: Rect, to: Rect, e: number, arc: number, out: Pose): Pose {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const nx = len > 0 ? dy / len : 0;
  const ny = len > 0 ? -dx / len : 0;
  const u = 1 - e;
  const bend = 2 * u * e * arc;
  const k = to.h > 0 ? from.h / to.h : 1;
  out.x = u * from.x + e * to.x + bend * nx;
  out.y = u * from.y + e * to.y + bend * ny;
  out.scale = k * u + e;
  return out;
}

/** Time-based follow: frame-rate independent, and lands exactly on target once within 0.0005. */
export function followLag(current: number, target: number, dtMs: number, tauMs: number): number {
  const next = tauMs > 0 && dtMs >= 0 ? current + (target - current) * (1 - Math.exp(-dtMs / tauMs)) : target;
  return Number.isFinite(next) && Math.abs(target - next) >= 0.0005 ? next : target;
}

type Cache = { t: string; o: number; c: string };
type Traveller = {
  el: HTMLElement;
  hand: HTMLElement | null;
  type: HTMLElement | null;
  mid: HTMLElement | null;
  from: HTMLElement;
  ghosts: HTMLElement[];
  start: number;
  end: number;
  arc: number;
  tilt: number;
  f: Rect; // from, stage-relative, at rest
  rx: number; // the traveller's own rest position: where it lands
  ry: number;
  hw: number; // hand and type widths, unscaled
  tw: number;
  hh: number; // hand height, unscaled: the start scale matches it to the word on the sheet
};

const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const ratio = (a: number, b: number) => (b > 0 ? a / b : 1);
const f1 = (n: number) => n.toFixed(1);
const f2 = (n: number) => n.toFixed(2);

export function createTurn(root: HTMLElement, config: TurnConfig): TurnHandle {
  const one = (sel: string, scope: ParentNode = root) => scope.querySelector<HTMLElement>(sel);
  const all = (sel: string, scope: ParentNode = root) => Array.from(scope.querySelectorAll<HTMLElement>(sel));

  const section = one("[data-turn-section]") ?? root;
  const stage = one("[data-turn-stage]") ?? section;
  const sheet = one("[data-turn-sheet]");
  const panel = one("[data-turn-panel]");
  const foldTop = all('[data-fold="top"]');
  const foldBottom = all('[data-fold="bottom"]');
  const shadeTop = all('[data-fold="top"] [data-shade]');
  const shadeBottom = all('[data-fold="bottom"] [data-shade]');
  const creaseTop = all('[data-crease="top"]');
  const creaseBottom = all('[data-crease="bottom"]');
  const shadows = all("[data-turn-shadow]").map((el) => ({ el, contact: el.dataset.turnShadow === "contact" }));
  const range = one("[data-turn-range]") as HTMLInputElement | null;
  const toPaper = one('[data-turn-to="paper"]');
  const toSoftware = one('[data-turn-to="software"]');
  const readout = one("[data-turn-readout]");

  const trackOf = (id: string): Track | undefined => config.clip.tracks.find((t) => t.id === id);
  const steps = all("[data-step]", panel ?? root).flatMap((el) => {
    const track = trackOf(`panel.${el.dataset.step}`);
    return track ? [{ el, track, reveal: el.dataset.reveal }] : [];
  });

  const travellers: Traveller[] = [];
  for (const def of config.travellers) {
    const el = one(`[data-traveller="${def.id}"]`);
    const from = one(`[data-from="${def.id}"]`);
    if (!el || !from) continue;
    const type = one("[data-type]", el);
    let mid: HTMLElement | null = null;
    if (type) {
      mid = type.cloneNode(true) as HTMLElement;
      mid.removeAttribute("data-type");
      mid.setAttribute("data-mid", "");
      mid.setAttribute("aria-hidden", "true");
      mid.style.cssText = "position:absolute;left:0;top:0;opacity:0";
      el.appendChild(mid);
    }
    const zero = { x: 0, y: 0, w: 0, h: 0 };
    travellers.push({
      el,
      hand: one("[data-hand]", el),
      type,
      mid,
      from,
      ghosts: all(`[data-ghost="${def.id}"]`),
      start: def.start,
      end: def.end,
      arc: def.arc,
      tilt: Number(from.dataset.tilt) || 0,
      f: { ...zero },
      rx: 0,
      ry: 0,
      hw: 0,
      tw: 0,
      hh: 0,
    });
  }

  /* ---------- style writes: each element remembers what it last got, so unchanged frames write nothing */
  const cache = new WeakMap<HTMLElement, Cache>();
  const touched: HTMLElement[] = [];
  const entry = (el: HTMLElement) => {
    let c = cache.get(el);
    if (!c) {
      c = { t: "", o: -1, c: "" };
      cache.set(el, c);
      touched.push(el);
    }
    return c;
  };
  const setT = (el: HTMLElement, v: string) => {
    const c = entry(el);
    if (c.t !== v) el.style.transform = c.t = v;
  };
  const setO = (el: HTMLElement, v: number) => {
    const r = Math.round(v * 1000) / 1000;
    const c = entry(el);
    if (c.o !== r) el.style.opacity = String((c.o = r));
  };
  const setC = (el: HTMLElement, v: string) => {
    const c = entry(el);
    if (c.c !== v) el.style.clipPath = c.c = v;
  };
  function clearInline() {
    for (const el of touched) {
      el.style.transform = "";
      el.style.opacity = "";
      el.style.clipPath = "";
      cache.delete(el);
    }
    touched.length = 0;
    for (const t of travellers) if (t.mid) t.mid.style.opacity = "0";
  }

  /* ---------- geometry: measured on create, resize and fonts.ready; never per frame */
  const G = {
    wide: true,
    cx: 0, cy: 0, cw: 0, ch: 0, // sheet at rest
    pcx: 0, pcy: 0, pw: 0, ph: 0, pl: 0, // panel at rest
    restR: Number(sheet?.dataset.tilt) || 0,
    holdX: 0, holdY: 0, holdR: 0, holdS: 1, // the sheet held aside to be read
    shX: 0, shY: 0, // the panel waiting beside it
    tuckS: 1,
    top: 0, height: 0, vh: 0, // the section in the document
  };

  function measure() {
    // every read first, then every write
    root.classList.add("is-measuring");
    const st = stage.getBoundingClientRect();
    const sec = section.getBoundingClientRect();
    const sr = sheet?.getBoundingClientRect();
    const pr = panel?.getBoundingClientRect();
    for (const t of travellers) {
      const f = t.from.getBoundingClientRect();
      const r = t.el.getBoundingClientRect();
      const h = t.hand?.getBoundingClientRect();
      t.f.x = f.left - st.left;
      t.f.y = f.top - st.top;
      t.f.w = f.width;
      t.f.h = f.height;
      t.rx = r.left - st.left;
      t.ry = r.top - st.top;
      t.hw = h ? h.width : 0;
      t.hh = h ? h.height : r.height;
      t.tw = t.type ? t.type.getBoundingClientRect().width : 0;
    }
    const scrollY = window.scrollY;
    G.vh = window.innerHeight;
    G.height = section.offsetHeight;
    root.classList.remove("is-measuring");

    G.top = sec.top + scrollY;
    const W = st.width;
    const H = st.height;
    G.wide = W >= NARROW_BELOW;
    if (sr) {
      G.cw = sr.width;
      G.ch = sr.height;
      G.cx = sr.left - st.left + sr.width / 2;
      G.cy = sr.top - st.top + sr.height / 2;
    }
    if (pr) {
      G.pw = pr.width;
      G.ph = pr.height;
      G.pl = pr.left - st.left;
      G.pcx = G.pl + pr.width / 2;
      G.pcy = pr.top - st.top + pr.height / 2;
    }
    if (G.wide) {
      // side by side: the sheet held left, the panel building beside it, the pair centred
      const gap = Math.min(72, W * 0.05);
      const s = Math.min(1, Math.max(0.5, Math.min(ratio(W - 48 - gap - G.pw, G.cw), ratio(H - 56, G.ch))));
      const left = (W - (G.cw * s + gap + G.pw)) / 2;
      G.holdS = s;
      G.holdR = -1.5;
      G.holdX = left + (G.cw * s) / 2;
      G.holdY = G.pcy;
      G.shX = left + G.cw * s + gap + G.pw / 2 - G.pcx;
      G.shY = 0;
    } else {
      // one column: the sheet held small above, the panel waiting below it
      const s = Math.min(0.62, Math.max(0.42, ratio(H - G.ph - 56, G.ch)));
      G.holdS = s;
      G.holdR = -4;
      G.holdX = W / 2 - Math.min(36, W * 0.08);
      G.holdY = 28 + (G.ch * s) / 2;
      G.shX = 0;
      G.shY = Math.max(0, 28 + G.ch * s + 14 - (G.pcy - G.ph / 2));
    }
    G.tuckS = Math.min(0.92, 0.8 * ratio(G.pw, G.cw), 0.8 * ratio(G.ph, G.ch));
  }

  /* ---------- drawing: a pure function of p and the measured geometry */
  const vals: Record<string, number> = {};
  const v = (id: string) => vals[id] ?? 0;
  const from: Rect = { x: 0, y: 0, w: 0, h: 0 };
  const to: Rect = { x: 0, y: 0, w: 0, h: 0 };
  const pose: Pose = { x: 0, y: 0, scale: 1 };

  function draw(q: number) {
    sampleClip(config.clip, q, vals);
    const hold = v("scene.shift");
    const tuck = v("sheet.slide");
    const lift = v("sheet.lift");
    const shadow = v("sheet.shadow");

    // the panel waits aside while the sheet is held, and comes back to centre
    const shX = G.shX * hold;
    const shY = G.shY * hold;
    if (panel) setT(panel, `translate(${f2(shX)}px,${f2(shY)}px)`);

    // the sheet: rest -> held -> tucked under the panel, plus the lift
    let x = G.cx + (G.holdX - G.cx) * hold;
    let y = G.cy + (G.holdY - G.cy) * hold;
    let r = G.restR + (G.holdR - G.restR) * hold;
    let s = 1 + (G.holdS - 1) * hold;
    x += (G.pcx + shX - G.pw * 0.02 - x) * tuck;
    y += (G.pcy + shY + G.ph * 0.02 - y) * tuck;
    r += (TUCK_TILT - r) * tuck;
    s += (G.tuckS - s) * tuck;
    y -= 7 * lift;
    s *= 1 + 0.025 * lift;
    r += 1.2 * lift;
    if (sheet) setT(sheet, `translate(${f2(x - G.cx)}px,${f2(y - G.cy)}px) rotate(${r.toFixed(3)}deg) scale(${s.toFixed(4)})`);

    // folding in thirds: flaps on rotateX, shade with the sine of the angle, the crease darkening as it closes
    const aT = v("sheet.foldTop") * FOLD_TOP_DEG;
    const aB = v("sheet.foldBottom") * FOLD_BOTTOM_DEG;
    for (const el of foldTop) setT(el, `rotateX(${f2(-aT)}deg)`);
    for (const el of foldBottom) setT(el, `rotateX(${f2(aB)}deg)`);
    for (const el of shadeTop) setO(el, Math.sin(aT * D2R));
    for (const el of shadeBottom) setO(el, Math.sin(aB * D2R));
    for (const el of creaseTop) setO(el, aT / FOLD_TOP_DEG);
    for (const el of creaseBottom) setO(el, aB / FOLD_BOTTOM_DEG);
    // shadows cover only the part still flat; the contact shadow fades as the soft one opens
    const y0 = (1 - Math.max(0, Math.cos(aT * D2R))) / 3;
    const y1 = 2 / 3 + Math.max(0, Math.cos(aB * D2R)) / 3;
    for (const sh of shadows) {
      setT(sh.el, `translate(0px,${f2(y0 * G.ch + (sh.contact ? 0 : 10 * shadow))}px) scaleY(${(y1 - y0).toFixed(4)})`);
      setO(sh.el, sh.contact ? 1 - 0.75 * shadow : shadow);
    }

    // travellers: stuck to the sheet until they leave, then a curved path into their slot
    const cos = Math.cos(r * D2R);
    const sin = Math.sin(r * D2R);
    // wide only, edges in stage px: the panel lies over the paper, so once the sheet tucks under it the paper ends
    // at the panel's left edge (rotation ignored)
    const panelEdge = G.pl + shX;
    const paperEdge = Math.min(x + (G.cw / 2) * s, panelEdge);
    for (const t of travellers) {
      const raw = window01(q, t.start, t.end);
      // one column: every slot has a row above it on the path, and the paper ease-out would park the word on that
      // row for most of its window; the lift curve crosses quickly and settles over the slot itself
      const e = applyEase(G.wide ? EASE.paper : EASE.lift, raw);
      // travel relative to the traveller's own rest box, so e = 1 is exactly translate(0, 0) at its in-flow place
      const ox = t.f.x - G.cx;
      const oy = t.f.y - G.cy;
      from.x = x + (ox * cos - oy * sin) * s - t.rx - shX;
      from.y = y + (ox * sin + oy * cos) * s - t.ry - shY;
      from.w = t.f.w * s;
      from.h = t.f.h * s;
      to.w = t.tw;
      to.h = t.hh;
      travelPose(from, to, e, t.arc, pose);
      const tilt = (r + t.tilt) * (1 - e);
      setT(t.el, `translate(${f2(pose.x)}px,${f2(pose.y)}px) rotate(${tilt.toFixed(3)}deg) scale(${pose.scale.toFixed(4)})`);
      for (const g of t.ghosts) setO(g, clamp01(raw * 4));

      const { hand, type, mid } = t;
      if (G.wide && raw >= 1) {
        // landed: product ink only
        if (hand) {
          setO(hand, 0);
          setC(hand, "none");
        }
        if (type) {
          setO(type, 1);
          setC(type, "none");
        }
        if (mid) setO(mid, 0);
      } else if (G.wide) {
        // three surfaces, in the traveller's own unscaled px: pen ink | page ink | product ink
        const k = pose.scale || 1;
        const px = pose.x + t.rx + shX;
        const a = (paperEdge - px) / k;
        const b = (panelEdge - px) / k;
        const left = raw > 0;
        if (hand) {
          setO(hand, 1);
          setC(hand, !left || a >= t.hw ? "none" : `inset(-50% ${f1(t.hw - Math.max(0, a))}px -50% -50%)`);
        }
        if (type) {
          setO(type, left ? 1 : 0);
          setC(type, b <= 0 ? "none" : `inset(-50% -50% -50% ${f1(Math.min(b, t.tw))}px)`);
        }
        if (mid) {
          const lo = Math.max(0, a);
          const hi = Math.min(t.tw, b);
          setO(mid, left && hi > lo ? 1 : 0);
          if (hi > lo) setC(mid, `inset(-50% ${f1(t.tw - hi)}px -50% ${f1(lo)}px)`);
        }
      } else {
        // one column: the path crosses the panel's upper rows, so the word stays ink in flight and becomes type
        // only in the last stretch, over its own slot
        const xf = smooth(0.86, 0.97, e);
        if (hand) {
          setO(hand, 1 - xf);
          setC(hand, "none");
        }
        if (type) {
          setO(type, xf);
          setC(type, "none");
        }
        if (mid) setO(mid, 0);
      }
    }

    // the panel: exact steps
    const span = !G.wide && config.narrow ? config.narrow.panelSpan : null;
    const pq = span ? window01(q, span[0], span[1]) : q;
    for (const st of steps) {
      const sv = sampleTrack(st.track, pq);
      const cut = f2(100 - sv * 100);
      if (st.reveal === "down") setC(st.el, sv >= 1 ? "none" : `inset(0 0 ${cut}% 0)`);
      else if (st.reveal === "right") setC(st.el, sv >= 1 ? "none" : `inset(0 ${cut}% 0 0)`);
      else setO(st.el, sv);
    }
  }

  /* ---------- state: one value p, one rAF loop that runs only while p moves */
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reduced = motion.matches;
  let p = 0;
  let target = 0;
  let raf = 0;
  let resizeRaf = 0;
  let lastNow = 0;
  let lastSetY = -1e9;
  let held = false;
  let destroyed = false;
  let lastSide = -1;
  let lastPct = -1;
  let lastRange = -1;
  const tween = { on: false, from: 0, to: 0, start: -1 };

  const progressAt = (y: number) => sectionProgress(y, G.top, G.height, G.vh);
  function scrollToP(q: number) {
    lastSetY = Math.round(scrollForProgress(q, G.top, G.height, G.vh));
    window.scrollTo(0, lastSetY);
  }
  function syncRange() {
    const rv = Math.round(target * 1000);
    if (!range || rv === lastRange) return;
    lastRange = rv;
    range.value = String(rv);
    range.setAttribute("aria-valuetext", `${Math.round(target * 100)}% software`);
  }
  function render() {
    const side = p >= 0.5 ? 1 : 0;
    if (side !== lastSide) {
      lastSide = side;
      root.classList.toggle("is-software", side === 1);
      toPaper?.setAttribute("aria-pressed", side ? "false" : "true");
      toSoftware?.setAttribute("aria-pressed", side ? "true" : "false");
    }
    const pct = Math.round(p * 100);
    if (pct !== lastPct && readout) readout.textContent = `${(lastPct = pct)}%`;
    if (!reduced) draw(p);
    config.onFrame?.(p);
  }
  function jump(q: number) {
    tween.on = false;
    p = target = clamp01(q);
    syncRange();
    render();
  }
  function wake() {
    if (!raf) raf = window.requestAnimationFrame(tick);
  }
  function tick(now: number) {
    raf = 0;
    const dt = lastNow ? Math.min(64, now - lastNow) : 16;
    lastNow = now;
    if (tween.on) {
      if (tween.start < 0) tween.start = now;
      const k = Math.min(1, (now - tween.start) / TWEEN_MS);
      target = tween.from + (tween.to - tween.from) * applyEase(EASE.paper, k);
      scrollToP(target);
      syncRange();
      if (k >= 1) tween.on = false;
    }
    p = followLag(p, target, dt, FOLLOW_MS);
    render();
    if (p !== target || tween.on) wake();
    else lastNow = 0;
  }
  /** A new target from the visitor: follow it smoothly, or switch stills at once under reduced motion. */
  function follow(q: number) {
    held = false;
    tween.on = false;
    target = clamp01(q);
    syncRange();
    if (reduced) jump(target);
    else wake();
  }
  function drive(q: number) {
    follow(q);
    scrollToP(target);
  }
  function goTo(q: number) {
    held = false;
    const dest = clamp01(q);
    if (reduced) {
      jump(dest);
      scrollToP(dest);
      return;
    }
    tween.on = true;
    tween.from = target;
    tween.to = dest;
    tween.start = -1;
    wake();
  }
  function relayout() {
    resizeRaf = 0;
    if (destroyed) return;
    measure();
    if (!held && !tween.on) {
      target = p = progressAt(window.scrollY);
      syncRange();
    } else if (held) {
      scrollToP(p); // the section moved (fonts, images): keep a held deep link on its stage
    }
    render();
  }

  /* ---------- listeners */
  const onScroll = () => {
    const y = window.scrollY;
    if (Math.abs(y - lastSetY) < 1.5) return; // our own scrollTo
    lastSetY = -1e9;
    follow(progressAt(y));
  };
  const onResize = () => {
    if (!resizeRaf) resizeRaf = window.requestAnimationFrame(relayout);
  };
  const onMotion = () => {
    reduced = motion.matches;
    root.classList.toggle("is-reduced", reduced);
    tween.on = false;
    if (raf) window.cancelAnimationFrame(raf);
    raf = 0;
    lastNow = 0;
    clearInline();
    p = target;
    render();
  };
  const onInput = () => {
    if (range) drive(Number(range.value) / 1000);
  };
  const onKey = (ev: KeyboardEvent) => {
    const d = KEY_STEP[ev.key];
    if (!d || !range) return;
    ev.preventDefault();
    const rv = Math.max(0, Math.min(1000, Math.round(target * 1000) + d));
    range.value = String(rv);
    drive(rv / 1000);
  };
  const onPaper = () => goTo(0);
  const onSoftware = () => goTo(1);

  root.classList.add("is-live");
  root.classList.toggle("is-reduced", reduced);
  readout?.setAttribute("aria-hidden", "true");
  measure();
  p = target = progressAt(window.scrollY);
  syncRange();
  render();

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onResize);
  motion.addEventListener?.("change", onMotion);
  range?.addEventListener("input", onInput);
  range?.addEventListener("keydown", onKey);
  toPaper?.addEventListener("click", onPaper);
  toSoftware?.addEventListener("click", onSoftware);
  document.fonts?.ready.then(() => relayout());

  return {
    setProgress(q: number) {
      held = true;
      jump(q);
      scrollToP(p);
    },
    getProgress: () => p,
    goTo,
    remeasure: relayout,
    destroy() {
      destroyed = true;
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      motion.removeEventListener?.("change", onMotion);
      range?.removeEventListener("input", onInput);
      range?.removeEventListener("keydown", onKey);
      toPaper?.removeEventListener("click", onPaper);
      toSoftware?.removeEventListener("click", onSoftware);
      if (raf) window.cancelAnimationFrame(raf);
      if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
      raf = resizeRaf = 0;
      tween.on = false;
      clearInline();
      for (const t of travellers) t.mid?.remove();
      root.classList.remove("is-live", "is-reduced", "is-software", "is-measuring");
    },
  };
}
