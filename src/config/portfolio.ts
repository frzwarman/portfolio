import type { ArchiveEntry, ProjectSummary } from "./project-types";

// Absolute base for Open Graph, sitemap, and JSON-LD; set NEXT_PUBLIC_SITE_URL on the host.
export const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://portfolio-3d-pi-wine.vercel.app").replace(/\/$/, "");

export const owner = {
  name: "Muhamad Fariz Warman",
  title: "Front-end engineer",
  subtitle: "web & motion",
  city: "Jakarta",
  country: "Indonesia",
  statement: "I build the software that replaces the paperwork.",
} as const;

export const skills = [
  "TypeScript",
  "React",
  "Next.js",
  "Astro",
  "TanStack Router and Query",
  "Tailwind CSS",
  "Supabase and Postgres row-level security",
  "Dexie and IndexedDB",
  "Workbox and PWAs",
  "Cloudflare Workers",
  "PixiJS, WebGL2 and GLSL",
  "Zod",
];

export const projects: readonly ProjectSummary[] = [
  {
    slug: "takar",
    name: "Takar",
    formerly: "Meja",
    type: "Local-first restaurant system",
    line: "Runs the till, the kitchen tickets and the stock ledger for one cafe or restaurant, for its cashier, kitchen crew and managers.",
    facts: [
      "Till, station tickets and stock ledger in one",
      "Writes to the device first, syncs later",
      "A retry never becomes a second order",
    ],
    description:
      "One cafe or restaurant on one tablet: the cashier till, kitchen and bar tickets, and a recipe-level stock ledger. It is built to write work to the device first and sync later, so a dead connection is a delay, not a stopped queue.",
    paper: { kind: "chit", name: "Kitchen order ticket", note: "Its paper is the kitchen order ticket, a fair pairing because Takar renders its own kitchen tickets, marks a reprint SALINAN (copy) and flags new lines [BARU] (new), built so that nothing is cooked twice." },
    stack: ["React", "TypeScript", "TanStack Router", "Dexie", "Supabase", "Workbox", "Cloudflare Workers"],
    href: "https://possum.farizz-a.workers.dev/",
    repository: "https://github.com/frzwarman/possum",
    image: "/laptop/wide/takar.webp",
    clip: { src: "/media/takar/station", label: "Takar's kitchen station in the demo: a ticket for two dishes, the screen switched from light to dark, and the ticket marked ready." },
    caseStudy: true,
  },
  {
    slug: "arus",
    name: "Arus",
    type: "Private household finance",
    line: "Records an Indonesian household's cash, bank and e-wallet money together on the phone, and shows where it goes.",
    facts: [
      "Whole rupiah, dates in Jakarta time",
      "Owner, editor and viewer roles enforced in Postgres",
      "Balances derived from every transaction, never stored",
    ],
    description:
      "An invite-only finance workspace for tracking cash, bank, and e-wallet accounts, budgets, and reports, where Postgres row-level security is the entire backend.",
    paper: { kind: "ledger", name: "Family cash book", note: "Its paper is the cash book, which fits because Arus follows the same arithmetic of an opening balance plus money in and minus money out, though it holds one balance per account and has no running balance column." },
    stack: ["React", "TypeScript", "TanStack Router", "TanStack Query", "Supabase", "Recharts", "Cloudflare Workers"],
    href: "https://arus-finance.farizz-a.workers.dev/",
    repository: "https://github.com/frzwarman/arus-finance",
    image: "/laptop/wide/arus.webp",
    caseStudy: true,
  },
  {
    slug: "siteos",
    name: "SiteOS",
    type: "Headless CMS and visual site builder",
    line: "Lets small-business owners compose and publish their own websites from typed sections, without touching CSS.",
    facts: [
      "24 section types with 67 layout variants",
      "Preview renders the same Astro components as public pages",
      "Each publish writes a numbered, immutable version",
    ],
    description:
      "A website operating system for small businesses: owners compose pages from structured sections in a live Astro preview and publish immutable versions to a fast static site, editing intent instead of CSS.",
    paper: { kind: "banner", name: "Shop banner and price list", note: "A printed banner and price list are a fair pairing: the Menu section lays out ruled categories, dotted leaders and right-aligned prices, and the Hero and Announcement bar sections do a banner's job." },
    stack: ["React", "Astro", "TypeScript", "Zod", "Supabase", "Cloudflare", "Turborepo"],
    href: "https://siteos-studio.farizz-a.workers.dev/",
    repository: "https://github.com/frzwarman/busyness-cms",
    image: "/laptop/wide/siteos.webp",
    caseStudy: true,
  },
  {
    slug: "pixy",
    name: "Pixy",
    type: "In-browser photo editor",
    line: "Edits personal photos on the GPU, right in the browser, with no account and no upload.",
    facts: [
      "Photos are edited on the device, never uploaded",
      "39 built-in looks, no third-party LUT files",
      "Original file stored once; edits saved as settings",
    ],
    description:
      "A free, private, offline-capable photo editor with a GPU pipeline on PixiJS and WebGL2: non-destructive edits, film looks, and tiled full-resolution export, with photos never leaving the device.",
    paper: { kind: "envelope", name: "Photo-lab order envelope", note: "A photo lab's order envelope fits because Pixy is built to keep the original like a negative, saves the edit as processing instructions, and renders the print on export." },
    stack: ["React", "TypeScript", "PixiJS", "WebGL2", "GLSL", "Dexie", "PWA"],
    href: "https://pixys.farizz-a.workers.dev/",
    repository: "https://github.com/frzwarman/pixy",
    image: "/laptop/wide/pixy.webp",
    clip: { src: "/media/pixy/looks", label: "Pixy in the browser: the sample photo opened, film looks tried one after another, and the look's intensity turned down." },
    caseStudy: true,
  },
];

export const archive: readonly ArchiveEntry[] = [
  {
    name: "3D Soda Can",
    note: "A follow-along of Prismic's Fizzi course, re-skinned.",
    href: "https://3d-soda-can-gilt.vercel.app/",
    repository: "https://github.com/frzwarman/sodacan-cms",
  },
  {
    name: "Pokédex",
    note: "A take-home exercise: search, filter and compare with GraphQL.",
    href: "https://pensieve-test-two.vercel.app/",
    repository: "https://github.com/frzwarman/pensieve-test",
  },
  // the four below come from their repositories' READMEs and package.json files
  {
    name: "Orbit",
    note: "An AI coworker in the browser: streaming chat, saved conversations and a 3D office.",
    href: "https://orbit-ai-virid-three.vercel.app",
    repository: "https://github.com/frzwarman/orbit-AI",
  },
  {
    name: "Atlas",
    note: "A cinematic travel front end: an interactive globe, destination stories and a journey inquiry.",
    repository: "https://github.com/frzwarman/atlas",
  },
  {
    name: "Forma Attendance",
    note: "An event guest book and e-vote for attendees' own phones, on Expo for the web with Supabase.",
    repository: "https://github.com/frzwarman/forma-attendance",
  },
  {
    name: "React Kit",
    note: "A React component library with Storybook in an Nx workspace, made for K3MART's UI.",
    repository: "https://github.com/frzwarman/react-kit",
  },
];

export const experience = [
  {
    company: "Pensieve",
    role: "Front End Engineer",
    period: "Mar 2026 - Present",
    place: "South Jakarta",
  },
  {
    company: "K3MART",
    role: "Frontend Developer",
    period: "Nov 2024 - Mar 2026",
    place: "Tangerang",
  },
  {
    company: "DMS",
    role: "Intern Fullstack Developer",
    period: "Oct 2024",
    place: "Jakarta",
  },
] as const;

export const education = [
  { school: "Purwadhika", program: "Full-Stack Web Development" },
  { school: "University of Al Azhar Indonesia", program: "International Relations" },
] as const;

export const contacts = [
  { label: "Email Fariz", value: "Email", href: "mailto:farizwarman@gmail.com" },
  { label: "GitHub", value: "GitHub", href: "https://github.com/frzwarman" },
  {
    label: "LinkedIn",
    value: "LinkedIn",
    href: "https://www.linkedin.com/in/frzwarman/",
  },
  {
    label: "WhatsApp",
    value: "WhatsApp",
    href: "https://wa.me/+6281298606155?text=Hello%20Fariz,%20I%20am%20interested%20in%20your%20services",
  },
] as const;
