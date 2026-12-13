export type PaperKind = "chit" | "ledger" | "banner" | "envelope";

export type ProjectSummary = {
  slug: string;
  name: string;
  formerly?: string;
  type: string;
  /** One sentence that says what the product is and who uses it. */
  line: string;
  facts: readonly [string, string, string];
  description: string;
  /** The paper this product replaced. */
  paper: { kind: PaperKind; name: string; note: string };
  stack: readonly string[];
  href: string;
  repository?: string;
  /** A current frame of the product, as the home page's laptop shows it (1440 x 810). */
  image: string;
  /** A short screen recording in public/media: `${src}.av1.mp4`, `${src}.h264.mp4` and `${src}.jpg` (1280 x 800). */
  clip?: { src: string; label: string };
  caseStudy: boolean;
};

export type ArchiveEntry = { name: string; note: string; href?: string; repository?: string };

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
  positioning: string;
  role: readonly string[];
  status: string;
  overview: string;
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
