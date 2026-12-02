# Struk revamp: run log

Working notes for the overnight build that started 2026-12-02. Newest entries at the bottom. This file is the source of truth for where the run stands if context is lost.

## Mandate

- 2026-12-02, owner: "just do it then, remember it should reflect awwwards.com nomination, i'll check in this morning". Read as: build the Struk direction from the proposal, to Awwwards-nominee standard, unattended.
- Proposal page (private artifact): https://claude.ai/artifact/V1qme1uA1QApiHpDz3jiBG
- The owner's last question before leaving: how will Struk handle motion, 3D assets and keyframes. The build must answer it in the work itself.

## Ground rules for this run

- Branch `revamp/struk`, in place. `main` stays at 17522a9.
- No commits, no pushes, no deploys, no award submission. The owner decides those.
- Yesterday's uncommitted city tweaks are saved in `docs/superpowers/archive/2026-12-01-city-tweaks.patch`.
- Safety snapshots of the working tree (without node_modules, .next, .git) go to the session scratchpad under `snapshots/`. `00-before-revamp` is the old site.
- All assets original. No stock models, templates or photos. Facts in case studies must trace to the product repositories.
- Method: the awwwards skill, phase by phase (concept, art direction, signature moment, build, craft pass, hardening, self-score). Measure in a real browser; never report a number that was not measured.

## Calls made without the owner (to confirm in the morning)

1. Title line: "Front-end engineer", with "web & motion" beneath.
2. 3D Soda Can and Pokédex move to an archive line, credited honestly once provenance is checked.
3. No K3MART or Pensieve work is shown beyond the job titles.
4. Paper textures are generated, not scanned.
5. Working in place on a branch, not in a worktree (a worktree needs the owner's explicit OK).

## Local product repositories (read-only sources for case studies)

- Meja: /Users/FarizsMBP/Documents/possum
- Arus: /Users/FarizsMBP/Documents/financially
- SiteOS: /Users/FarizsMBP/Documents/busyness-cms
- Pixy: /Users/FarizsMBP/Documents/pixy
- 3D Soda Can: /Users/FarizsMBP/Documents/sodacan-cms

## Phases

- [ ] P1 Research: platform status, animation tooling, 3D pipeline, originality rules, winner teardowns, paper precedents, repo impact (workflow `struk-motion-research`)
- [ ] P1 Content evidence from the product repositories (workflow `struk-content-evidence`)
- [ ] P2 Live studies: 3D paper, code-built printer, scrubbed keyframes (workflow `struk-live-studies`, files in scratchpad `studies/`)
- [ ] P2 Design panel: motion, 3D and keyframe system
- [ ] P2 Art direction panel: type, colour, grid, materials
- [ ] P3 Design document in `docs/superpowers/specs/`
- [ ] P4 Build plan in `docs/superpowers/plans/`
- [ ] P5 Build: foundation, signature moment, home, case studies, lab, edges
- [ ] P6 Hardening and audit in a real browser
- [ ] P7 Self-score against the rubric, morning report

## Log

- 00:40 Branch created, patch saved, snapshot 00 taken. Baseline: 37 tests passing on the old site.
- 00:45 Three workflows launched: research, content evidence, live studies.
- 00:55 Fourth workflow launched: art direction panel (three style pages, three judges, one synthesis). Files land in scratchpad `studies/ad-*.html`.
- 01:00 Screen recording works: chrome-devtools `screencast_start` writes AV1 mp4, but only to paths inside the repo. Raw captures go to `docs/superpowers/capture/`. All four product demos respond. ffmpeg has libsvtav1, libx264, libx265.
- 01:05 FINDING: the restaurant POS the portfolio calls "Meja" is now called **Takar** in its repository, manifest, page title and printed receipt, and has grown from a cashier POS into POS + kitchen/bar station tickets + recipe-level stock ledger + back office, built for a pilot restaurant ("Ziggy Lounge"). The existing Meja case study describes the September version and has several outdated or overstated claims (list is in the content-evidence workflow result). Call made: the portfolio presents it as Takar, says Meja was its earlier name, and the case study is rewritten from the verified evidence.
- 01:05 FINDING: "3D Soda Can" is a follow-along of Prismic's Fizzi course starter, re-skinned. It goes to the archive line with an honest credit.
- ~01:30 USAGE LIMIT (Fable) hit. All four workflows stopped. Survived: research (7 of 8 angles) and content evidence (4 extracts, soda-can provenance, Arus refute). Lost: all prototypes, all art directions, 3 refutes, winner teardown. Results saved to `docs/superpowers/evidence/` (research-digest.md, research-sweep.json, meja.json, arus.json, siteos.json, pixy.json).
- 06:00 Limit reset. Resumed. From here, subagents run on Opus or Sonnet so the main session keeps its own budget.
- 06:10 FINDING THAT CHANGES THE CONCEPT (research angle `paper-precedents`, verified from live sources): since October 2026 at least seven personal sites have been rebuilt as a thermal receipt or receipt printer, most by AI coding agents. One (26 Oct) matches the Struk mechanics almost feature for feature: printer pinned to the bottom, receipt per visitor printing on scroll, tear-off stubs, scannable code, red stamp. One Indonesian site is titled "satu gulungan struk dari printer". A free drag-to-tear receipt component and a paid receipt portfolio template exist. No receipt concept has an Awwwards award yet, but a jury will read the vocabulary as a default.
- 06:10 CALL MADE (owner to confirm): keep the concept sentence ("the paperwork my software replaced") and drop the receipt printer as centrepiece. New signature, "the turn": each product starts as the real paper it replaced, on a shop counter, and a scrubbed keyframe choreography turns that paper into the product's actual interface. A receipt appears once, as Takar's own paper. Working name stays "Struk" for files and the branch only.
- 06:20 Prior-art check for the new concept (`evidence/prior-art-paper-to-software.json`): no award-level site found where a paper form becomes the product's own interface field by field. Nearest neighbours: Page Buddy (2024, one generic sheet flattening into an app) and "paper-hero" (Nov 2026 template, handwritten notes assembling into product screens). To stay distinct: field-level mapping, four real documents, each turn ends on an interface the visitor can use, no generic paper-grain skin. Award galleries could not be rendered visually, so this is not certain.
- 06:25 Refutes merged into `evidence/<key>.json` (Takar 11 confirmed / 5 overstated; SiteOS 13 / 3; Pixy 11 / 5; Arus done earlier).
- 06:30 Written: `specs/BRIEF.md`, `specs/2026-12-02-paperwork-replaced-design.md`, `plans/2026-12-02-paperwork-part-a-foundation.md`.
- 06:35 Running on Opus/Sonnet: `paperwork-art-direction` (style pages in `studies/ad-*.html`), `paperwork-turn-studies` (`studies/turn-*.html`, `studies/paper-gl.html`), `paperwork-foundation` (Plan A in `src/`), `paperwork-case-studies` (drafts in `evidence/drafts/`).
- 06:50 Case-study drafts done and checked: `evidence/drafts/{takar,arus,siteos,pixy}.case.json`. Role lines mention AI co-authoring where the git history shows it; wording is the owner's call.
- 06:55 The impeccable design hook flagged the in-progress prototypes in `studies/` (flat type hierarchy, nested cards, skipped heading levels, cramped padding, interface text under 11px). Not fixed there: those files belong to running agents and are throwaway candidates. Carried forward as rules for the final style page and the real site: no functional text under 11px, no skipped heading levels, no cards inside cards, at least 8px inside any bordered or filled container, a clear size step between heading and body. Run the impeccable audit on `ad-final.html` and on the built pages.
- NEXT: when foundation and the art-direction final land, write Plan B (tokens swap, turn engine from the winning study, four turns, case-study restyle and content, Lab, recordings), build it, then audit in a real browser.
- 06:10 Stack calls from research: stay on Next 14.2.35 / React 18 for this build (no unattended framework upgrade; note Next 14 is past end of life); no animation library (CSS scroll-driven animations inside @supports, Web Animations API, a hand-written keyframe sampler); first view is DOM and CSS only; any WebGL is raw WebGL2 loaded after first paint; view transitions through a hand-written `document.startViewTransition` wrapper; replace the Dirtyline display font (its licence is "All rights reserved").
- 07:20 FOUNDATION DONE (Plan A, 11 agents, each task reviewed). Verified by me: typecheck clean, lint clean, 45 tests pass, production build passes, `/` first-load JS 96.3 kB, `/projects/meja`, `/Contact`, `/Skills` redirect with 308. The city, three.js, R3F, drei, zustand, the model, Draco and Dirtyline are gone. Home is a plain semantic page (visual design is Plan B). Snapshot `01-foundation` taken.
- 07:25 Running: `paperwork-content-and-media` (wire the four case studies into `src/config`, clear review minors; record Takar, SiteOS, Pixy demo flows into `public/media/`). Still running: art direction, turn prototypes.
- 07:50 TURN PROTOTYPES DONE (`studies/turn-*.html`, `studies/paper-gl.html`, result in `studies/turn-studies-result.json`). Craft winner `turn-free` (6.5: reads as a sentence, pen impressions stay on the chit; needs a fold, arcs, no collisions). Engineering winner `turn-travel` (8.5: one timeline, write cache, scroll ownership, real fold in thirds). `paper-gl.html` is a convincing raw-WebGL2 curling sheet (2,009 vertices, analytic normals, back face, critically damped). I looked at the frames myself: the chit and the Takar panel both convince.
- 07:55 Written `plans/2026-12-02-paperwork-part-b1-turn.md` (engine + Takar turn, combining free's choreography with travel's engineering). Running: `paperwork-turn-build` (Opus, tasks 1 to 3 with engineering and craft review).
- STILL RUNNING: `paperwork-art-direction`, `paperwork-content-and-media`.
- AFTER THOSE: Plan B2 = art-direction tokens and fonts into the shell and hero; the other three turns on the same engine; case-study restyle with recordings; Lab page (Easing, Keyframes timeline of the real Takar clip, Paper from `paper-gl.html` loaded after first paint, Outbox); 404 and social image; then the browser audit and self-score.
- 08:40 ART DIRECTION DONE (`studies/ad-final.html`, decisions in `studies/art-direction-result.json`). Base "forms" (design jury 7.3, concept fit 8.0), with grafts from the other two. Pale celadon counter, dark ink, carbon blue as the only accent (the hand, and anything the visitor moves), numbering red only on printed serials. Fonts: Geist (site and software), Geist Mono (figures), Barlow Condensed (print on paper only), Kalam (handwriting on paper only). One light look, no dark variant, by decision. Papers: pink BON PESANAN top copy with yellow carbon copy, BUKU KAS, KOPI SUDUT banner, CUCI CETAK envelope. I looked at the renders: strong and clearly not a receipt-printer site.
- 08:50 Tokens and fonts applied by me: `src/styles/tokens.css` is the art direction's `:root` plus aliases for the foundation's names; `src/app/fonts.ts` self-hosts Geist and Geist Mono from `src/fonts/` (this Next version's Google list predates Geist; OFL text beside them) and loads Barlow Condensed and Kalam through next/font. Checks green (78 tests), `/` still 96.3 kB.
- 08:55 CONTENT WIRED (4 case studies live at `/projects/{takar,arus,siteos,pixy}`, copied exactly from the checked drafts; review passed with minors). MEDIA: four clips in `public/media/` (takar/order, takar/station, pixy/looks, pixy/light; each under 700 KB; details and alt text in `evidence/media-clips.json`). Not recorded: SiteOS and Arus (sign-in walls). Pacing of the clips is edited from the real frames. Open point for the owner: the clips show the products' own bundled sample photo and menu photos, whose origin I could not confirm.
- 08:58 The live Takar interface differs from the brief's first description: it has a lime accent, a "Pager" field (not "Meja"), a third service type "Compliment", and buttons "Ke stasiun" and "Bayar Rp…". BRIEF and the turn plan now say the real interface wins.
- RUNNING: `paperwork-turn-build` (engine task in progress, then the Takar turn), `paperwork-shell` (header, hero, three papers, About, Contact, 404).
- QUEUED: hero cluster with the Takar chit; turns for Arus, SiteOS, Pixy; case-study restyle with the clips; Lab page; social image; browser audit; self-score.
- 11:00 SHELL FINISHED (header, hero text and product index, three papers, About, Contact, footer, 404). TAKAR TURN BUILT on the home page (`src/turn/`, integrated in `Work.tsx`): chit folds away, nine facts travel into the real Takar panel, running total counts up, steppers live at 98%. I viewed the film strip: both end states convince; mid-flight frames still have glitches (at p~0.25 "Makan di sini" floats above its segment; at p~0.38 "Nasi goreng kampung" is clipped to "ampung" and a quantity "1" floats loose). Worth a polish pass.
- RUNNING: agent building `src/paper-gl/` (WebGL curling chit) and `/lab` (4 studies). Typecheck currently fails only on its in-progress `curl.test.ts`.
- TODO: hero chit as WebGL PaperGL; turns for Arus, SiteOS, Pixy; case-study restyle with clips; social image; browser audit; self-score.
- 12:10 WebGL paper in the hero (`PaperGL compact`, loaded on idle, CSS chit first) and `/lab` live (Paper, Keyframes from the real Takar clip, Easing, Outbox). Header has Lab. 135 tests, build green, `/` 109 kB first-load (was 97 kB), `/lab` 95 kB. Seen: hero composition works; "Lift corner" button sits on the banner's top edge (cosmetic). Not yet checked: drag/keyboard/reduced motion/frame rate by hand; Lab at 320px; chit print under 11px on narrow screens.
- TODO: Takar turn mid-flight glitches; turns for Arus, SiteOS, Pixy; case-study restyle with clips; social image; real-browser audit (Lighthouse, 4x CPU, keyboard, reduced motion); self-score.
