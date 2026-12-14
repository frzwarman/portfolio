# Paperwork, replaced: Part A (foundation) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the 3D city and leave a fast, semantic, fully tested site skeleton (registry, home, case-study route, motion maths) that the turns and the art direction are built on in Part B.

**Architecture:** Server-rendered Next.js App Router pages read a typed project registry. The home page is plain semantic HTML that is complete without JavaScript. Motion maths (keyframe sampler, scroll progress) is pure TypeScript with no DOM access, so it is unit-tested and later shared by the turns and the Lab.

**Tech Stack:** Next.js 14.2.35, React 18, TypeScript strict, CSS Modules plus global tokens, Vitest with Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-02-paperwork-replaced-design.md` and `docs/superpowers/specs/BRIEF.md`. Read both before any task.

## Global Constraints

- Do not commit, push or deploy. The owner decides commits. Where a task says "checkpoint", just report the files you changed.
- Stay on Next.js 14.2.35 and React 18. Add no dependency.
- Real text in the DOM. One `h1` per page. Landmarks: `header`, `nav`, `main`, `footer`. Buttons are `button`, navigation is `a href`.
- No fact about a product that is not in `BRIEF.md` or `docs/superpowers/evidence/<key>.json`.
- Product names: Takar (earlier name: Meja), Arus, SiteOS, Pixy. Slugs: `takar`, `arus`, `siteos`, `pixy`.
- Colours, sizes and spaces only from CSS custom properties in `src/styles/tokens.css`. No literal colours in components.
- No horizontal scroll from 320px to 1920px. Tap targets at least 44px. Visible `:focus-visible` on every control.
- Copy is plain and specific. No em-dash asides, no exclamation marks, no emoji.
- Checks that must pass at the end of every task: `npm run typecheck`, `npm run lint`, `npm test`.

## Review Focus

- Old links: `/#projects`, `/#project-meja`, `/#contact` and `/projects/meja` must land on the matching new place, not on a 404.
- No JavaScript: the home page and case-study pages show all their text and links with scripts disabled.
- Narrow screens: the longest product description and the longest nav state at 320px must wrap, never overflow.
- Sampler input: progress below 0, above 1, `NaN`, a track with one key, and two keys at the same `t` must return a finite number and never throw.
- External links: every link that leaves the site has an accessible name that says so and `rel="noreferrer"`.

---

### Task 1: Remove the city

**Files:**
- Delete: `src/components/experience/` (whole folder), `src/components/PortfolioExperience.tsx`, `src/components/navigation/Navigation.tsx`, `src/components/sections/PortfolioSections.tsx`, `src/config/camera-scenes.ts`, `src/config/landmarks.ts`, `src/config/quality.ts`, `src/config/interaction.test.ts`, `src/store/experience.ts`, `src/components/portfolio.acceptance.test.tsx`, `public/assets/models/`, `public/assets/draco/`, `public/assets/fonts/Dirtyline.otf`, `public/assets/svg/`, `.eslintignore`
- Modify: `package.json` (through `npm uninstall three @react-three/fiber @react-three/drei zustand @types/three`), `src/test/setup.ts` (drop the `@gsap/react` mock), `README.md` (replace with a short README for the new site: what it is, how to run, where the design document is; keep nothing about the city except one attribution-free sentence that the old city was removed)
- Modify: `src/app/page.tsx` to a temporary server component that renders `<main><h1>I build the software that replaces the paperwork.</h1></main>` (Task 4 replaces it)
- Modify: `src/app/layout.tsx` to drop the Dirtyline font import and variable

**Interfaces:**
- Produces: a repository with no import of `three`, `@react-three/*`, `zustand`, or any deleted file.

- [ ] **Step 1:** Delete the files and folders listed above and run the uninstall command.
- [ ] **Step 2:** Run `grep -rn "experience\|landmark\|three\|zustand\|Dirtyline\|PortfolioSections" src` and remove every remaining reference except in `src/config/portfolio.ts`, `src/config/project-types.ts`, `src/config/case-studies.ts`, `src/components/projects/` and their tests (Task 2 owns those).
- [ ] **Step 3:** Run `npm run typecheck`. Expected: errors only in the files Task 2 owns. Fix anything else.
- [ ] **Step 4:** Checkpoint: list deleted paths and the new `dependencies` block.

### Task 2: Registry, types and the case-study route

**Files:**
- Modify: `src/config/project-types.ts`, `src/config/portfolio.ts`, `src/config/case-studies.ts`, `src/components/projects/CaseStudy.tsx`, `src/app/projects/[slug]/page.tsx`, `src/app/projects/[slug]/not-found.tsx`, `src/app/sitemap.ts`, `src/app/Contact/page.tsx`, `src/app/Education/page.tsx`, `src/app/Skills/page.tsx`, `next.config.mjs`
- Test: `src/config/registry.test.ts` (new), `src/components/projects/case-study.test.tsx` (rewrite)

**Interfaces:**
- Produces, in `src/config/project-types.ts`:
  - `type PaperKind = "chit" | "ledger" | "banner" | "envelope"`
  - `type ProjectSummary = { slug: string; name: string; formerly?: string; type: string; description: string; paper: { kind: PaperKind; name: string; note: string }; stack: readonly string[]; href: string; repository?: string; image: string; caseStudy: boolean }`
  - `type ArchiveEntry = { name: string; note: string; href?: string; repository?: string }`
  - `ProjectCaseStudy` keeps its current shape.
- Produces, in `src/config/portfolio.ts`: `projects: readonly ProjectSummary[]` in the order takar, arus, siteos, pixy; `archive: readonly ArchiveEntry[]`; `experience`, `education`, `contacts`, `skills`, `siteUrl` (existing values; add `education` with the two schools from the brief); `owner = { name: "Muhamad Fariz Warman", title: "Front-end engineer", subtitle: "web & motion", city: "Jakarta", statement: "I build the software that replaces the paperwork." }`. Remove `sectionIds`, `navigation`, `landmarkId`, `accent`, `group`, `priority`, `featured`, `concept`.

Exact values:
- takar: `name: "Takar"`, `formerly: "Meja"`, `type: "Local-first restaurant system"`, `description: "One cafe or restaurant on one tablet: the cashier till, kitchen and bar tickets, and a recipe-level stock ledger. Every action is written to the device first and synced later, so a dead connection is a delay, not a stopped queue."`, `paper: { kind: "chit", name: "Kitchen order chit", note: "The handwritten bon and the stock card." }`, stack and links as today's Meja entry, `caseStudy: true`.
- arus: existing name, type, description, stack, links; `paper: { kind: "ledger", name: "Family cash book", note: "Tanggal, Keterangan, Masuk, Keluar, Saldo." }`, `caseStudy: false`.
- siteos: existing values; `paper: { kind: "banner", name: "Shop banner and price list", note: "What a small shop prints when it has no website." }`, `caseStudy: false`.
- pixy: existing values; `paper: { kind: "envelope", name: "Photo-lab order envelope", note: "Tick boxes for size, finish and look." }`, `caseStudy: false`.
- archive: `{ name: "3D Soda Can", note: "A follow-along of Prismic's public Fizzi course, re-skinned. Not original design.", href: <existing> }` and `{ name: "Pokédex", note: "A take-home exercise: search, filter and compare with GraphQL.", href: <existing>, repository: <existing> }`.
- The existing case study keeps its content for now but its slug becomes `takar`. Add one comment above it: content is rewritten from `docs/superpowers/evidence/meja.json` in Part B. Apply now the corrections that are plain wording: in `hardProblem.steps` replace "Persist the receipt" with "Persist the acknowledgement"; remove the sentence about a paper fallback from the "Browser storage is cleared" failure state.
- `next.config.mjs`: permanent redirect from `/projects/meja` to `/projects/takar`.
- Legacy pages redirect to `/#contact`, `/#about`, `/#about`.
- `CaseStudy.tsx`: header links become "Work" to `/#work` and "Home" to `/`; the footer link becomes "Back to {name} on the home page" to `/#{slug}`; the class `case-study--{accent}` becomes `case-study--{paper.kind}`; the line "Jakarta / Project district / {name}" becomes "Case study / {name}"; show "Earlier name: {formerly}" beside the title when present. Remove `project.concept`.
- `not-found.tsx`: heading "That page isn't here.", one line "Pick a product from the home page.", link "Back to work" to `/#work`.
- `sitemap.ts`: home plus every project with `caseStudy: true`.

- [ ] **Step 1: Write the failing tests.** `registry.test.ts`: slugs are exactly `["takar","arus","siteos","pixy"]`; slugs unique; every `caseStudies` slug exists in `projects` with `caseStudy: true` and vice versa; every `href` and `repository` starts with `https://`; `archive` has two entries and none of them is a project slug; takar has `formerly === "Meja"`. `case-study.test.tsx`: renders `/projects/takar` content with one `h1` "Takar", the text "Earlier name: Meja", all nine section headings, a skip link, links to `/#work` and `/#takar`; the not-found component links to `/#work`; metadata for `takar` has canonical `${siteUrl}/projects/takar`; sitemap contains `/projects/takar` and not `/projects/meja`.
- [ ] **Step 2:** Run `npm test`. Expected: the new tests fail.
- [ ] **Step 3:** Implement the changes above.
- [ ] **Step 4:** Run `npm run typecheck && npm test`. Expected: pass.
- [ ] **Step 5:** Checkpoint.

### Task 3: Motion maths

**Files:**
- Create: `src/motion/keyframes.ts`, `src/motion/progress.ts`
- Test: `src/motion/keyframes.test.ts`, `src/motion/progress.test.ts`

**Interfaces:**
- Produces, in `keyframes.ts`:
  - `type Ease = "linear" | "hold" | { steps: number } | { bezier: readonly [number, number, number, number] }`
  - `type Key = { t: number; v: number; ease?: Ease }` where `t` is progress 0..1 and `ease` shapes the segment from this key to the next (default `"linear"`)
  - `type Track = { id: string; keys: readonly Key[] }`, `type Clip = { tracks: readonly Track[] }`
  - `applyEase(ease: Ease | undefined, x: number): number`
  - `sampleTrack(track: Track, p: number): number`
  - `sampleClip(clip: Clip, p: number, out?: Record<string, number>): Record<string, number>` (fills and returns `out` when given, so a frame loop allocates nothing)
  - `keyTimes(clip: Clip): { id: string; times: number[] }[]`
  - `EASE = { paper: { bezier: [0.16, 1, 0.3, 1] }, lift: { bezier: [0.33, 0, 0.2, 1] }, drop: { bezier: [0.7, 0, 0.84, 0] }, step3: { steps: 3 }, step6: { steps: 6 } } as const`
- Produces, in `progress.ts`:
  - `clamp01(x: number): number` (returns 0 for `NaN`)
  - `sectionProgress(scrollY: number, sectionTop: number, sectionHeight: number, viewportHeight: number): number`: 0 while the section's top is at or below the viewport top, 1 once its bottom reaches the viewport bottom, linear between; when `sectionHeight <= viewportHeight` it is 0 before `sectionTop` and 1 from it
  - `scrollForProgress(p: number, sectionTop: number, sectionHeight: number, viewportHeight: number): number` (the inverse, for the handle and buttons)
  - `window01(p: number, start: number, end: number): number`: 0 at or before `start`, 1 at or after `end`, linear between; when `end <= start` it is a step at `start`

- [ ] **Step 1: Write the failing tests** with these assertions: `applyEase("linear", 0.3) === 0.3`; `applyEase("hold", 0.99) === 0` and `applyEase("hold", 1) === 1`; `applyEase({ steps: 4 }, 0.26) === 0.25` and `applyEase({ steps: 4 }, 1) === 1`; `applyEase({ bezier: [0, 0, 1, 1] }, 0.37)` is within 0.001 of 0.37; `applyEase(EASE.paper, 0.5)` is between 0.9 and 1; every ease returns 0 at 0 and 1 at 1; inputs below 0, above 1 and `NaN` return 0, 1 and 0. `sampleTrack` on keys `[{t:0.2,v:10},{t:0.6,v:30}]`: 10 at p 0, 10 at 0.2, 20 at 0.4, 30 at 0.6, 30 at 1; a one-key track returns that value everywhere; two keys at the same `t` return the later value at and after that `t` and never `NaN`. `sampleClip` returns one entry per track id and reuses `out`. `keyTimes` returns each track's `t` list. `sectionProgress(0, 1000, 3000, 1000) === 0`; `(1000, 1000, 3000, 1000) === 0`; `(2000, 1000, 3000, 1000) === 0.5`; `(3000, 1000, 3000, 1000) === 1`; `(9999, ...) === 1`; short section `(999, 1000, 800, 1000) === 0` and `(1000, 1000, 800, 1000) === 1`. `scrollForProgress(0.5, 1000, 3000, 1000) === 2000`. `window01(0.5, 0.25, 0.75) === 0.5`; `window01(0.1, 0.25, 0.75) === 0`; `window01(0.5, 0.5, 0.5) === 1`.
- [ ] **Step 2:** Run `npm test -- src/motion`. Expected: fail, modules not found.
- [ ] **Step 3:** Implement. For the bezier, solve `x(t) = p` by Newton's method with a bisection fallback, then return `y(t)`. No DOM access, no allocation in `sampleTrack`.
- [ ] **Step 4:** Run `npm test -- src/motion`. Expected: pass.
- [ ] **Step 5:** Checkpoint.

### Task 4: Shell and a complete no-JavaScript home page

Depends on Tasks 1 and 2.

**Files:**
- Create: `src/styles/tokens.css`, `src/app/fonts.ts`, `src/components/site/Header.tsx`, `src/components/site/Header.module.css`, `src/components/site/Footer.tsx`, `src/components/site/Footer.module.css`, `src/components/home/Hero.tsx`, `src/components/home/Work.tsx`, `src/components/home/About.tsx`, `src/components/home/Contact.tsx`, `src/components/home/home.module.css`, `src/app/not-found.tsx`, `src/app/not-found.module.css`
- Modify: `src/app/globals.css` (rewrite), `src/app/layout.tsx`, `src/app/page.tsx`
- Test: `src/components/home/home.test.tsx`

**Interfaces:**
- Consumes: `projects`, `archive`, `experience`, `education`, `contacts`, `owner` from Task 2.
- Produces: element ids `top`, `work`, one id per product equal to its slug, `about`, `contact`; CSS custom properties in `tokens.css` named by role (`--ground`, `--ground-deep`, `--ink`, `--ink-soft`, `--rule`, `--accent`, `--paper`, `--paper-ink`, `--paper-soft`, `--space-3xs` to `--space-3xl`, `--step--1` to `--step-4`, `--display`, `--radius-s`, `--radius-l`, `--shadow-sheet`, `--ease-paper`, `--ease-step`, `--dur-fast`, `--dur-base`, `--dur-slow`); font variables `--font-display`, `--font-body`, `--font-mono` from `fonts.ts`.

Details:
- `fonts.ts`: `next/font/google` with `Big_Shoulders_Display` (weights 700 to 900), `Instrument_Sans` (variable) and `Martian_Mono` (variable, `axes: ["wdth"]`), each exposing a CSS variable, `display: "swap"`. These are provisional; Part B may swap families in this one file.
- `tokens.css`: provisional values. Light: `--ground: oklch(93.5% 0.012 285)`, `--ground-deep: oklch(89.5% 0.018 285)`, `--ink: oklch(24% 0.05 278)`, `--ink-soft: oklch(43% 0.035 278)`, `--rule: oklch(79% 0.022 282)`, `--accent: oklch(39% 0.17 272)`, `--paper: oklch(98.6% 0.004 250)`, `--paper-ink: oklch(23% 0.03 275)`, `--paper-soft: oklch(41% 0.02 275)`. Dark, under `@media (prefers-color-scheme: dark)`: `--ground: oklch(20% 0.055 277)`, `--ground-deep: oklch(24.5% 0.065 277)`, `--ink: oklch(93% 0.015 280)`, `--ink-soft: oklch(76% 0.03 280)`, `--rule: oklch(37% 0.06 277)`, `--accent: oklch(79% 0.11 272)`; paper tokens unchanged. Fluid type steps as in the awwwards typography reference (`--step-0: clamp(1rem, 0.94rem + 0.28vw, 1.19rem)` and its neighbours), `--display: clamp(2.6rem, 1.2rem + 6vw, 6rem)`. `--ease-paper: cubic-bezier(0.16, 1, 0.3, 1)`, `--ease-step: steps(4, end)`, `--dur-fast: 120ms`, `--dur-base: 280ms`, `--dur-slow: 620ms`.
- `globals.css`: keep the three `@tailwind` lines, import the tokens, set `body` ground and ink from tokens, `:focus-visible` outline from `--accent`, `::selection`, a `.skip-link`, and the reduced-motion safety rule from the accessibility reference. Nothing else global.
- `layout.tsx`: `lang="en"`, font variables on `html`, skip link to `#main`, `Header`, `{children}`, `Footer`, the existing JSON-LD with `jobTitle: "Front-end engineer"`. Metadata title default "Muhamad Fariz Warman, front-end engineer" and description "Front-end engineer in Jakarta. I build the software that replaces the paperwork: a restaurant system that works offline, a household finance app, a site builder for small shops, and a photo editor that runs on the GPU."
- `Header`: the owner's name linking to `/`, and a `nav` with `Work` (`/#work`), `About` (`/#about`), `Contact` (`/#contact`). No Lab link yet. All four fit on one row at 320px; each link is at least 44px tall.
- `page.tsx`: `<main id="main">` with `Hero` (the statement as `h1`; name, title and subtitle; city), `Work` (`<section id="work">` with an `h2` "Work" and one `<article id={slug}>` per product: `h3` name, "Earlier name" line when present, type, description, a "Replaces" line with the paper name and note, the stack as a list, a link "Read the case study" to `/projects/{slug}` only when `caseStudy` is true, a link "Open the live demo" with `rel="noreferrer" target="_blank"` and visually hidden text "(opens in a new tab)", and "View source" when a repository exists; then an "Earlier work" list from `archive`), `About` (`id="about"`: jobs as a list with role, company, place, period; the two schools), `Contact` (`id="contact"`: the four contact links).
- `not-found.tsx`: `h1` "This page isn't here.", one line, link "Back to work" to `/#work`.
- Layout: one column, generous spacing from the space tokens, max measure 65ch for running text. No decoration. Part B owns the visual design; this task owns structure, tokens wiring and correctness.

- [ ] **Step 1: Write the failing test** `home.test.tsx` rendering the page component: exactly one `h1` with the statement; a `nav` with links to `/#work`, `/#about`, `/#contact` (render `Header` too); four articles with ids `takar`, `arus`, `siteos`, `pixy`; the text "Earlier name: Meja" inside `#takar`; exactly one "Read the case study" link, pointing at `/projects/takar`; four "Open the live demo" links with `rel` containing `noreferrer`; the archive list contains "3D Soda Can" and the phrase "follow-along"; the contact section has four links; no element has the text "landmark" or "city".
- [ ] **Step 2:** Run `npm test -- src/components/home`. Expected: fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm run typecheck && npm run lint && npm test && npm run build`. Expected: all pass; the build's route table lists `/`, `/projects/takar`, `/_not-found`, the three legacy routes, `sitemap.xml` and `robots.txt`.
- [ ] **Step 5:** Checkpoint: paste the route table with sizes.
