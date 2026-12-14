# Design: "Paperwork, replaced"

Date: 2026-12-02. Status: written without the owner in the room; he asked for the build to proceed unattended. Calls that are his to confirm are listed at the end. Read `BRIEF.md` in this folder first; this document adds the decisions.

## Intent

Rebuild the portfolio so it could earn Awwwards recognition (Honorable Mention 6.5+, stretch about 7.3) and reads as a web and motion designer's portfolio. The owner asked specifically how the site will handle motion, 3D assets and keyframe animation. The design answers that in the work itself.

## Goals, non-goals, anti-goals

- **Goals:** one idea a juror can say out loud; real products shown as they are; authored, scrubbable keyframe motion; original 3D with no model files; measured performance and accessibility; inner pages as considered as the home page.
- **Non-goals:** a CMS; a blog; a contact form; a framework upgrade; sound.
- **Anti-goals:** anything that reads as a receipt-printer portfolio; any invented fact about a product; any stock asset; motion that makes content wait.

## Approaches considered

1. **Struk: a receipt printer prints your visit.** This was the recommendation in the proposal. Rejected after research: at least seven personal sites were rebuilt this way between October and November 2026, one with near-identical mechanics, plus a free drag-to-tear component and a paid template (evidence: `../evidence/research-digest.md`, angle `paper-precedents`). A jury would read it as a default.
2. **Unplugged: cut the network and the site keeps working.** True to Takar, but reads as a developer's portfolio, which is the opposite of the request. Kept as one Lab study and as Takar's case-study diagram.
3. **Keyframes: the visitor edits the site's easing curve.** About motion in general, not about his work. Kept as one Lab study.
4. **The turn (chosen).** Keeps the sentence that was already the concept ("the paperwork my software replaced") and moves the signature from the printer to the transformation itself: paper becomes the product. It needs real products and authored choreography, so it cannot be produced by dropping in a component.

## Structure

- `/` Home: header, hero, four turns, Lab strip, About, Contact, footer.
- `/projects/[slug]` for `takar`, `arus`, `siteos`, `pixy`. The old `/projects/meja` redirects to `/projects/takar`.
- `/lab` with four studies on one page: Easing, Keyframes, Paper, Outbox.
- 404 in the site's own language.
- Old redirects `/Contact`, `/Education`, `/Skills` keep working and point at home anchors.

Header: name at left; `Work`, `Lab`, `About`, `Contact` at right. Four links fit at 320px, so there is no menu button. The current section is marked.

## Home, beat by beat

1. **Hero.** The statement as the `h1`, name and title line, and the counter with the four papers. Each paper is a link to its turn. Everything in the hero is in the HTML at first paint; nothing in it waits for JavaScript.
2. **Takar turn** (the long one, about 3 viewport heights). Order chit becomes the order panel.
3. **Arus turn** (about 2.2). Cash-book rows become the transactions table; switching household member hides the rows that person may not see.
4. **SiteOS turn** (about 2.2). Banner blocks become structured sections beside a live preview.
5. **Pixy turn** (about 2.2). The envelope's tick boxes become the Looks panel; the print becomes the edited photo.
6. **Lab strip, About, Contact.** Plain, fast, complete.

Each turn has a text column (name, one line, three facts, "Read the case study", "Open the live demo") and the stage. The turns share one engine and differ in choreography, so the home page reads as one idea shown four ways.

## The turn, specified

| | |
|---|---|
| Name | The turn |
| Trigger | Scroll through a tall section whose stage is `position: sticky`. Also a handle, and `Paper` / `Software` buttons. |
| Input | One progress value `p` in 0..1. Scroll position sets it; the handle and buttons scroll the page to match, so the scrollbar always tells the truth. |
| Phases | 0 to 0.15 the paper rests and lifts slightly. 0.15 to 0.8 travellers leave in order while the sheet folds away. 0.6 to 1 the interface steps in around them. |
| First 3 seconds | The paper is fully visible and legible with no motion. A progress scale reads "Paper" at one end and "Software" at the other. |
| Phone | Same engine, single column, about 2 viewport heights per turn. |
| Reduced motion | No travel. Two stills that cross-fade in 150ms or less, switched by the buttons and by whether `p` is past 0.5. |
| No JavaScript | The paper still and the software still are both in the HTML, one after the other, with all text. |
| Keyboard | Buttons and the handle (a native range input) work; focus is visible. |

Rules for every turn: each piece of information is one DOM element that exists in both states and travels; handwriting becomes type on the way; motion is a pure function of `p`; only `transform`, `opacity` and `clip-path` change; rest positions are measured on load, resize and fonts-ready, never per frame.

## Motion language

Two worlds, one system.

- **Paper:** ease-out with weight, `cubic-bezier(0.16, 1, 0.3, 1)`, 400 to 900ms when time-driven. Folds along creases. Settles. Never bounces.
- **Software:** `steps()` or under 180ms linear. Exact. No easing flourish.
- One reveal for static content: a short clip-path wipe, once, never above the fold.
- Tokens for both live in one file and are used by CSS, the Web Animations API and the sampler.

## Keyframes

Each turn is a clip: named tracks of `{ t, v, ease }` keys in one typed data file per product. A sampler of about sixty lines evaluates a clip at `p`. The same clips drive the home page, the reduced-motion stills (sampled at 0 and 1) and the Lab's Keyframes study, which draws the real tracks as a timeline with a playhead. No animation library.

## 3D

- **Paper is the 3D.** Sheets are DOM elements under CSS perspective with real folds (`rotateX` / `rotateY` on panels, crease shading tied to the fold angle, a separate pre-blurred shadow). Text stays real, crisp and selectable.
- **Shader paper** (raw WebGL2, a cylinder-wrap curl in the vertex shader) is a Lab study first. It joins the hero only if the prototype holds 60 fps on a throttled phone, and it loads after first paint.
- No model files, no 3D library, no stock assets.

## Content

- The registry in `src/config/portfolio.ts` becomes: four case-study products (`takar`, `arus`, `siteos`, `pixy`), each with a `paper` field, and an `archive` list (3D Soda Can, Pokédex) with honest credit lines.
- Takar replaces Meja everywhere, with "earlier name: Meja" stated once.
- Case studies are written only from `../evidence/<key>.json`, using claims the checker confirmed, with the corrections applied. No metrics that are not in the repositories.
- Screen recordings of the live demos sit beside each case study, muted, with a pause control and a designed poster.

## Engineering decisions

- Next.js 14.2.35 and React 18 stay. No framework upgrade in this build.
- Remove `three`, `@react-three/fiber`, `@react-three/drei`, `zustand`, the city components, the model and the Draco decoder.
- Tailwind stays only as the reset it already is.
- Fonts through `next/font`, self-hosted, with fallback metrics. The Dirtyline face is removed (its licence does not allow this use).
- CSS Modules per component; tokens and base rules global.
- View transitions between home and a case study through a small `document.startViewTransition` wrapper, skipped under reduced motion.
- Tests with Vitest: the sampler, the progress maths, registry integrity, case-study rendering, route metadata, and the reduced-motion path.

## Verification before calling it done

Measured in a real browser, on a throttled phone profile: LCP, CLS, INP, first-view transfer, frame rate through a full turn, Lighthouse accessibility, widths from 320 to 1920, keyboard pass, reduced-motion pass. Then a self-score against the rubric with the evidence beside each row.

## For the owner to confirm

1. The change of signature from the receipt printer to the turn.
2. Takar as the name on the portfolio, with Meja as the earlier name.
3. Title line "Front-end engineer / web & motion".
4. Soda Can and Pokédex in the archive line; no employer work shown.
5. Whether the site should carry a colophon line about how it was built.
6. Next.js 14 is past end of life; upgrading is a separate job.
