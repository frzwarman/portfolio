import { existsSync, readFileSync } from "node:fs";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import ProjectPage, { generateMetadata, generateStaticParams } from "@/app/projects/[slug]/page";
import NotFound, { metadata as notFoundMetadata } from "@/app/not-found";
import sitemap from "@/app/sitemap";
import { Header } from "@/components/site/Header";
import { caseStudies } from "@/config/case-studies";
import { contacts, siteUrl, studies } from "@/config/portfolio";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  usePathname: () => "/projects/takar",
  useRouter: () => router,
}));

const sectionIds = ["overview", "problem", "constraints", "architecture", "hard-problem", "decisions", "failure-states", "performance", "result"];

describe.each(studies.map((project) => [project.slug, project] as const))("case study %s", (slug, project) => {
  it("renders one h1 with the product name and the nine sections, and a tenth where a study has more recordings", () => {
    const { container } = render(<ProjectPage params={{ slug }} />);
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0].textContent).toBe(project.name);
    const study = caseStudies.find((item) => item.slug === slug)!;
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Overview",
      ...(study.recordings ? ["Front row, backstage"] : []),
      "The problem",
      "Constraints",
      "Architecture",
      study.hardProblem.title,
      "Engineering decisions",
      "Failure states",
      "Performance",
      "What this enables",
    ]);
    for (const id of sectionIds) expect(container.querySelector(`main section#${id}`)).toBeInTheDocument();
  });

  it("marks what the product says in Indonesian, so that it is not read out as English", () => {
    const { container } = render(<ProjectPage params={{ slug }} />);
    const said = Array.from(container.querySelectorAll('main [lang="id"]'), (el) => el.textContent);
    expect(said).toHaveLength(slug === "forma" || slug === "takar" ? 5 : 0);
    if (slug === "takar") expect(said).toContain("3 belum tersinkron");
  });

  it("links at least three sources inside the product repository", () => {
    const { container } = render(<ProjectPage params={{ slug }} />);
    const sources = Array.from(container.querySelectorAll<HTMLAnchorElement>(".case-sources a"));
    expect(sources.length).toBeGreaterThanOrEqual(3);
    for (const link of sources) expect(link.getAttribute("href")!.startsWith(`${project.repository!.replace("/tree/", "/blob/")}/`)).toBe(true);
  });

  it("ends on the next study, in its own face, and an email link", () => {
    render(<ProjectPage params={{ slug }} />);
    const next = studies[(studies.indexOf(project) + 1) % studies.length];
    const ending = screen.getByRole("navigation", { name: "Case study" });
    const nextLink = within(ending).getByRole("link", { name: `Next case study ${next.name}` });
    expect(nextLink).toHaveAttribute("href", `/projects/${next.slug}`);
    // the ending is laid out as the next study opens: its colours, its face, and the name the lettering lands on
    const world = nextLink.closest<HTMLElement>("[data-case]")!;
    expect(world.dataset.case).toBe(next.slug);
    expect(world.style.getPropertyValue("--case-face")).toBe(`var(--f-${next.slug})`);
    expect(within(nextLink).getByText(next.name).style.getPropertyValue("view-transition-name")).toBe(`name-${next.slug}`);
    const mail = contacts.find((contact) => contact.href.startsWith("mailto:"))!.href;
    expect(within(ending).getByRole("link", { name: /^Email me / })).toHaveAttribute("href", mail);
  });

  it("sets the name in the product's face, shares its transition name, and shows the product above the fold", () => {
    const { container } = render(<ProjectPage params={{ slug }} />);
    expect((container.querySelector(".case-study") as HTMLElement).style.getPropertyValue("--case-face")).toBe(`var(--f-${slug})`);
    expect(screen.getByRole("heading", { level: 1 }).style.getPropertyValue("view-transition-name")).toBe(`name-${slug}`);
    expect(container.querySelector(".case-hero img")).toHaveAccessibleName(expect.stringMatching(new RegExp(`^${project.name} on the screen of an? `)));
    expect(container.querySelector(".case-caps")!.textContent).toMatch(/^[A-Z]{4,5}esc$/); // its word, a world of the film or not
  });

  it("ends on a band of its own tone: the name's first letter behind the result, for the eye only", () => {
    const { container } = render(<ProjectPage params={{ slug }} />);
    const result = container.querySelector<HTMLElement>("#result.case-band")!;
    const mark = result.querySelector(".case-mark")!;
    expect(mark.textContent).toBe(project.name[0]);
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(result.hasAttribute("data-light")).toBe(slug === "pixy"); // the light ground needs dark text
    container.querySelectorAll("pre").forEach((drawing) => expect(drawing.closest("[aria-hidden='true']")).not.toBeNull());
  });

  it("shares a picture of its own world", () => {
    const { openGraph, twitter } = generateMetadata({ params: { slug } });
    expect(openGraph!.images).toEqual([expect.objectContaining({ url: `/og/${slug}.jpg`, width: 1200, height: 630 })]);
    expect(twitter!.images).toEqual(openGraph!.images);
    expect(existsSync(`public/og/${slug}.jpg`)).toBe(true);
  });

  it("states known limits in the first person, beside the architecture, with no git forensics", () => {
    const { container } = render(<ProjectPage params={{ slug }} />);
    const limits = screen.getByRole("note", { name: "Known limits" });
    expect(limits.closest("section")).toHaveAttribute("id", "architecture");
    expect(limits.querySelector("p")!.textContent).toMatch(/\b(I|My)\b/);
    expect(container.textContent).not.toMatch(/co-author|commits|nothing in it shows/i);
  });

  it("marks every external link as leaving the site", () => {
    const { container } = render(<ProjectPage params={{ slug }} />);
    const external = Array.from(container.querySelectorAll<HTMLAnchorElement>('a[href^="http"]'));
    expect(external.length).toBeGreaterThan(0);
    for (const link of external) {
      expect(link.getAttribute("rel")).toContain("noreferrer");
      expect(link).toHaveAccessibleName(expect.stringContaining("(opens in a new tab)"));
    }
  });
});

describe("404", () => {
  it("is titled, says what happened and has the lost esc key as the way home", () => {
    expect(notFoundMetadata.title).toBe("Page not found");
    render(<NotFound />);
    expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
    expect(screen.getByRole("link", { name: /^esc ?, back to the home page$/ })).toHaveAttribute("href", "/");
    expect(screen.getByText(/The esc key got lost here too/)).toBeInTheDocument();
  });

  it("goes home on the visitor's own Escape, as the key comes up, and on no other key", () => {
    render(<NotFound />);
    const key = screen.getByRole("link", { name: /^esc/ });
    const press = (on: "keyDown" | "keyUp", name: string) => fireEvent[on](document.body, { key: name });
    press("keyDown", "a");
    press("keyUp", "a");
    press("keyUp", "Escape"); // let go here, but pressed somewhere else
    expect(router.push).not.toHaveBeenCalled();
    expect(press("keyDown", "Escape")).toBe(false); // taken, so the footer's key stays put
    expect(key).toHaveAttribute("data-down");
    press("keyUp", "Escape");
    expect(router.push).toHaveBeenCalledWith("/");
    expect(key).not.toHaveAttribute("data-down");
  });
});

describe("the section index", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lights the key of the section that is being read", () => {
    let tell: IntersectionObserverCallback;
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: IntersectionObserverCallback) { if (!tell) tell = callback; }
      observe() {}
      disconnect() {}
    });
    const { container } = render(<ProjectPage params={{ slug: "takar" }} />);
    const index = screen.getByRole("navigation", { name: "Case study sections" });
    const lit = () => within(index).queryAllByRole("link").filter((link) => link.hasAttribute("aria-current")).map((link) => link.textContent);
    const read = (id: string) => act(() => tell([{ isIntersecting: true, target: container.querySelector(`#${id}`)! } as unknown as IntersectionObserverEntry], {} as IntersectionObserver));
    read("constraints");
    expect(lit()).toEqual(["Constraints"]);
    read("decisions");
    expect(lit()).toEqual(["Engineering decisions"]);
  });

  // on a phone it is one row that scrolls sideways, and Tab left the last keys half off the screen
  it("brings the key that has the keyboard's focus to the middle of the row", () => {
    render(<ProjectPage params={{ slug: "takar" }} />);
    const index = screen.getByRole("navigation", { name: "Case study sections" });
    const last = within(index).getByRole("link", { name: "What this enables" });
    Object.defineProperties(index, { clientWidth: { value: 390 } });
    Object.defineProperties(last, { offsetLeft: { value: 900 }, offsetWidth: { value: 158 } });
    act(() => last.focus());
    expect(index.scrollLeft).toBe(900 - (390 - 158) / 2);
  });
});

describe("Forma case study", () => {
  const page = () => render(<ProjectPage params={{ slug: "forma" }} />).container;
  afterEach(() => void Reflect.deleteProperty(HTMLImageElement.prototype, "decode")); // jsdom has none

  it("says the approved line first, then what Forma is and for whom, to search engines too", () => {
    const words = page().querySelector(".case-hero__text")!;
    const said = Array.from(words.querySelectorAll(".case-opening, .case-positioning")).map((line) => line.textContent);
    expect(said[0]).toBe("404 guests. All found.");
    expect(said[1]).toMatch(/^Check-in and guest management on the web, used at two government events in Indonesia, in November and December 2026\.$/);
    expect(generateMetadata({ params: { slug: "forma" } }).description).toBe(said.join(" "));
  });

  it("opens with the check-in and where else it fits, and leaves the vote to a decision further down", () => {
    const container = page();
    const overview = container.querySelector("#overview")!.textContent!;
    expect(overview).not.toContain("vote");
    for (const told of ["conference", "training course", "staff attendance"]) expect(overview).toContain(told);
    expect(container.textContent).toContain("used at events only"); // staff attendance is what it could do, not what it did
    for (const told of ["13:22", "16:10", "108 phones, 54 of them within one minute", "55 to 53"]) expect(container.textContent).toContain(told);
    expect(container.textContent!.match(/not an election/g)).toHaveLength(1);
  });

  it("shows the guest's phone and the organizers' screens, and only Forma does", () => {
    const { recordings } = caseStudies.find((study) => study.slug === "forma")!;
    const videos = Array.from(page().querySelectorAll<HTMLVideoElement>("#recordings video"));
    const clips = [recordings!.phone, ...recordings!.screens];
    expect(videos.map((video) => video.getAttribute("aria-label"))).toEqual(clips.map((clip) => clip.label));
    expect(videos.map((video) => [video.width, video.height].join("x"))).toEqual(["780x1688", "1280x800", "1280x800", "1280x800"]);
    for (const { src } of clips) for (const end of [".jpg", ".av1.mp4", ".h264.mp4"]) expect(existsSync(`public${src}${end}`)).toBe(true);
    expect(recordings!.phone.label).toMatch(/invented/);
    // each caption is the video's name already: heard once
    for (const video of videos) expect(video.closest("figure")!.querySelector("figcaption")).toHaveAttribute("aria-hidden", "true");
    expect(within(screen.getByRole("navigation", { name: "Case study sections" })).getByRole("link", { name: "Recordings" })).toHaveAttribute("href", "#recordings");
    expect(caseStudies.filter((study) => study.recordings).map((study) => study.slug)).toEqual(["forma"]);
  });

  it("asks for the recordings' stills once the page's first picture is there: on a slow line it had to share with all of them", async () => {
    let arrive!: () => void;
    const there = new Promise<void>((done) => (arrive = done));
    const decode = (HTMLImageElement.prototype.decode = vi.fn(() => there));
    const main = page();
    const stills = () => Array.from(main.querySelectorAll(".case-clip"), (clip) => [clip.querySelector("video")!.getAttribute("poster"), clip.querySelector("img")?.getAttribute("src")]);
    expect(new Set(decode.mock.contexts)).toEqual(new Set([main.querySelector(".world__still img")]));
    expect(stills()).toEqual(Array(5).fill([null, undefined]));
    await act(async () => arrive());
    expect(stills()).toEqual(["guest", "draw", "report", "results", "checkin"].map((name) => [`/media/forma/${name}.jpg`, `/media/forma/${name}.jpg`]));
  });

  it("makes room for as many rows of the audience as it draws", () => {
    const [, rows] = /--case-crowd-rows:\s*(\d+)/.exec(readFileSync("src/styles/tokens.css", "utf8"))!;
    expect(page().querySelector(".case-crowd pre")!.textContent!.split("\n")).toHaveLength(Number(rows));
  });

  it("links to the showcase and its source, never to the guest book of the real events", () => {
    const links = Array.from(page().querySelectorAll<HTMLAnchorElement>(".case-hero__links a"));
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["https://forma.farizwarman.id/", "https://github.com/frzwarman/forma-attendance/tree/showcase"]);
    expect(links[0]).toHaveClass("case-pill");
    const sources = Array.from(page().querySelectorAll<HTMLAnchorElement>(".case-sources a"), (link) => link.href);
    expect(sources.length).toBeGreaterThan(0);
    for (const href of sources) expect(href).toMatch(/^https:\/\/github\.com\/frzwarman\/forma-attendance\/blob\/showcase\/[^/]/);
  });
});

describe("Takar case study", () => {
  it("renders the earlier name and the way back inside main", () => {
    const { container } = render(<><Header /><ProjectPage params={{ slug: "takar" }} /></>);
    expect(screen.getByText("Earlier name: Meja")).toBeInTheDocument();
    expect(container.querySelector("main#main")).toBeInTheDocument();
    const closing = screen.getByRole("navigation", { name: "Case study" });
    expect(closing.closest("main")).not.toBeNull();
    expect(within(closing).getByRole("link", { name: "Next case study Arus" })).toHaveAttribute("href", "/projects/arus");
    expect(screen.getAllByRole("link", { name: "Work" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Work" })).toHaveAttribute("href", "/#work");
    expect(screen.getByRole("link", { name: "Back to Takar on the home page" })).toHaveAttribute("href", "/#takar");
    expect(screen.getByText("Case study / Takar")).toBeInTheDocument();
    expect(screen.queryByText(/landmark|city/i)).not.toBeInTheDocument();
  });

  it("keeps architecture stages in reading order behind native disclosures", async () => {
    const user = userEvent.setup();
    render(<ProjectPage params={{ slug: "takar" }} />);
    const flow = screen.getByRole("list", { name: "From a tap on the till to the server ledger flow" });
    expect(flow.children).toHaveLength(7);
    expect(within(flow.children[0] as HTMLElement).getByText("Screens read the device")).toBeInTheDocument();
    const stage = screen.getByText("Record and outbox commit together");
    expect(stage.closest("details")).not.toHaveAttribute("open");
    await user.click(stage);
    expect(stage.closest("details")).toHaveAttribute("open");
  });

  it("plays the kitchen recording in the hard-problem section", () => {
    const { container } = render(<ProjectPage params={{ slug: "takar" }} />);
    const video = container.querySelector("#hard-problem video")!;
    const { clip } = studies.find((p) => p.slug === "takar")!;
    expect(video).toHaveAttribute("poster", `${clip!.src}.jpg`);
    expect(video).not.toHaveAttribute("autoplay");
    expect((video as HTMLVideoElement).muted).toBe(true);
    expect(video).toHaveAccessibleName(clip!.label);
  });

  it("plays the recording while it is in view, and leaves it paused if the visitor paused it", () => {
    const seen = new Map<Element, (isIntersecting: boolean) => void>();
    vi.stubGlobal("IntersectionObserver", class {
      constructor(private cb: (entries: object[]) => void) {}
      observe(el: Element) { seen.set(el, (isIntersecting) => this.cb([{ isIntersecting, target: el }])); }
      disconnect() {}
    });
    const { container } = render(<ProjectPage params={{ slug: "takar" }} />);
    const video = container.querySelector<HTMLVideoElement>("#hard-problem video")!;
    // jsdom plays nothing: a player that keeps the two facts the component asks for
    let paused = true;
    Object.defineProperty(video, "paused", { get: () => paused });
    const play = (video.play = vi.fn(async () => { paused = false; video.currentTime = 2; }));
    video.pause = () => { paused = true; };
    const look = (at: boolean) => act(() => seen.get(video)!(at));
    look(false); // where the page starts
    look(true);
    look(false);
    look(true);
    expect(play).toHaveBeenCalledTimes(2);
    video.pause(); // the visitor's own
    look(false);
    look(true);
    expect(play).toHaveBeenCalledTimes(2);
    video.play(); // and theirs again
    look(false);
    look(true);
    expect(play).toHaveBeenCalledTimes(4);
    vi.unstubAllGlobals();
  });

  it("labels each section-index link as its heading reads", () => {
    render(<ProjectPage params={{ slug: "takar" }} />);
    const index = screen.getByRole("navigation", { name: "Case study sections" });
    expect(within(index).getByRole("link", { name: "What this enables" })).toHaveAttribute("href", "#result");
  });

  it("points every section-index link at an existing target", () => {
    const { container } = render(<ProjectPage params={{ slug: "takar" }} />);
    const index = screen.getByRole("navigation", { name: "Case study sections" });
    for (const link of within(index).getAllByRole("link")) {
      expect(container.querySelector(link.getAttribute("href")!)).toBeInTheDocument();
    }
  });

  it("publishes the five products in order", () => {
    expect(generateStaticParams()).toEqual([{ slug: "forma" }, { slug: "takar" }, { slug: "arus" }, { slug: "siteos" }, { slug: "pixy" }]);
  });

  it("titles the page with the product name and type, no dash", () => {
    expect(generateMetadata({ params: { slug: "takar" } }).title).toBe("Takar: Local-first restaurant system");
  });

  it.each(["atlas", "meja", "unknown-project", "constructor"])("returns not-found for unpublished slug %s", (slug) => {
    expect(() => ProjectPage({ params: { slug } })).toThrow("NEXT_NOT_FOUND");
    expect(generateMetadata({ params: { slug } }).robots).toEqual({ index: false });
  });

  it("sets the canonical URL and lists the five case studies, not Meja or Atlas, in the sitemap", () => {
    expect(generateMetadata({ params: { slug: "takar" } }).alternates?.canonical).toBe(`${siteUrl}/projects/takar`);
    const urls = sitemap().map(({ url }) => url);
    expect(urls).toEqual([siteUrl, `${siteUrl}/lab`, ...["forma", "takar", "arus", "siteos", "pixy"].map((slug) => `${siteUrl}/projects/${slug}`)]);
  });
});
