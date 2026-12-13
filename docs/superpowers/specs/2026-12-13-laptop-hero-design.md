# Laptop hero: design

Date: 2026-12-13. Branch: `revamp/struk`. Status: the model, the stills, the renderer and the `/lab` study are built; the home page is being built to this document. Section 9 lists what waits for the owner.

## 1. Intent

The owner turned down the paper-fold hero ("still so minimal") and asked for something futuristic and fun, built on a real 3D asset. Their own idea, in their words: "since i do all the work via my laptop, how about a macbook pro M1 that opens and fold and then scrolling makes it destructured as scatter projects of mine".

This design turns that into the home page's one signature moment. A 13-inch laptop, modelled from scratch at true size, sits shut on a dark stage with stickers on its lid. Scrolling opens it, opens four app windows on its screen, then takes the machine apart while the four windows fly out as large holograms. Each project then comes forward in turn beside its text. At the end everything flies back in and the lid folds shut.

## 2. Concept sentence and the signature moment

"Everything I ship comes out of this laptop: open it and the work spills out; close it and it all goes back in."

- **Trigger:** native scroll through a pinned stage. Nothing is scroll-jacked, and every frame is a pure function of the scroll progress `p`.
- **Beats** (`p` from 0 to 1 over 6.5 viewport heights of scroll; the numbers live in `public/models/mbp13.json` and are mirrored in `src/laptop/beats.ts`):

| Beat | p | What the stage shows | Text docked beside it |
|---|---|---|---|
| shut | 0 | Laptop shut, stickers up | The statement, the owner row, "Scroll to open it" |
| open | 0.08 | Lid open, the FW mark on the screen | The statement stays |
| desk | 0.12 | Four app windows open on the screen, one after another | The statement leaves |
| bang | 0.20 to 0.235 | Base, battery, board, deck and lid lift apart; 65 keys rise in a wave; the chip floats out front; the four windows scatter to the corners | "Work" |
| takar, arus, siteos, pixy | 0.30, 0.45, 0.60, 0.75, each held for 0.08 | The project's window comes forward, twice the size, square to the camera; the other three wait behind | That project's card |
| fold | 0.93 | Everything flies back; windows return to the screen | The closing line |
| end | 1 | Lid folds shut, the same picture as the start | |

- **Text:** the steps are ordinary blocks in the page's flow, stacked over the sticky stage. Each step's text is `position: sticky`, so it docks when its beat arrives, holds, and is pushed away by the next step. Text motion is native scrolling; only the stage is drawn by script.
- **Phone:** same model and poses through a second set of cameras framed at 9:16, with the subject in the top half and the card as a sheet below.
- **Fallback:** eight Cycles stills per shape (wide and tall), rendered from the same cameras, replace the live scene when WebGL2 is missing, the context is lost, the device is low-tier, or the visitor asked for reduced data.
- **Reduced motion and no JavaScript:** no pin. The page is a plain column: the poster, the statement, then each project's still above its card.

## 3. Goals, non-goals, anti-goals

**Goals.** A real-time model of the owner's machine; one signature moment; each project shown with real product UI, one line, three facts and its links; real text in the DOM at first paint; the budgets in `BRIEF.md` lines 59 to 64.

**Non-goals.** Accurate internals (the inside is a tidy invention); sound; pointer parallax; page transitions; a dark theme for the case studies and `/lab` in this pass.

**Anti-goals.** POS or business-machine imagery; glows, bloom and decorative gradients; scroll-jacking; a preloader; motion that depends on time or scroll speed; Apple's logo or wordmarks on the model; a second signature effect.

## 4. Approaches considered

A panel of three proposals was judged by an owner-proxy, a jury-proxy and an engineer. All three picked C.

- **A, real-time teardown poster.** Safest to build, but a known exploded-view look with a service-manual tone and no fold.
- **B, a pre-rendered film scrubbed by scroll.** Best pixels, but seeking misses 60 fps on phones, every change means re-rendering about 1,200 frames, and it drops live WebGL.
- **C, orbit and crunch with a Touch Bar nav (chosen).** Best fit for the owner's taste, with paths that cannot collide and an ownable detail in the Touch Bar.

Prior art, from a search in generic terms on 2026-12-13: a laptop whose lid opens on scroll is common in developer portfolios, and one product site (an audio computer) has a scroll-driven exploded view of its hardware. Nothing found combines the two with the projects leaving the screen as windows, so the idea is not a known default; the lid opening alone would be.

What changed from C as proposed, and why:

- The pin is 6.5 viewport heights, not 11.5.
- Windows replace the forced part-to-project metaphors ("battery is Arus"). The projects are the windows on the laptop's own screen, which needs no explaining.
- The windows scatter to four corners and come forward one at a time instead of circling the chip. A ring always puts one window between the camera and the laptop, and a window that has to go behind the lid passes through it.
- Poses are sampled from a small "show file" (a pose per beat, eased and staggered) rather than a baked animation. It is smaller, it keeps the model to one rest pose, and beat timing can be changed without opening Blender.
- Lighting in the browser comes from a small pre-blurred panorama of the scene's own lights, not a matcap, so the camera can move freely.

## 5. The model

Built in `design/blender/counter.blend`, scene "Laptop", by text blocks `lp_lib`, `lp_build_*`, `lp_pose`, `lp_stage`, `lp_show`, `lp_export`. Outer size 304.1 x 212.4 x 15.6 mm.

- 133 nodes, 44,246 triangles, 40 materials. Exported to `public/models/mbp13.glb`: 1.58 MB, 456 KB gzipped, WebP textures inside.
- **Body:** silver, as the owner's machine is (their answer, 2026-12-13). The aluminium is kept a little below white paper in value (base colour 0.57, roughness 0.45) and the stickers have a dark die-cut border, because pale stickers with a white border disappear on a silver lid.
- **Lid stickers:** the four papers the products replaced (kitchen ticket, cash book, shop banner, photo-lab envelope) from `design/blender/textures/`, the owner's "FW" mark from `src/app/icon.svg`, and one line, "WORKS ON MY MACHINE". No Apple logo, no wordmark.
- **Screen:** dark, with the FW mark. The four windows are separate panes parented to a frame on the screen, so they ride the lid as it opens.
- **Windows:** Takar's kitchen screen (`public/media/takar/station.jpg`), Arus's sign-in (`public/assets/images/arus-finance.png`), SiteOS's editor (`public/assets/images/busyness-cms.png`), Pixy's looks panel (`public/media/pixy/looks.jpg`).
- **Touch Bar:** lit keys on the model; the site's own nav is drawn as a Touch Bar strip in the DOM.
- **Chip:** a lit die carrying the FW mark. It floats out front when the machine comes apart.
- **Show file** `public/models/mbp13.json` (109 KB): 15 beats, 127 moving nodes, a wide and a tall camera per beat, per-node stagger, 27 anchors (window corners and centres, sticker centres, the chip) for DOM elements to follow, and the screen's corners.
- **Lighting:** one soft key from above, a top fill, a back strip, a cyan rim on the right and a pink rim on the left. The same lights are drawn into `public/models/mbp13-env.png` (five roughness levels) for the browser.
- **Stills:** `public/laptop/{wide,tall}/{shut,open,desk,bang,takar,arus,siteos,pixy}.webp`, 1440 x 810 and 810 x 1440, with alpha so they sit on the page's own ground.

## 6. The renderer

Hand-written WebGL2 in `src/paper-gl/`, no library.

- `glb.ts`: node names and parents, materials (base colour, metal, roughness, emissive, textures), normalized accessors, STEP tracks, `restLocals`, `worldMatrices`.
- `math3d.ts`: perspective, lookAt, projection to CSS pixels, a quad-to-`matrix3d` solver, slerp.
- `show.ts`: `prepareShow`, `sampleShow`, `sampleCamera`, `beatAt`. Same `p`, same frame.
- `scene.ts`: `createScene(canvas, { model, show, env, images })`. Primitives merge into one buffer per texture set (9 draw calls for this model); node matrices and material factors travel in two small float textures; image-based lighting from the panorama; premultiplied output on a transparent canvas; context loss and restore.
- Measured on the owner's laptop, unthrottled: about 0.05 ms mean per frame. Not yet measured under a 4x CPU throttle or on a phone.

## 7. The page

- **Structure:** one tall block. A stage sticks to the viewport for the whole block and holds the poster, the canvas and the Touch Bar. A track of steps scrolls over it in normal flow: the statement, "Work", one article per project, a closing step. Each step is as tall as its beats, and its card is `position: sticky` inside it, so cards hold and leave with no script. Anchors `#top`, `#work`, `#takar`, `#arus`, `#siteos`, `#pixy` are the steps themselves, so every link scrolls natively.
- **First paint:** HTML, CSS and the shut poster. The model, show file and renderer load on idle, after first paint, and the canvas fades in over the poster.
- **Cards:** number and name, earlier name on Takar, type, one line, three facts, the paper it replaced, "Read the case study", "Open the live demo (opens in a new tab)", source.
- **Touch Bar nav:** a strip in the bar's proportions with links to the top, the four projects and About, a progress fill, and `aria-current` on the project in view. On phones it is one scrolling row of 44px targets.
- **Ground:** the home page sits on the cabin tokens (`--cabin`, `--cabin-ink`, and so on, all in `src/styles/tokens.css`). The header reads the route and switches to its on-cabin colours on `/`.
- **About:** opens with a still of the desk scene (`design/blender/renders/desk-v2-hero.png`), the room the laptop lives in.
- **What leaves the home page:** the paper hero (`Hero`, `HeroPapers`, `HeroFold`) and the four long Work articles with the Takar turn. The components stay in the tree; `/lab` still shows the paper, fold and turn studies.

## 8. Budgets and how each is checked

| Budget | Target | Checked by |
|---|---|---|
| LCP, CLS, INP | under 1.5 s, 0.05, 100 ms | Lighthouse mobile and a throttled trace |
| First-view JavaScript | under 250 KB compressed, no 3D code in it | `next build` output |
| Deferred | model 456 KB gz, show file about 20 KB gz, panorama 71 KB, stills 50 to 120 KB each | file sizes |
| Frame | 60 fps through a scrub at 4x CPU; under 12 draw calls | Performance panel, `scene.stats()` |
| Access | one h1, real links, 44px targets, 4.5:1 text, complete reduced-motion page | tests, axe, keyboard pass |

## 9. Decisions waiting for the owner

Each has a default that is already in the build and is easy to reverse.

1. **Body colour.** Settled: silver (the owner's answer, 2026-12-13).
2. **Lid.** Default: paper stickers, the FW mark and "WORKS ON MY MACHINE". Swap for a photo of the real stickers?
3. **Statement.** Default: the h1 stays "I build the software that replaces the paperwork." with the laptop line under it. Alternative h1: "Everything I ship comes out of this laptop."
4. **Home page.** Default: the pin replaces the four Work articles and the Takar turn on the home page.
5. **Ground.** Default: the home page goes dark; case studies and `/lab` stay light for now. Move them too?
6. **Rules to amend in writing:** "No model files" (`2026-12-02-paperwork-replaced-design.md` line 76); "One light look ... no dark variant" (`tokens.css` header); `BRIEF.md` line 65 for the About character, which uses a third-party base mesh by the owner's earlier choice.
7. **Captures.** Signed-in captures of Arus and SiteOS with demo data would beat the sign-in page. The Pixy sample photo's licence is unconfirmed (`media-clips.json` line 72).

## 10. Not done

- A measured run on a mid-range phone.
- Speaker grilles and the port cut-outs on the model.
- Recordings inside the windows (they are stills).
- A dark pass over the case studies, `/lab` and the 404 page.
