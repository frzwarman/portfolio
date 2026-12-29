import type { ArchiveEntry, ProjectSummary } from "./project-types";

// Absolute base for Open Graph, sitemap, and JSON-LD; set NEXT_PUBLIC_SITE_URL on the host.
export const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://farizwarman.id").replace(/\/$/, "");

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
  "Expo and React Native Web",
  "Astro",
  "TanStack Router and Query",
  "Tailwind CSS",
  "Supabase and Postgres row-level security",
  "Dexie and IndexedDB",
  "Workbox and PWAs",
  "Cloudflare Workers",
  "PixiJS, WebGL2 and GLSL",
  "GSAP and React Three Fiber",
  "Zod",
];

/** The showcase: the four the film stops at, in its order. */
export const projects: readonly ProjectSummary[] = [
  // the figures of real use are counted from the two events' own data: see FORMA_IN_USE in case-studies.ts
  {
    slug: "forma",
    name: "Forma",
    type: "Event check-in and guest management",
    lead: "404 guests. All found.",
    line: "Two government events in Indonesia: check-in, rooms, flights, prize draws.",
    facts: [
      "2,000 check-ins, no app to install",
      "Organizers edit the form without code",
      "Fits conferences, classes, staff attendance",
    ],
    stack: ["React Native Web", "Expo Router", "TypeScript", "TanStack Query", "Supabase", "Google Apps Script", "Cloudflare Workers"],
    // the showcase: the app with an invented event. The guest book of the real events is not linked
    href: "https://forma.farizwarman.id/",
    repository: "https://github.com/frzwarman/forma-attendance/tree/showcase",
    clip: { src: "/media/forma/checkin", label: "Forma's check-in list on a local build with invented guests: new names arrive at the top, and the count goes from 96 to 104." },
    caseStudy: true,
  },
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
    stack: ["React", "TypeScript", "TanStack Router", "Dexie", "Supabase", "Workbox", "Cloudflare Workers"],
    href: "https://takar.farizwarman.id/",
    repository: "https://github.com/frzwarman/possum",
    clip: { src: "/media/takar/ready", label: "Takar's kitchen station in the demo: a ticket for two dishes is marked ready, then taken back." },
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
    stack: ["React", "TypeScript", "TanStack Router", "TanStack Query", "Supabase", "Recharts", "Cloudflare Workers"],
    href: "https://arus.farizwarman.id/",
    repository: "https://github.com/frzwarman/arus-finance",
    clip: { src: "/media/arus/river", label: "Arus with its sample household: the money of January, February and March runs from one river into bills, transport, groceries and what is kept, then the household's home page opens." },
    caseStudy: true,
  },
  // one page, so it has no case study. Its facts are from its source: src/components/motion/SmoothScroll.tsx,
  // src/sections/Globe.tsx and the reduced-motion branches of its sections. Its links lead to the default layout, the branch
  // showcase; nforjelajah.com is a client site on a branch of its own and is not linked. Built solo: all its commits are the owner's
  {
    slug: "atlas",
    name: "Atlas",
    type: "Travel landing page",
    lead: "A landing page. Literally.",
    line: "For travel agencies: a flight told by scrolling, six destinations on a globe you can turn, and a form that makes a boarding pass.",
    facts: [
      "One clock drives the smooth scroll and every scroll scene",
      "The globe stops drawing off screen and in a hidden tab",
      "Reduced motion swaps the flight for a still opening",
    ],
    stack: ["React", "TypeScript", "GSAP", "Three.js"],
    href: "https://atlas.farizwarman.id/",
    repository: "https://github.com/frzwarman/atlas/tree/showcase",
    clip: { src: "/media/atlas/flight", label: "Atlas, scrolled: from a mountain in a plane's window up to the whole Earth, down to Japan and Indonesia, over the last of its six places and back out to all of them on the globe." },
    credit: [
      "Earth texture: ",
      { label: "Solar System Scope / INOVE", href: "https://www.solarsystemscope.com/textures/" },
      ", ",
      { label: "CC BY 4.0", href: "https://creativecommons.org/licenses/by/4.0/" },
      ", modified. Photos: Unsplash.",
    ],
    caseStudy: false,
  },
];

/** Two more products with a case study each. Their prints open the wall of Earlier work. */
export const earlier: readonly ProjectSummary[] = [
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
    stack: ["React", "Astro", "TypeScript", "Zod", "Supabase", "Cloudflare", "Turborepo"],
    href: "https://siteos.farizwarman.id/",
    repository: "https://github.com/frzwarman/busyness-cms",
    clip: { src: "/media/siteos/door", label: "SiteOS's first page: a website for a cafe, a barbershop, a photographer and a hotel, each drawn whole as its name is picked." },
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
    stack: ["React", "TypeScript", "PixiJS", "WebGL2", "GLSL", "Dexie", "PWA"],
    href: "https://pixy.farizwarman.id/",
    repository: "https://github.com/frzwarman/pixy",
    clip: { src: "/media/pixy/looks", label: "Pixy's first page: one photo in forty tiles, each in a look of its own; one look takes the whole photo, and a line drawn across it shows the original." },
    caseStudy: true,
  },
];

/** Every product with a page of its own, in the order one leads to the next. */
export const studies: readonly ProjectSummary[] = [...projects, ...earlier].filter((project) => project.caseStudy);

export const archive: readonly ArchiveEntry[] = [
  ...earlier.map(({ slug, name, line, href, repository, clip }) => {
    const cut = `/media/earlier/${slug}-${clip!.src.split("/").pop()}`;
    return { slug, name, note: line, href, repository, loop: { src: `${cut}.mp4`, poster: `${cut}.webp` } };
  }),
  {
    name: "3D Soda Can",
    note: "A follow-along of Prismic's Fizzi course, re-skinned.",
    href: "https://soda.farizwarman.id/",
    repository: "https://github.com/frzwarman/sodacan-cms",
    loop: { src: "/media/earlier/soda-cans.mp4", poster: "/media/earlier/soda-cans.webp" },
  },
  {
    name: "Pokédex",
    note: "A take-home exercise that became a game: name a Pokémon by its shadow, then search, filter and compare them all with GraphQL.",
    href: "https://pensieve-test-two.vercel.app/",
    repository: "https://github.com/frzwarman/pensieve-test",
    loop: { src: "/media/earlier/pokedex-shadow.mp4", poster: "/media/earlier/pokedex-shadow.webp" },
  },
  // the two below come from their repositories' READMEs and package.json files
  {
    name: "Orbit",
    note: "Two robot coworkers in a 3D office in space. Ask them about me, no account needed; an AI answers the rest once you sign in.",
    href: "https://orbit.farizwarman.id",
    repository: "https://github.com/frzwarman/orbit-AI",
    loop: { src: "/media/earlier/orbit-robots.mp4", poster: "/media/earlier/orbit-robots.webp" },
  },
  {
    name: "React Kit",
    note: "A team's React component library that I published on npm as universe-react-kit: form, data table and page builders, pickers and an admin layout, documented in Storybook.",
    href: "https://frzwarman.github.io/react-kit/",
    repository: "https://github.com/frzwarman/react-kit",
    loop: { src: "/media/earlier/react-kit.mp4", poster: "/media/earlier/react-kit.webp" },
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
    href: "https://wa.me/6281298606155?text=Hello%20Fariz,%20I%20saw%20your%20portfolio.",
  },
] as const;
