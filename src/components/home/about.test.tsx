import { readFileSync } from "node:fs";
import path from "node:path";
import { act, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { caseStudies } from "@/config/case-studies";
import { archive, education, experience, owner, skills, studies } from "@/config/portfolio";
import { CHORD, tellFilm, type ChordEvent } from "@/laptop/film";
import { ROOM, WORLDS } from "@/laptop/worlds";
import { PLAYER } from "@/sound/score";
import { SoundKey } from "@/sound/SoundKey";
import { About } from "./About";
import { backFrame, SPOTS, swivelFrame } from "./AboutDeskLayer";
import { TALK } from "./AboutTalk";

vi.mock("@/sound/engine", () => ({ createSound: () => ({ start() {}, stop() {}, set() {}, chord() {}, level: () => 0 }), mixAt: () => ({}) }));

configure({ asyncUtilTimeout: 5000 }); // the layer comes in on demand

function setReducedMotion(reduce: boolean) {
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({ matches: reduce && query.includes("reduce"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList,
  );
}

/** Frames that decode: jsdom has no image decoding or canvas, so the turn would otherwise have nothing to show. */
let contextSpy: { mockRestore(): void } | undefined;
/** The numbers of the frames drawn, in order. */
let drawn: number[] = [];
function stubFrames() {
  drawn = [];
  vi.stubGlobal("createImageBitmap", async (img: HTMLImageElement) => ({ width: 1440, height: 810, no: Number(/(\d\d)\.webp/.exec(img.src)?.[1]), close() {} }));
  Object.defineProperty(HTMLImageElement.prototype, "decode", { configurable: true, value: () => Promise.resolve() });
  contextSpy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({ drawImage: (f: { no: number }) => drawn.push(f.no) })) as never);
}

beforeEach(() => {
  // jsdom plays no films
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue();
});
afterEach(() => {
  vi.unstubAllGlobals();
  contextSpy?.mockRestore();
  contextSpy = undefined;
  delete (HTMLImageElement.prototype as Partial<HTMLImageElement>).decode;
  setReducedMotion(false);
  sessionStorage.clear();
  tellFilm(null);
});

/** The scene with its layer in: they are at work, seen from behind. */
async function renderRoom() {
  stubFrames();
  const user = userEvent.setup();
  const view = render(<About />);
  await screen.findByRole("list", { name: "Things in the room" });
  return { user, ...view };
}
const box = () => screen.findByRole("group", { name: "Fariz" });
const says = () => document.querySelector("[aria-live] .sr-only")!.textContent;
const reply = (name: string | RegExp) => screen.getByRole("button", { name });
/** A thing by its two names; the test library puts a space before the comma that only screen readers get. */
const called = (object: string, title: string) => new RegExp(`^${object} ?, ${title}$`);
const thing = (id: string) => document.querySelector<HTMLElement>(`[data-spot="${id}"]`)!;
const person = () => document.querySelector<HTMLElement>("[data-about-scene] button")!;
/** Whether they sit turned to the visitor. */
const turned = () => person().parentElement!.hasAttribute("data-front");

/** The scene once the visitor has said hi and they have turned round. */
async function meet() {
  const room = await renderRoom();
  await room.user.click(reply("Say hi"));
  await waitFor(() => expect(turned()).toBe(true));
  return room;
}

describe("About from the server", () => {
  const html = renderToStaticMarkup(<About />);
  it("serves the film's last picture first in its scene, the title and the lead, and nothing to press", () => {
    document.body.innerHTML = html;
    const scene = document.querySelector("[data-about-scene]")!;
    expect(scene.firstElementChild).toBe(scene.querySelector("img"));
    expect(scene.querySelector("img")).toHaveAttribute("src", ROOM.src);
    expect(html).toContain(`${owner.title} in ${owner.city}`);
    expect(html).not.toMatch(/<button|<canvas|<video/);
    document.body.innerHTML = "";
  });
  it("tells visitors without JavaScript the work, the study, the tools and the way to write", () => {
    const calm = /<noscript>(.*)<\/noscript>/.exec(html)![1];
    for (const { company } of experience) expect(calm).toContain(company);
    for (const { school } of education) expect(calm).toContain(school);
    expect(calm).toContain(skills[0]);
    expect(calm).toContain('href="mailto:');
  });
});

describe("the hand-over from the film", () => {
  const frame = (p: number) => act(() => tellFilm({ p, v: p, mode: "live", tall: false }));
  const waiting = () => document.getElementById("about")!.hasAttribute("data-waiting");

  it("keeps the section unseen while the print stands in for it, and shows it in the very frame the film ends", () => {
    render(<About />);
    expect(waiting()).toBe(false); // no film (the flow layout): nothing to wait for
    frame(0.4);
    expect(waiting()).toBe(true);
    frame(0.999);
    expect(waiting()).toBe(true);
    frame(1);
    expect(waiting()).toBe(false);
    frame(1 - 1 / 5040); // a page that rests one pixel short of the end, on a small phone: Safari rounds a scroll down
    expect(waiting()).toBe(false);
    frame(0.99);
    expect(waiting()).toBe(true);
  });

  it("does not stay hidden when a resize takes the film away", () => {
    render(<About />);
    frame(0.5);
    act(() => tellFilm(null));
    fireEvent(window, new Event("resize"));
    expect(waiting()).toBe(false);
  });

  it("brings the page to where the room shows when one of its controls takes the focus, but not when a window only gives it back", async () => {
    const pin = document.body.appendChild(document.createElement("div"));
    pin.setAttribute("data-laptop-pin", "");
    pin.style.setProperty("--laptop-layout", "wide");
    await renderRoom();
    const about = document.getElementById("about")!;
    const go = (about.scrollIntoView = vi.fn());
    const top = vi.spyOn(about, "getBoundingClientRect").mockReturnValue({ top: 40 } as DOMRect); // still in the film
    act(() => thing("window").focus());
    expect(go.mock.calls).toEqual([[{ behavior: "instant" }]]);
    fireEvent.focusOut(thing("window")); // the window goes to the back: it stays the document's active element
    fireEvent.focusIn(thing("window"));
    expect(go).toHaveBeenCalledTimes(1);
    act(() => thing("speaker").focus());
    expect(go).toHaveBeenCalledTimes(2);
    top.mockReturnValue({ top: 0 } as DOMRect); // the room shows
    act(() => thing("window").focus());
    pin.style.setProperty("--laptop-layout", "flow"); // or there is no film to wait for
    top.mockReturnValue({ top: 40 } as DOMRect);
    act(() => thing("speaker").focus());
    expect(go).toHaveBeenCalledTimes(2);
    pin.remove();
  });

  it("puts them back to work once the room has faded, keeps the talk, and turns them round again when the visitor is back", async () => {
    const { user } = await renderRoom();
    frame(1);
    await user.click(reply("Say hi"));
    await waitFor(() => expect(turned()).toBe(true));
    frame(0.99);
    expect(turned()).toBe(true); // while it fades nothing changes
    expect(says()).toBe(TALK.hello.say);
    await waitFor(() => expect(turned()).toBe(false));
    expect(says()).toBe(TALK.hello.say);
    expect(drawn.at(-1)).toBe(0); // as on the film's print
    expect(document.querySelector("#about-panel [aria-live]")).toHaveAttribute("aria-live", "off"); // nobody is there: not a word over the film
    frame(1);
    await waitFor(() => expect(turned()).toBe(true)); // no second hi
    expect(says()).toBe(TALK.hello.say);
    expect(drawn.at(-1)).toBeGreaterThan(0);
    expect(document.querySelector("#about-panel [aria-live]")).toHaveAttribute("aria-live", "polite");
  });

  it("leaves them at work for a visitor who comes back after a goodbye", async () => {
    const { user } = await renderRoom();
    frame(1);
    await user.click(reply("Say hi"));
    await waitFor(() => expect(turned()).toBe(true));
    await user.click(reply("Bye"));
    await waitFor(() => expect(turned()).toBe(false));
    frame(0.9);
    await act(() => new Promise((r) => setTimeout(r, 100)));
    frame(1);
    await act(() => new Promise((r) => setTimeout(r, 200)));
    expect(turned()).toBe(false);
    expect(says()).toBe(TALK.bye.say);
  });

  it("leaves them at work when the picture of a hi comes in after the visitor has gone", async () => {
    stubFrames();
    let arrive = () => {};
    const late = new Promise<void>((r) => (arrive = r));
    Object.defineProperty(HTMLImageElement.prototype, "decode", {
      configurable: true,
      value(this: HTMLImageElement) {
        return this.src.includes("-00.") ? Promise.resolve() : late;
      },
    });
    const user = userEvent.setup();
    render(<About />);
    await screen.findByRole("list", { name: "Things in the room" });
    frame(1);
    await user.click(reply("Say hi"));
    frame(0.9);
    await act(() => new Promise((r) => setTimeout(r, 100))); // the room has faded
    arrive();
    await act(() => new Promise((r) => setTimeout(r, 100)));
    expect(drawn.at(-1)).toBe(0);
  });

  it("hides by opacity only, so that the keyboard still finds it", () => {
    const css = readFileSync(path.join(__dirname, "About.module.css"), "utf8");
    const rule = /\.about\[data-waiting\] \{([^}]*)\}/.exec(css)![1];
    expect(rule).toContain("opacity: 0;");
    expect(rule).toContain("pointer-events: none;");
    expect(rule).not.toMatch(/visibility|display/);
  });

  it("keeps the room of what comes late, so nothing further down the page moves as it arrives", () => {
    render(<About />);
    expect(document.getElementById("about-panel")!.matches(":empty")).toBe(true);
    const css = readFileSync(path.join(__dirname, "About.module.css"), "utf8");
    expect(css.match(/\.panel:empty \{\s*min-height: (var|calc)/g)).toHaveLength(2);
    expect(css).not.toContain("(scripting: enabled)"); // Safari 16 knows no such condition, and the page jumped there
  });
});

describe("the talk", () => {
  it("finds them at work, seen from behind, and leaves them there until the visitor says hi", async () => {
    const { user } = await renderRoom();
    await act(() => new Promise((r) => setTimeout(r, 1500))); // longer than they ever took to notice somebody by themselves
    expect(turned()).toBe(false);
    expect(says()).toBe(TALK.desk.say);
    expect(document.body).toHaveFocus();
    expect(within(await box()).getAllByRole("button").map((b) => b.textContent)).toEqual(["1Say hi"]); // the one thing to say, and nobody to say bye to
    expect(document.getElementById("about")).not.toHaveAttribute("data-talking"); // on a phone the title's line stays till then
    expect(document.querySelector("#about-panel > div")).toHaveAttribute("data-over"); // the small box: the room is what is seen
    await user.click(reply("Say hi"));
    expect(says()).toBe(TALK.hello.say); // hello comes with the turn, not after it
    expect(says()).toContain(owner.statement);
    expect(await box()).toHaveFocus();
    await waitFor(() => expect(turned()).toBe(true));
    expect(document.getElementById("about")).toHaveAttribute("data-talking");
    expect(screen.getAllByRole("listitem").filter((li) => li.closest("[role=group]"))).toHaveLength(TALK.hello.ask.length + 1);
  });

  // on an iPhone SE the box is as tall as what is left under the room: going to its foot cut the head off as they turned round
  it.each([
    ["a tall phone, where both fit", 844, 0, 420, 0],
    ["a phone on which the foot of the box is below the screen", 667, 0, 420, 149],
    ["a small phone: the box's foot waits below, the head stays", 500, 0, 420, 171.5],
    ["a room scrolled half away: back up to the head", 844, -300, 120, -128.5],
  ])("on a hi shows them turning round: %s", async (_, high, top, talk, by) => {
    const { user } = await renderRoom();
    vi.stubGlobal("innerHeight", high);
    const go = vi.fn();
    vi.stubGlobal("scrollBy", go);
    const folded = () => document.getElementById("about")!.hasAttribute("data-talking"); // the title's line has made way: 95 px
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const at = this.parentElement?.dataset.aboutScene !== undefined ? [top, 490] : this.getAttribute("role") === "group" ? [talk + (folded() ? 0 : 95), 396] : [0, 0];
      return { top: at[0], height: at[1], bottom: at[0] + at[1] } as DOMRect;
    });
    await user.click(reply("Say hi"));
    if (by) expect(go).toHaveBeenCalledWith(expect.objectContaining({ top: by }));
    else expect(go).not.toHaveBeenCalled();
    // and on every other hi: after a goodbye the answer is another line
    await waitFor(() => expect(turned()).toBe(true));
    await user.click(reply(/Bye/));
    await waitFor(() => expect(turned()).toBe(false));
    go.mockClear();
    await user.click(reply("Say hi"));
    if (by) expect(go).toHaveBeenCalledWith(expect.objectContaining({ top: by }));
    else expect(go).not.toHaveBeenCalled();
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockRestore();
  });

  it("takes the 1 on its key, or a press on the figure, for a hi as well", async () => {
    const { unmount } = await renderRoom();
    const film = vi.fn();
    window.addEventListener("keydown", film);
    for (const key of ["2", "Escape"]) fireEvent.keyDown(document.body, { key }); // not on the screen: these are the film's
    expect(film).toHaveBeenCalledTimes(2);
    expect(says()).toBe(TALK.desk.say);
    fireEvent.keyDown(document.body, { key: "1" });
    expect(film).toHaveBeenCalledTimes(2);
    window.removeEventListener("keydown", film);
    await waitFor(() => expect(turned()).toBe(true));
    expect(says()).toBe(TALK.hello.say);
    unmount();
    const { user } = await renderRoom();
    expect(turned()).toBe(false);
    await user.click(person());
    await waitFor(() => expect(turned()).toBe(true));
    expect(says()).toBe(TALK.hello.say);
  });

  it("answers in one polite line, puts focus on the box, and dims what was asked", async () => {
    const { user } = await meet();
    await user.click(reply("What are you working on?"));
    expect(says()).toBe(TALK.now.say);
    expect(says()).toMatch(new RegExp(`${experience[0].role}.*${experience[0].company}.*${experience[0].place}`));
    expect(await box()).toHaveFocus();
    await user.click(reply("Something else"));
    expect(says()).toBe(TALK.more.say);
    expect(reply(/^What are you working on\? ?, asked before$/)).toBeInTheDocument();
    expect(document.querySelectorAll("[aria-live]")).toHaveLength(1);
  });

  it("keeps one name and one meaning for the figure's button, whichever way they face: the talk, never a goodbye", async () => {
    const { user } = await renderRoom();
    expect(person()).toHaveAccessibleName("Talk to Fariz");
    await user.click(reply("Say hi"));
    await waitFor(() => expect(turned()).toBe(true));
    act(() => person().focus());
    expect(person()).toHaveAccessibleName("Talk to Fariz");
    await user.keyboard("{Enter}");
    expect(says()).toBe(TALK.hello.say); // the line that stood there already, and the focus is in it now
    expect(await box()).toHaveFocus();
    await user.click(reply("What are you working on?"));
    await user.click(person());
    expect(says()).toBe(TALK.more.say);
    expect(await box()).toHaveFocus();
    expect(turned()).toBe(true);
  });

  it("takes the number keys for itself: they pick a reply, sound its chord and never reach the film's own", async () => {
    await meet();
    const film = vi.fn();
    const chord = vi.fn();
    window.addEventListener("keydown", film);
    window.addEventListener(CHORD, chord);
    fireEvent.keyDown(document.body, { key: "3" });
    expect(says()).toBe(TALK.shipped.say);
    fireEvent.keyDown(document.body, { key: "5" }); // the last of them
    expect(says()).toBe(TALK[studies[4].slug].say);
    expect(film).not.toHaveBeenCalled();
    expect(chord.mock.calls.map(([e]) => (e as CustomEvent).detail.n)).toEqual([3, 5]);
    fireEvent.keyDown(document.body, { key: "7" }); // not one of its keys
    fireEvent.keyDown(document.body, { key: "1", metaKey: true });
    expect(film).toHaveBeenCalledTimes(2);
    window.removeEventListener("keydown", film);
    window.removeEventListener(CHORD, chord);
  });

  it("ends with Escape: they turn back to work, and the way to talk again stays", async () => {
    const { user } = await meet();
    await user.keyboard("{Escape}");
    expect(says()).toBe(TALK.bye.say);
    await waitFor(() => expect(turned()).toBe(false));
    const film = vi.fn();
    window.addEventListener("keydown", film);
    fireEvent.keyDown(document.body, { key: "2" }); // the number keys are the film's again
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(film).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(document.body, { key: "1" }); // but for the one on the screen: "1 Say hi"
    expect(film).toHaveBeenCalledTimes(2);
    window.removeEventListener("keydown", film);
    expect(says()).toBe(TALK.more.say);
    await waitFor(() => expect(turned()).toBe(true));
    await user.keyboard("{Escape}");
    expect(reply("Say hi")).toBeInTheDocument(); // a hi is never one that was "asked before"
  });

  it("leaves its keys to the page once the section is not the one on the screen, though the focus is still in it", async () => {
    const seen = new Set<(entries: object[]) => void>();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private cb: (entries: object[]) => void) {}
        observe() {
          seen.add(this.cb);
          this.cb([{ isIntersecting: true, intersectionRatio: 1, intersectionRect: { height: 800 } }]);
        }
        disconnect() {
          seen.delete(this.cb);
        }
      },
    );
    const { user } = await meet();
    await user.click(reply("What are you working on?"));
    const film = vi.fn();
    window.addEventListener("keydown", film);
    act(() => seen.forEach((cb) => cb([{ isIntersecting: false, intersectionRatio: 0, intersectionRect: { height: 0 } }]))); // the picture has left the screen
    const about = vi.spyOn(document.getElementById("about")!, "getBoundingClientRect").mockReturnValue({ top: -2000, bottom: -900 } as DOMRect);
    for (const key of ["Escape", "1"]) fireEvent.keyDown(await box(), { key });
    expect(film).toHaveBeenCalledTimes(2);
    expect(says()).toBe(TALK.now.say);
    about.mockReturnValue({ top: -500, bottom: 700 } as DOMRect); // a phone: the talk stands under the picture
    fireEvent.keyDown(await box(), { key: "Escape" });
    expect(film).toHaveBeenCalledTimes(2);
    expect(says()).toBe(TALK.bye.say);
    window.removeEventListener("keydown", film);
  });

  it("leads to a thing in the room and back to the talk", async () => {
    const { user } = await meet();
    await user.click(reply("What are you working on?"));
    await user.click(reply("And before that?"));
    await user.click(reply("Look at the wall"));
    expect(screen.getByRole("dialog", { name: called("Certificates", "Work and study") })).toHaveFocus();
    expect(thing("certificates")).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(says()).toBe(TALK.before.say);
    expect(await box()).toHaveFocus();
  });

  it("talks all the same when the turn's pictures cannot load", async () => {
    const user = userEvent.setup();
    render(<About />);
    await box();
    await user.click(reply("Say hi"));
    expect(says()).toBe(TALK.hello.say);
    await user.click(reply("Are you available?"));
    expect(says()).toBe(TALK.free.say);
    expect(turned()).toBe(false); // and does not say that anybody turned
  });

  it("is all there under reduced motion, with no film", async () => {
    setReducedMotion(true);
    const { user } = await meet();
    expect(document.querySelector("video[src]")).toBeNull();
    await user.click(reply("Are you available?"));
    expect(screen.getByRole("link", { name: "Email me" })).toHaveAttribute("href", expect.stringMatching(/^mailto:/));
    expect(screen.getByRole("link", { name: "Other ways to reach me" })).toHaveAttribute("href", "#contact");
  });
});

describe("what they can say", () => {
  const lines = Object.entries(TALK);

  it("reaches every line from the desk, never runs dry and never asks for more than five keys", () => {
    const reached = ["desk", "more", "bye"]; // and the two keys at the box's foot
    for (let i = 0; i < reached.length; i++) {
      const at = reached[i];
      const { ask } = TALK[at];
      expect(ask.length, at).toBeGreaterThan(0);
      expect(ask.length, at).toBeLessThanOrEqual(5);
      expect(new Set(ask.map(([, to]) => to)).size, at).toBe(ask.length);
      for (const [, to] of ask) {
        expect(TALK[to], `${at} > ${to}`).toBeDefined();
        if (!reached.includes(to)) reached.push(to);
      }
    }
    expect(reached.sort()).toEqual(Object.keys(TALK).sort());
  });

  it("is short, and leads only to pages and things that exist", () => {
    for (const [at, { say, go = [] }] of lines) {
      expect(say.length, at).toBeLessThanOrEqual(150);
      for (const way of go) {
        if ("look" in way) expect(SPOTS.map((x) => x.id), at).toContain(way.look);
        else expect(way.href, at).toMatch(/^(mailto:|https:\/\/|#(contact|earlier)$|\/lab$|\/projects\/(forma|takar|arus|siteos|pixy)(#(limits-heading|hard-problem))?$)/);
      }
    }
    // the two places on a case study
    const study = readFileSync(path.join(process.cwd(), "src/components/projects/CaseStudy.tsx"), "utf8");
    for (const id of ["limits-heading", "hard-problem"]) expect(study).toContain(`id="${id}"`);
  });

  it("says what the config and the case studies say", () => {
    expect(studies).toHaveLength(5);
    expect(archive.filter((piece) => !piece.slug)).toHaveLength(4); // the smaller pieces beside SiteOS and Pixy
    for (const c of caseStudies) expect(c.role[0]).toMatch(/^Sole developer/);
    const withAgents = caseStudies.filter((c) => c.role.some((r) => /AI coding agents/.test(r))).map((c) => studies.find((p) => p.slug === c.slug)!.name);
    expect(TALK.ai.say).toContain(`${withAgents.slice(0, -1).join(", ")} and ${withAgents.at(-1)} were built with AI coding agents`);
    expect(TALK.free.say).toContain("freelance projects and full-time roles");
    expect(caseStudies.find((c) => c.slug === "takar")!.limitations).toContain("Printing is unconfirmed on hardware");
    for (const p of studies) expect(TALK[p.slug].say.toLowerCase()).toContain(p.line.toLowerCase());
    // the Lab's words, said by the screens and by the page's own line
    const lab = readFileSync(path.join(process.cwd(), "src/app/lab/page.tsx"), "utf8");
    for (const fact of ["begun in Blender", "295 primitives", "11 draw calls", "baked studio panorama", "no 3D library"]) expect(lab).toContain(fact);
  });
});

describe("the things in the room", () => {
  it("names each as a button, left to right across the picture", async () => {
    await renderRoom();
    const list = screen.getByRole("list", { name: "Things in the room" });
    expect(within(list).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Nightstand, Toolbox",
      "Frames, Case studies",
      "Speaker, How I build",
      "Screens, How this page is made",
      "Window, Where I am",
      "Certificates, Work and study",
      "Guitar, Strum it",
      "Pedals, Sound Off",
      "Lamp On",
    ]);
  });

  it("has pedals to step on: they are one more key for the page's sound", async () => {
    vi.stubGlobal("AudioContext", class { resume = async () => {}; suspend = async () => {}; close = async () => {}; });
    const { user } = await renderRoom();
    render(<SoundKey />);
    const [pedals, key] = [reply(called("Pedals", "Sound")), reply("Sound")];
    for (const on of ["true", "false"]) {
      await user.click(pedals);
      for (const button of [pedals, key]) expect(button).toHaveAttribute("aria-pressed", on);
    }
    expect(pedals).toHaveTextContent("Sound Off");
  });

  it("has a guitar to strum: the first touch switches the amplifier on, the next ones only play", async () => {
    vi.stubGlobal("AudioContext", class { resume = async () => {}; suspend = async () => {}; close = async () => {}; });
    const heard: string[] = []; // what each chord is played on: a guitar has strings, whatever number a project gets
    const hear = (e: Event) => void heard.push(PLAYER[WORLDS[(e as ChordEvent).detail.n - 1]]);
    window.addEventListener(CHORD, hear);
    const { user } = await renderRoom();
    const pedals = reply(called("Pedals", "Sound"));
    for (const strums of [["pick"], ["pick", "string"], ["pick", "string", "pick"]]) {
      await user.click(reply(called("Guitar", "Strum it")));
      await waitFor(() => expect(heard).toEqual(strums));
      expect(pedals).toHaveAttribute("aria-pressed", "true");
    }
    await user.click(pedals); // the page has one sound: what the guitar switched on, the pedals switch off
    expect(pedals).toHaveAttribute("aria-pressed", "false");
    window.removeEventListener(CHORD, hear);
  });

  it("has a lamp to switch: the dark is laid over the pose on show, and its pictures are not fetched before a hand comes near", async () => {
    const { user, container } = await meet();
    const dark = () => Array.from(container.querySelectorAll<HTMLImageElement>('img[src*="night-lamp"]'));
    expect(dark()).toHaveLength(0);
    const lamp = reply("Lamp");
    expect(lamp).toHaveAttribute("aria-pressed", "true");
    const shown: unknown[] = [];
    HTMLElement.prototype.scrollIntoView = function () {
      shown.push(this);
    };
    await user.click(lamp);
    expect(lamp).toHaveAttribute("aria-pressed", "false");
    expect(shown).toEqual([container.querySelector("[data-about-scene] > div")]); // a phone's list lies below the room (here everything lies at 0)
    delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    expect(dark().map((img) => [/lamp-(\w+)/.exec(img.src)![1], img.hasAttribute("data-shown")])).toEqual([["back", false], ["front", true]]);
    for (const img of dark()) expect(img).toHaveAttribute("alt", "");
    await user.click(lamp);
    expect(dark().some((img) => img.hasAttribute("data-shown"))).toBe(false);
    // and it is on again as soon as the chair turns
    await user.click(lamp);
    await user.keyboard("{Escape}");
    expect(lamp).toHaveAttribute("aria-pressed", "true");
  });

  it("opens in the talk's place with focus inside; Escape or Close gives both back", async () => {
    const { user } = await meet();
    await user.click(thing("window"));
    const panel = screen.getByRole("dialog", { name: called("Window", "Where I am") });
    expect(panel).toHaveFocus();
    expect(panel).toHaveTextContent(`${owner.city}, ${owner.country}`);
    expect(panel).toHaveTextContent(/It is \d\d:\d\d here now/);
    expect(screen.queryByRole("group", { name: "Fariz" })).toBeNull();
    await user.keyboard("{Escape}");
    expect(thing("window")).toHaveFocus();
    expect(says()).toBe(TALK.hello.say);

    await user.click(thing("speaker"));
    expect(within(screen.getByRole("dialog")).getByText(/A retry never becomes a second order/)).toBeInTheDocument();
    await user.click(thing("nightstand")); // straight on to another
    expect(screen.getByRole("dialog", { name: called("Nightstand", "Toolbox") })).toHaveTextContent("Supabase and Postgres row-level security");
    expect(thing("speaker")).toHaveAttribute("aria-expanded", "false");
    await user.click(reply("Close"));
    expect(thing("nightstand")).toHaveFocus();
  });

  it("frames only work with a page of its own: Atlas has none", async () => {
    const { user } = await renderRoom();
    await user.click(thing("frames"));
    expect(within(screen.getByRole("dialog")).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(caseStudies.map(({ slug }) => `/projects/${slug}`));
  });

  it("is shown from its top when that lies above the screen, as after a tap in a phone's list", async () => {
    const { user } = await meet();
    const shown: unknown[] = [];
    HTMLElement.prototype.scrollIntoView = (how) => void shown.push((how as ScrollIntoViewOptions).block);
    await user.click(thing("window"));
    const place = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, -300, 100, 900));
    await user.click(thing("speaker"));
    place.mockRestore();
    delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    expect(shown).toEqual(["nearest", "start"]);
  });

  it("follows the title in reading order, work and study in full", async () => {
    const { user } = await meet();
    await user.click(thing("certificates"));
    const panel = screen.getByRole("dialog");
    expect(screen.getByText(/Front-end engineer in Jakarta/).compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(panel).getAllByRole("listitem")).toHaveLength(experience.length + education.length);
  });

  it("counts what was found, once each and for the visit, then offers the way to say hello", async () => {
    sessionStorage.setItem("about-inspected", JSON.stringify(["window", "not-a-thing"]));
    const { user } = await meet();
    await user.click(thing("nightstand"));
    const found = () => screen.getByRole("dialog");
    expect(found()).toHaveTextContent(`2 of ${SPOTS.length} things found`);
    await user.click(thing("nightstand")); // closing and opening again counts once
    await user.click(thing("nightstand"));
    expect(found()).toHaveTextContent(`2 of ${SPOTS.length} things found`);
    for (const { id } of SPOTS.slice(1)) await user.click(thing(id));
    expect(within(found()).getByRole("link", { name: `All ${SPOTS.length} found. Say hello` })).toHaveAttribute("href", "#contact");
    expect(JSON.parse(sessionStorage.getItem("about-inspected")!)).toHaveLength(SPOTS.length);
  });
});

describe("the turn", () => {
  it("goes straight back when the goodbye comes before it is done", async () => {
    // a turn that takes some time: frames that decode, and a clock of its own
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => setTimeout(() => cb((clock += 50))));
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((el) => {
      const css = real(el);
      return { ...css, getPropertyValue: (name: string) => (name === "--about-swivel" ? "1400ms" : css.getPropertyValue(name)) } as CSSStyleDeclaration;
    });
    await renderRoom();
    await act(() => new Promise((r) => setTimeout(r, 200))); // every frame in
    fireEvent.click(reply("Say hi"));
    expect(says()).toBe(TALK.hello.say);
    expect(turned()).toBe(false);
    fireEvent.click(reply("Lamp")); // there are no pictures of the turn in the dark: the lamp stays on
    expect(reply("Lamp")).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(says()).toBe(TALK.bye.say);
    await act(() => new Promise((r) => setTimeout(r, 500)));
    expect(turned()).toBe(false);
    expect(says()).toBe(TALK.bye.say);
    vi.restoreAllMocks();
  });

  it("goes from the back to the front with a slow start and a settle past the last frame, and back evenly", () => {
    const steps = Array.from({ length: 101 }, (_, k) => swivelFrame(k / 100));
    expect(steps[0]).toBe(0);
    expect(steps[100]).toBe(12);
    expect(steps[20]).toBeLessThanOrEqual(2); // slow start
    const firstFront = steps.indexOf(12);
    expect(Math.min(...steps.slice(firstFront))).toBe(11); // overshoots, then settles on the front
    const back = Array.from({ length: 101 }, (_, k) => backFrame(k / 100));
    expect(back[0]).toBe(12);
    expect(back[100]).toBe(0);
    for (let k = 1; k < back.length; k++) expect(back[k]).toBeLessThanOrEqual(back[k - 1]);
  });

  it("starts on the print's own frame, plays every one in order, and backwards on the way back", async () => {
    const drawn: number[] = [];
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => setTimeout(() => cb((clock += 50))));
    vi.stubGlobal("createImageBitmap", async (img: HTMLImageElement) => ({ width: 1440, height: 810, no: Number(/(\d\d)\.webp/.exec(img.src)![1]), close() {} }));
    Object.defineProperty(HTMLImageElement.prototype, "decode", { configurable: true, value: () => Promise.resolve() });
    const ctx = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({ drawImage: (f: { no: number }) => drawn.push(f.no) })) as never);
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((el) => {
      const css = real(el);
      return { ...css, getPropertyValue: (name: string) => (name === "--about-swivel" ? "1400ms" : css.getPropertyValue(name)) } as CSSStyleDeclaration;
    });
    try {
      const user = userEvent.setup();
      render(<About />);
      await box();
      await act(() => new Promise((r) => setTimeout(r, 200))); // every frame in
      await user.click(reply("Say hi"));
      await waitFor(() => expect(turned()).toBe(true));
      expect(drawn[0]).toBe(0);
      expect(drawn.at(-1)).toBe(12);
      expect(new Set(drawn).size).toBe(13);
      drawn.length = 0;
      await user.keyboard("{Escape}");
      await waitFor(() => expect(drawn.at(-1)).toBe(0));
      for (let k = 1; k < drawn.length; k++) expect(drawn[k]).toBeLessThan(drawn[k - 1]);
    } finally {
      vi.restoreAllMocks();
      ctx.mockRestore();
    }
  });

  it("follows a sideways drag on the figure and settles on the nearer end, and the drag is not also a press", async () => {
    const { user } = await meet();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 1000, height: 562 } as DOMRect);
    // jsdom has no PointerEvent: a mouse event with the pointer's own fields
    vi.stubGlobal(
      "PointerEvent",
      class extends MouseEvent {
        isPrimary: boolean;
        pointerId: number;
        constructor(type: string, init: PointerEventInit = {}) {
          super(type, init);
          this.isPrimary = init.isPrimary ?? true;
          this.pointerId = init.pointerId ?? 1;
        }
      },
    );
    await act(() => new Promise((r) => setTimeout(r, 200))); // every frame in
    const at = (clientX: number, buttons = 1) => ({ clientX, clientY: 0, button: 0, buttons, isPrimary: true, pointerId: 1 });
    // pressed, slipped off the figure and let go there: the chair does not follow the bare mouse that comes back
    fireEvent.pointerDown(person(), at(300));
    fireEvent.pointerMove(person(), at(303));
    fireEvent.pointerMove(person(), at(200, 0));
    fireEvent.pointerMove(person(), at(100, 0));
    await user.click(reply("Lamp")); // which only a chair at rest allows
    expect(reply("Lamp")).toHaveAttribute("aria-pressed", "false");
    await user.click(reply("Lamp"));
    // between two frames the nearer one shows, whole: one laid over the other would leave them see-through, with four arms
    const drawn: string[] = [];
    const ctx = { globalAlpha: 1, drawImage: (f: { no: number }) => drawn.push(`${f.no} at ${ctx.globalAlpha}`) };
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation((() => ctx) as never);
    fireEvent.pointerDown(person(), at(300));
    fireEvent.pointerMove(person(), at(260)); // 1.2 frames away from the front
    expect(drawn).toEqual(["11 at 1"]);
    fireEvent.pointerUp(person(), at(260));
    await act(() => new Promise((r) => setTimeout(r, 50)));
    // a short drag springs back to the visitor
    fireEvent.pointerDown(person(), at(300));
    fireEvent.pointerMove(person(), at(250));
    fireEvent.pointerUp(person(), at(250));
    fireEvent.click(person());
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(turned()).toBe(true);
    // past halfway it carries on round to the desk, which ends the talk
    fireEvent.pointerDown(person(), at(400));
    fireEvent.pointerMove(person(), at(300));
    fireEvent.pointerMove(person(), at(120));
    fireEvent.pointerUp(person(), at(120));
    fireEvent.click(person());
    await waitFor(() => expect(turned()).toBe(false));
    expect(says()).toBe(TALK.bye.say);
    vi.restoreAllMocks();
  });
});

describe("motion", () => {
  it("keeps every loop, entrance and move behind prefers-reduced-motion: no-preference", () => {
    for (const file of ["AboutDesk.module.css", "About.module.css"]) {
      const css = readFileSync(path.join(__dirname, file), "utf8");
      const motion = Array.from(css.matchAll(/^\s*(animation|transition):/gm));
      expect(motion.length).toBeGreaterThan(0);
      for (const m of motion) {
        const before = css.slice(0, m.index);
        // the nearest enclosing @media above each declaration is the no-preference one
        expect(before.slice(before.lastIndexOf("@media")), before.slice(-80)).toMatch(/^@media (screen and )?\(prefers-reduced-motion: no-preference\)/);
      }
    }
  });

  it("is hidden for the print's sake on a screen only: on paper no print stands in for it", () => {
    const css = readFileSync(path.join(__dirname, "About.module.css"), "utf8");
    const before = css.slice(0, css.indexOf(".about[data-waiting] {"));
    expect(before.slice(before.lastIndexOf("@media"))).toMatch(/^@media screen and /);
  });

  it("stops with one Pause key that says which way it is, the talk's own motion with it", async () => {
    const { user } = await meet();
    const talk = () => document.querySelector("#about-panel > div")!;
    expect(talk()).not.toHaveAttribute("data-still");
    await user.click(reply("Pause the scene"));
    expect(talk()).toHaveAttribute("data-still");
    expect(document.querySelector("#about [data-live]")).toBeNull(); // the films, and the beacons on the things
    expect(reply("Play the scene")).not.toHaveAttribute("aria-pressed"); // the word is the state
    const css = readFileSync(path.join(__dirname, "AboutDesk.module.css"), "utf8");
    const moves = Array.from(css.matchAll(/^ {2}([^\n]*(?:\.box|\.word|\.replies[^{]*)) \{\n {4}animation:/gm));
    expect(moves).toHaveLength(3);
    for (const [, selector] of moves) expect(selector).toContain(":not([data-still])");
  });
});
