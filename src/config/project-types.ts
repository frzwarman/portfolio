export type ProjectSummary = {
  slug: string;
  name: string;
  formerly?: string;
  type: string;
  /** What the card says first, larger than its sentence. */
  lead?: string;
  /** One sentence that says what the product is and who uses it. */
  line: string;
  facts: readonly [string, string, string];
  stack: readonly string[];
  /** Where it runs. Forma's is its showcase, with an invented event; nothing here links to the guest book of the real ones. */
  href?: string;
  /** The live site shows a visitor nothing but its sign-in, and the links to it say so. */
  gated?: true;
  repository?: string;
  /**
   * A short screen recording in public/media: `${src}.av1.mp4`, `${src}.h264.mp4` and `${src}.jpg` (1280 x 800). A new cut
   * gets a new name, and its first frame goes into the laptop's window of that project (tools/glb-set-image.mjs).
   */
  clip?: { src: string; label: string };
  /** Whose work the recording shows besides the project's own, words and links in turn: the licence asks for it where the recording is. */
  credit?: readonly (string | { label: string; href: string })[];
  /** Whether it has a page of its own; without one its card and its window lead to the source. */
  caseStudy: boolean;
};

export type ArchiveEntry = {
  /** A product with a case study: its print leads there. */
  slug?: string;
  name: string;
  note: string;
  href?: string;
  /** As in ProjectSummary: the live site shows a visitor nothing but its sign-in. */
  gated?: true;
  /** What its link says when "Visit" does not fit. */
  verb?: string;
  repository?: string;
  /**
   * A few seconds of an old screen recording in public/media/earlier: an H.264 loop and its poster frame (2:1). The files
   * run at 60 frames a second, with repeated ones: next to a clip of 25, Chrome drew the whole page at 30 from then on.
   */
  loop?: { src: string; poster: string };
};

export type ArchitectureStep = {
  label: string;
  detail: string;
  branches?: readonly { label: string; detail: string; continues?: boolean }[];
};

export type ArchitectureFlow = {
  title: string;
  description: string;
  steps: readonly ArchitectureStep[];
};

export type ProjectCaseStudy = {
  slug: string;
  /** What the page says first, larger than its positioning. */
  opening?: string;
  positioning: string;
  role: readonly string[];
  status: string;
  overview: string;
  /** More recordings, in a section of their own: one of a phone (780 x 1688), the others like `clip`. */
  recordings?: { lead: string; phone: NonNullable<ProjectSummary["clip"]>; screens: readonly NonNullable<ProjectSummary["clip"]>[] };
  problem: string;
  constraints: readonly { title: string; description: string }[];
  architecture: readonly ArchitectureFlow[];
  hardProblem: { title: string; problem: string; solution: string; steps: readonly string[] };
  decisions: readonly { decision: string; why: string; tradeoff: string }[];
  failureStates: readonly { trigger: string; response: string }[];
  performance: readonly { strategy: string; detail: string }[];
  results: readonly string[];
  limitations: string;
  /** Source paths are relative to the linked project repository, never machine paths. */
  sources: readonly { label: string; path: string }[];
};
