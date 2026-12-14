# Paperwork, replaced: Part B1 (the turn engine and the Takar turn) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the site's signature interaction on the home page: Takar's handwritten order chit turns into Takar's real order panel, scrubbed by scroll, built as a reusable engine the other three products will use.

**Architecture:** React renders both stills as real, server-rendered text. A plain TypeScript controller (`createTurn`) is mounted on that markup from one `useEffect`; it measures rest rectangles, runs one `requestAnimationFrame` loop while progress changes, samples an authored clip and writes `transform`, `opacity` and `clip-path` only. React never re-renders per frame.

**Tech Stack:** Next.js 14.2.35, React 18, TypeScript strict, CSS Modules, the existing `src/motion/keyframes.ts` and `src/motion/progress.ts`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-paperwork-replaced-design.md` and `docs/superpowers/specs/BRIEF.md`.

**Prototypes to port from (read all three and the reviews before writing code):**
- `docs/superpowers/studies/turn-free.html`: the choreography to keep. Facts leave in reading order; each panel step lands just before its fact arrives; pen impressions stay on the chit; travellers' type layers live in-flow in the panel slots so the end state is exact; `.is-measuring` class for measurement; centred end state.
- `docs/superpowers/studies/turn-travel.html`: the engineering to keep. One timeline object; scroll ownership through `lastSetY` so user scroll cancels a button tween with no feedback loop; time-based follow lag; per-element write cache; the sheet folding in thirds with front and back faces, shade growing with the sine of the angle, a darkening crease and a shrinking contact shadow; curved travel paths with a larger arc for quantities; the three-surface clip (pen ink over paper, page ink over the counter, product ink over the panel); travellers that stay stuck to the sheet until they leave.
- `docs/superpowers/studies/turn-carbon.html`: the black selected segment for "Makan di sini"; the Paper / Software buttons showing which side is current.
- Reviews with every defect and graft: `docs/superpowers/studies/turn-studies-result.json` (`turn.reviews`).

## Global Constraints

- Do not commit, push or deploy. No git command that changes state. Add no dependency.
- All motion is a pure function of progress `p` (0..1): the same `p` must produce the same frame whether reached by jump, slow scrub or fast scrub.
- Animate only `transform`, `opacity` and `clip-path`. No per-frame layout reads. No allocation in the frame loop beyond style strings. The loop stops when `p` settles.
- Rest rectangles are measured on mount, on resize (debounced with `requestAnimationFrame`) and after `document.fonts.ready`. Never per frame.
- Paper easing: the `cubic-bezier(0.16, 1, 0.3, 1)` family, no overshoot. Software easing: `steps()` or short linear segments.
- Each fact is ONE element in the accessibility tree. The handwriting layer is `aria-hidden`; the type layer is the text.
- With JavaScript off, both stills are visible, one after the other, with all text. With `prefers-reduced-motion`, no travel: a cross-fade of 150ms or less between the two stills.
- Native scroll only. The stage is `position: sticky`. Keyboard scrolling, the scrollbar and find-in-page keep working.
- Colours for page chrome from `src/styles/tokens.css`. The chit and the product panel define their own custom properties on their own root class. No literal colours elsewhere.
- Tap targets at least 44px. Functional text never under 11px. No horizontal scroll from 320px to 1920px.
- Only facts from `BRIEF.md` and `docs/superpowers/evidence/meja.json`. Order used everywhere: table 4, dine in, 2 Ayam bakar madu (Rp32.000 each), 1 Nasi goreng kampung (Rp25.000), 2 Es teh manis (Rp6.000 each), total Rp101.000.
- Checks at the end of every task: `npm run typecheck`, `npm run lint`, `npm test`. Task 3 also runs `npm run build`.

## Review Focus

- Fast scrub back and forth across a traveller's window: nothing may jump, flicker, or end one pixel off its slot.
- Resize or rotate mid-turn (for example 1440 to 820 to 390 at p = 0.5): travellers re-measure and stay aligned.
- A visitor who lands mid-page from a link to `/#takar` or a refresh sees the correct frame for that scroll position at once.
- Dark theme: every word stays readable on every surface it crosses (paper, counter, panel).
- A keyboard user can reach the handle and both buttons, move through the turn in sensible steps, and is never trapped.

---

### Task 1: Order maths and the Takar clip

**Files:**
- Create: `src/turn/order.ts`, `src/turn/clips/takar.ts`
- Test: `src/turn/order.test.ts`, `src/turn/clips/takar.test.ts`

**Interfaces:**
- Produces, in `order.ts`: `type OrderLine = { id: string; name: string; qty: number; price: number }`; `TAKAR_ORDER: readonly OrderLine[]` (the three lines above with ids `l1`, `l2`, `l3`); `rupiah(n: number): string` returning `"Rp101.000"` style (dot as thousands separator, no decimals, `"Rp0"` for 0, negative and non-finite input treated as 0); `lineTotal(line: OrderLine): number`; `orderTotal(lines: readonly OrderLine[]): number`.
- Produces, in `clips/takar.ts`: `type TravellerId = "table" | "service" | "l1-qty" | "l1-name" | "l2-qty" | "l2-name" | "l3-qty" | "l3-name" | "total"`; `TRAVELLERS: readonly { id: TravellerId; start: number; end: number; arc: number }[]` in reading order (each `start` greater than or equal to the previous one's, windows inside 0.12..0.82, quantities with a larger `arc` than names); `takarClip: Clip` (from `src/motion/keyframes.ts`) with tracks at least `sheet.lift`, `sheet.foldTop`, `sheet.foldBottom`, `sheet.slide`, `sheet.shadow`, `scene.shift`, `panel.ground`, `panel.card`, `panel.heading`, `panel.segment`, `panel.field`, `panel.row1`, `panel.row2`, `panel.row3`, `panel.totals`; `PANEL_STEP_FOR: Record<TravellerId, string>` naming the panel track that must be complete before that traveller's window ends.

- [ ] **Step 1: Write the failing tests.** `order.test.ts`: `rupiah(101000) === "Rp101.000"`, `rupiah(6000) === "Rp6.000"`, `rupiah(0) === "Rp0"`, `rupiah(-5) === "Rp0"`, `rupiah(NaN) === "Rp0"`, `rupiah(1234567) === "Rp1.234.567"`; `lineTotal` of the first line is 64000; `orderTotal(TAKAR_ORDER) === 101000`. `takar.test.ts`: traveller starts are non-decreasing in array order; every window satisfies `0.12 <= start < end <= 0.82`; for every traveller, `sampleTrack` of its `PANEL_STEP_FOR` track at that traveller's `end` equals 1; every track's first key has `v` 0 or its rest value at `t` 0 and the clip sampled at 0 and at 1 gives the paper still and the software still (`sheet.foldTop` 0 at p 0 and 1 at p 1; `panel.totals` 0 at p 0 and 1 at p 1); every sampled value at 101 evenly spaced `p` is finite; sampling is deterministic (same `p`, same values).
- [ ] **Step 2:** Run `npm test -- src/turn`. Expected: fail, modules missing.
- [ ] **Step 3:** Implement. Take the windows and track shapes from `turn-free.html` (order and panel steps) and `turn-travel.html` (sheet tracks), fixing the review's "front-loaded" defect: with ease-out paths, give each traveller a window long enough that its hand-to-type change is visible mid-flight, and spread starts across the range so the last quarter of `p` is not dead.
- [ ] **Step 4:** Run `npm test -- src/turn`. Expected: pass.

### Task 2: The engine

**Files:**
- Create: `src/turn/engine.ts`
- Test: `src/turn/engine.test.ts`

**Interfaces:**
- Consumes: `Clip`, `sampleClip`, `applyEase`, `EASE` from `src/motion/keyframes.ts`; `sectionProgress`, `scrollForProgress`, `window01`, `clamp01` from `src/motion/progress.ts`.
- Produces: `type TurnConfig = { clip: Clip; travellers: readonly { id: string; start: number; end: number; arc: number }[]; narrow?: { panelSpan: readonly [number, number] } }`; `type TurnHandle = { setProgress(p: number): void; getProgress(): number; goTo(p: number): void; remeasure(): void; destroy(): void }`; `createTurn(root: HTMLElement, config: TurnConfig): TurnHandle`; pure helpers exported for tests: `travelPose(from: Rect, to: Rect, e: number, arc: number, out: Pose): Pose` where `Rect = { x: number; y: number; w: number; h: number }` and `Pose = { x: number; y: number; scale: number }`, and `followLag(current: number, target: number, dtMs: number, tauMs: number): number`.
- Markup contract the engine reads inside `root`: `[data-turn-section]` (the tall section), `[data-turn-stage]` (sticky), `[data-turn-sheet]` with `[data-fold="top"]`, `[data-fold="bottom"]`, `[data-turn-shadow]`; `[data-turn-panel]` with `[data-step="<track name after 'panel.'>"]` elements; for each traveller id one `[data-traveller="<id>"]` containing `[data-hand]` and `[data-type]`, one `[data-from="<id>"]` (its place on the chit) and one `[data-slot="<id>"]` (its place in the panel); `[data-ghost="<id>"]` pen impressions; controls `[data-turn-range]` (an `input type="range"` 0..1000), `[data-turn-to="paper"]`, `[data-turn-to="software"]`, `[data-turn-readout]`.
- Behaviour: on create it adds `is-live` to `root` (CSS uses this to switch from the stacked no-JavaScript layout to the sticky stage), measures, renders the frame for the current scroll position, and listens to scroll (passive), resize, `fonts.ready`, the range input, the two buttons, and `prefers-reduced-motion` changes. `goTo` scrolls the page with an eased tween of about 1.4 seconds that any user scroll cancels. Under reduced motion it adds `is-reduced`, runs no loop, and toggles `is-software` on `root` when `p >= 0.5`. The range input handles Arrow keys in steps of 5 percent and Page keys in steps of 25 percent. `destroy` removes every listener and class and clears inline styles it wrote. The read-out element is `aria-hidden`.

- [ ] **Step 1: Write the failing tests** (jsdom; inject `requestAnimationFrame` and layout through stubs): `travelPose` at `e = 0` returns the `from` rect's position and at `e = 1` returns exactly the `to` rect's position with `scale` 1, for any `arc`; at `e = 0.5` with `arc = 40` the point is displaced from the straight line by 40 times the bezier weight at 0.5 (state the exact expected number in the test); `followLag` moves toward the target by `1 - exp(-dt / tau)` and returns the target exactly when within 0.0005; `createTurn` on a minimal fixture adds `is-live`, and after `destroy` the root has no `is-live`, no `is-reduced`, and no element under it has an inline `transform`; with `matchMedia("(prefers-reduced-motion: reduce)")` matching, `setProgress(0.6)` adds `is-software` and `setProgress(0.4)` removes it, and no `requestAnimationFrame` is requested; `setProgress` clamps out-of-range and `NaN` input to 0..1; pressing ArrowRight on the range input raises progress by 0.05.
- [ ] **Step 2:** Run `npm test -- src/turn/engine`. Expected: fail.
- [ ] **Step 3:** Implement by porting `turn-travel.html`'s controller (timeline evaluation, write cache held in a `WeakMap` instead of properties on DOM nodes, `lastSetY` scroll ownership, time-based lag, debounced re-measure) with `turn-free.html`'s measuring class and in-flow type layers. Batch all rectangle reads before any style write in `remeasure`.
- [ ] **Step 4:** Run `npm test -- src/turn`. Expected: pass.

### Task 3: The Takar turn on the home page

**Files:**
- Create: `src/turn/Turn.tsx` (client component: renders children, mounts `createTurn`), `src/turn/Turn.module.css`, `src/turn/takar/TakarTurn.tsx`, `src/turn/takar/TakarChit.tsx`, `src/turn/takar/TakarPanel.tsx` (client: live steppers), `src/turn/takar/takar.module.css`
- Modify: `src/components/home/Work.tsx` (the Takar article gets the turn: text column plus `TakarTurn`; the other three products are unchanged), `src/components/home/home.module.css`
- Test: `src/turn/takar/takar.test.tsx`

**Interfaces:**
- Consumes: everything from Tasks 1 and 2; `projects` from `src/config/portfolio.ts`.
- Produces: `<Turn config={...} length={3} label="Takar: order chit to order panel">…</Turn>` usable by the next three products; a URL test hook: `?turn=takar&p=0.5` forces that turn's progress, scrolls its stage into view and holds it (used for screenshots; harmless in production).

Details:
- **Visual source of truth: `docs/superpowers/studies/ad-final.html`** (the jury's final art direction; render it and read sections 3 "The turn" and 6 "Components"). Its tokens are already in `src/styles/tokens.css` and its four fonts are already wired in `src/app/fonts.ts` as `--f-sans` (Geist: site voice and all software), `--f-mono` (figures), `--f-print` (Barlow Condensed: print on paper only) and `--f-hand` (Kalam: handwriting on paper only, always `--carbon`). Do not edit `tokens.css` or `fonts.ts`; if a value is missing, define it as a custom property on the turn's own root class.
- The chit, as in the art direction: a pink top copy (`--paper-pink`) of a duplicate order pad printed "BON PESANAN" with `Tgl.`, `Meja`, `No. 0417` (the serial in `--numbering`), tick boxes "Makan di sini" (ticked by hand) and "Bungkus", a `Jml` / `Pesanan` column head, ruled lines and `Jumlah`; filled in by hand in Kalam carbon blue; with the yellow carbon second copy (`--paper-yellow`) offset beneath. Paper grain, light falloff and shadows as the art direction's paper recipe. It must not look like a till receipt.
- The carbon copy stays. When the top copy folds away, the yellow copy remains on the counter carrying faint carbon impressions of each line (`data-ghost`, `aria-hidden`). This replaces the white pad's pen impressions from the prototype.
- The stage, handle and switch as in the art direction: a stage well (`--counter-deep`), a 44px round handle with a percent read-out on a rail (`--rule-strong`), end labels "Paper" and "Software", and a Paper / Software switch that shows the end the turn is heading to.
- The running total: Subtotal and Total in the panel count up as each row lands (Rp64.000 after the first row, Rp89.000 after the second, Rp101.000 after the third), as a pure function of `p`.
- **Match the real product.** Two recordings of the live Takar demo are in `public/media/takar/` (`order.h264.mp4`, `station.h264.mp4`, posters beside them). Extract frames with ffmpeg and read them before drawing the panel. Real labels and layout of the order panel: heading "Pesanan baru"; a segmented control "Makan di sini" / "Bungkus" / "Compliment"; fields "Pager" (a number; its accessible name in the app is "Nomor pager / meja") and "Nama (opsional)"; item rows; "Subtotal" and "Total"; buttons "Ke stasiun" and "Bayar Rp…" with the amount. The real interface is white cards on a pale grey ground with a lime accent on the pay button and the active nav item: define that accent as a custom property on the panel's own root class, sampled from the frames. Where the prototypes or the style page differ from the real interface (for example a "Meja 4" text field), the real interface wins.
- The table number: the chit's printed "Meja" field holds a handwritten "4"; that "4" travels into the panel's "Pager" field. The hand-drawn tick on "Makan di sini" becomes the selected segment. The pay button reads "Bayar Rp101.000" at the end and follows the running total.
- The panel: at `p >= 0.98` the steppers are live: plus and minus change the quantity (0 to 9), line prices, Subtotal, Total and the pay button's amount update through `rupiah` and `orderTotal`; buttons are real `button` elements with accessible names such as "Add one Ayam bakar madu". The pay and "Ke stasiun" buttons are drawn but inert (`disabled`, since this is a demonstration, not a till). When `p` falls below 0.98 the quantities reset to 2, 1, 2 and the steppers become inert.
- Fix every defect the two reviews list for `turn-free.html` and apply every graft they name: fold the emptied chit in thirds during the tuck; curved paths so a quantity flies over its name and never crosses it; the three-surface clip; sheet-follow start poses including tilt; traveller carriers that read as ink leaving paper, not as floating cards; the hand-drawn rule and circle fade once the total has left; the read-out hidden from assistive technology; a frame-rate-independent follower; no `z-index` writes in the loop.
- Text column beside the stage (above it on narrow screens): product name, "Earlier name: Meja", the `line`, the three `facts`, links "Read the case study" and "Open the live demo of Takar". If `line` and `facts` are not in the registry yet, use `description` and omit the facts; another task adds them.
- Narrow layout (under 760px): the panel takes the chit's place in one column; use the `narrow.panelSpan` so words never float over an empty card (the review's major defect for the narrow layout).
- No-JavaScript layout: chit, then panel, stacked, both complete.

- [ ] **Step 1: Write the failing test** `takar.test.tsx`: rendering `TakarTurn` yields each of these texts exactly once in the accessibility tree: the pager number "4" in the Pager field, "Makan di sini", "Ayam bakar madu", "Nasi goreng kampung", "Es teh manis", and a total "Rp101.000" as the Total value; the handwriting layers are `aria-hidden`; there are nine `[data-traveller]` elements with matching `[data-from]` and `[data-slot]`; the range input has an accessible name; both buttons exist; with the root given `is-live` and the panel's live flag on, clicking "Add one Es teh manis" changes Total to "Rp107.000" and "Remove one Ayam bakar madu" then gives "Rp75.000"; quantities never go below 0 or above 9.
- [ ] **Step 2:** Run `npm test -- src/turn/takar`. Expected: fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm run typecheck && npm run lint && npm test && npm run build`. Expected: pass.
- [ ] **Step 5: Look at it.** Run `npx next start -p 3215` in the background, then for `p` in 0, 0.12, 0.25, 0.38, 0.5, 0.62, 0.75, 0.88, 1 take a screenshot with `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars --window-size=1440,900 --virtual-time-budget=5000 --screenshot=<file> "http://localhost:3215/?turn=takar&p=<p>"` into `docs/superpowers/studies/shots/` with names starting `site-takar-`, and again at `--window-size=760,900` and with `--force-dark-mode` and `--force-prefers-reduced-motion`. Read the images as a film strip. Fix what is wrong: collisions, words floating over nothing, misaligned landings, unreadable ink, an off-centre end state. Stop the server (`lsof -ti:3215 | xargs kill`). Note: headless Chrome cannot lay out narrower than 500px; do not claim a 390px check.
- [ ] **Step 6:** Checkpoint: files changed, the route table, and the screenshot paths.
