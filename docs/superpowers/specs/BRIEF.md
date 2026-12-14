# Brief: "Paperwork, replaced"

Read this first. It is the single source of truth for anyone designing or building part of this site. Date: 2026-12-02.

## Who and why

Muhamad Fariz Warman is a solo front-end engineer in Jakarta. He is rebuilding his portfolio so it could earn Awwwards recognition. Jury weights: Design 40%, Usability 30%, Creativity 20%, Content 10%. Honorable Mention needs 6.5. Recent individual portfolios that won Site of the Day scored 7.26 to 7.51. He asked for "a web and motion designer's kind of portfolio" and cares specifically about motion, 3D and keyframe animation.

## Concept

**He builds software that takes over the paperwork of small operators in Indonesia. Each product is introduced by the paper it replaced, shown as a real sheet on a shop counter, and that paper then turns into the product in front of you.**

Statement on the site: "I build the software that replaces the paperwork."

## Signature interaction: the turn

As the visitor scrolls (native scroll; the stage is `position: sticky`, never scroll-jacked) or drags a handle, one progress value from 0 to 1 scrubs an authored keyframe choreography. The fields written on the paper lift off, travel and land as the real interface of the product, while the sheet folds away. It runs forwards and backwards.

- Paper moves like paper: weight, ease-out, settle. It never bounces.
- Software moves like software: fast, exact, in steps.
- Under reduced motion it is two stills with a Paper / Software switch.
- Every drag has a button and keyboard equivalent. Every turn shows its progress.

## What this site must not be

Since October 2026 many personal sites have been rebuilt as a thermal receipt or a receipt printer: a printer docked at the bottom, a receipt that prints as you scroll, tear-off stubs, a barcode, an APPROVED stamp, monospaced type with dotted leaders everywhere, a VOID 404. There is a free drag-to-tear receipt component and a paid receipt portfolio template. A jury reads that vocabulary as a default. This site must not look or behave like one. A receipt may appear once, as one product's paper, set the way that product really prints it.

Also avoid: a print-shop or letterpress look (a recent Site of the Day owns it); warm cream with a serif display and a terracotta accent; near-black with one acid-green or vermilion pop; broadsheet hairline rules with dense columns; purple-to-blue gradients; emoji as markers; rounded cards with an accent rail; texture soup; decorative gradients and glows.

## The four products and their papers

Facts come from the product repositories. Verified details are in `docs/superpowers/evidence/<key>.json` (keys: `meja` for Takar, `arus`, `siteos`, `pixy`). Do not state anything about a product that is not in this brief or those files.

1. **Takar** (earlier name: Meja). A local-first system for one cafe or restaurant: cashier till, kitchen and bar station tickets, and a recipe-level stock ledger. Every action is written to the device first and synced later, so a dead connection is a delay, not a stopped queue. Interface in Indonesian. Tagline: "Setiap gram tercatat" (every gram recorded). Pilot and demo restaurant: "Ziggy Lounge". Menu rows: "Ayam bakar madu Rp32.000", "Ayam penyet sambal ijo Rp30.000", "Nasi goreng kampung Rp25.000", "Es teh manis Rp6.000", "Air mineral Rp5.000". Order panel labels, as in the live demo: "Pesanan baru"; a segmented control "Makan di sini" / "Bungkus" / "Compliment"; fields "Pager" and "Nama (opsional)"; "Subtotal", "Total"; buttons "Ke stasiun" and "Bayar Rp…". Its printed receipt preview ends "Terima kasih. Sampai makan lagi!" and "Powered by Takar". Look: white cards on a pale grey ground, a lime accent on the pay button and the active nav item, soft rounded corners, a geometric sans, menu cards with photos. Recordings of the live demo: `public/media/takar/`. Demo: https://possum.farizz-a.workers.dev/ . **Its paper:** the handwritten kitchen order chit (bon) and the stock card.
2. **Arus**. Private household finance: cash, bank and e-wallet accounts, budgets and reports. Postgres row-level security decides what each household member can see. Look: dark green with a mint accent. Its own headline: "See where your money flows". **Its paper:** the family cash book, with columns Tanggal, Keterangan, Masuk, Keluar, Saldo.
3. **SiteOS**. A headless CMS and visual site builder for small shops: owners compose pages from structured sections in a live preview and publish immutable versions to a static site. Demo content: "Kopi Sudut, specialty coffee, Bogor, since 2019", hero line "Coffee, but slower". Look: dark builder chrome around a white page preview. **Its paper:** the shop's printed banner and price list.
4. **Pixy**. An in-browser GPU photo editor. Photos never leave the device. Film looks: "Analog Gold", "Faded Print", "Disposable", "Washed 90s", "Cinema Gold". Look: dark editor with an amber accent. **Its paper:** the photo lab's order envelope with its tick boxes, and a strip of prints.

Screenshots of the real products: `public/assets/images/possum.png` (the older Meja look), `arus-finance.png`, `busyness-cms.png`, `pixy.png`.

Archive line only, never a case study: "3D Soda Can" (a follow-along of a public course) and "Pokédex" (a take-home exercise).

## Owner details

- Name: Muhamad Fariz Warman. Title: "Front-end engineer", with "web & motion" beneath. City: Jakarta.
- Work: Front End Engineer, Pensieve, South Jakarta (Mar 2026 to present). Frontend Developer, K3MART, Tangerang (Nov 2024 to Mar 2026). Intern Fullstack Developer, DMS, Jakarta (Oct 2024).
- Education: Purwadhika, Full-Stack Web Development. University of Al Azhar Indonesia, International Relations.
- Contact rows: Email, GitHub, LinkedIn, WhatsApp.

## Site map

- **Home:** the counter with the four papers and the statement; then the four turns, one per product; then the Lab strip, About and Contact.
- **Case study** per product at `/projects/<slug>`: long-form, verified content.
- **Lab:** small motion studies (easing, keyframes, paper, outbox).
- **404.**

## Budgets and rules

- 60 fps sustained on a mid-range phone. LCP under 1.5 s, CLS under 0.05, INP under 100 ms.
- First-view JavaScript under 250 KB compressed, so the first view is DOM and CSS. No 3D library in the first view. No animation library: CSS scroll-driven animations inside `@supports`, the Web Animations API and a small hand-written keyframe sampler.
- Real text stays in the DOM. Canvases are `aria-hidden` and have a text equivalent.
- Body text at least 16px, measure 60 to 75 characters, contrast 4.5:1 or more (3:1 for large text and meaningful interface marks).
- Tap targets at least 44px. No hover-only affordances. Works from 320px to 1920px with no horizontal scroll.
- `prefers-reduced-motion` gets a complete, calm version. Nothing flashes.
- Every asset is original. No stock models, templates or photos.
- Stack: Next.js 14.2 App Router, React 18, TypeScript strict. Tests with Vitest.
- Privacy: never put the owner's name or product names into a web search or request.
