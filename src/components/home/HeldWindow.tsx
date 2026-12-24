"use client";

import { useEffect, useRef } from "react";
import { projects } from "@/config/portfolio";
import { stepAt, STEPS } from "@/laptop/beats";
import { corners, heldAt, lay, show, sizeOf, type Overlays, type Place } from "./overlay";
import s from "./LaptopStage.module.css";

/** Where a project's window leads: its case study or, where it has none, its source. */
const leads = (slug: string) => {
  const { caseStudy, repository } = projects.find((project) => project.slug === slug)!;
  return caseStudy ? { href: `/projects/${slug}`, text: "Case study →" } : { href: repository!, text: "Source →" };
};
const PAUSE = "Pause the recording";
const PLAY = "Play the recording";

/**
 * The app window of the world on show: a link to the case study (or the source) laid on the window in the picture, playing the
 * project's recording, and a button that pauses it. The project's card holds the link that assistive technology gets
 * and says what the recording shows (LaptopHero); this one is a shortcut for a pointer. The card has the pause button a
 * second time, for the keyboard: from there the one on the window is out of reach.
 */
export function HeldWindow({ on }: { on: Overlays }) {
  const linkRef = useRef<HTMLAnchorElement>(null);
  const chipRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const link = linkRef.current!;
    const chip = chipRef.current!;
    const button = buttonRef.current!;
    const twins = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-pause]")); // the cards' own
    const videos = new Map(Array.from(link.querySelectorAll("video"), (v) => [v.dataset.clip!, v]));
    let held = ""; // the project whose window is laid out now
    let playing = ""; // and the one whose recording was started: the same while the pin is on screen and the tab in view
    let stopped = false; // by the visitor, for every recording until they start one again
    let seen = true;

    /** Takes up the sources of the step at v and of the next one, so a recording is there when its window is. */
    const arm = (v: number) => {
      const at = STEPS.findIndex((x) => x.id === stepAt(v));
      for (const step of STEPS.slice(at, at + 2)) {
        const video = videos.get(step.id);
        if (!video || video.dataset.armed !== undefined) continue;
        video.dataset.armed = "";
        const src = video.dataset.src!;
        const [av1, h264] = Array.from(video.querySelectorAll("source"));
        av1.src = `${src}.av1.mp4`;
        h264.src = `${src}.h264.mp4`;
        video.poster = `${src}.jpg`;
        video.load(); // preload is none: this only takes up the sources
      }
    };
    const start = () => {
      if (stopped) return;
      // refused autoplay (an iPhone saving power): the picture's own window shows, and the button offers to play it.
      // Only a refusal: a pause ends a play that has not begun yet with an error too
      videos.get(playing)?.play()?.catch((e?: DOMException) => void (e?.name === "NotAllowedError" && !stopped && onPause()));
    };
    const sync = () => {
      const next = seen && !document.hidden ? held : "";
      if (next === playing) return;
      const last = videos.get(playing);
      if (last) {
        last.pause();
        last.currentTime = 0;
        delete last.dataset.on;
      }
      playing = next;
      start();
    };
    const onPlaying = (e: Event) => {
      const video = e.currentTarget as HTMLVideoElement;
      if (video.dataset.clip === playing) video.dataset.on = ""; // shown once it has a frame, so its poster never flashes
    };
    const onPause = () => {
      stopped = !stopped;
      const name = stopped ? PLAY : PAUSE;
      button.setAttribute("aria-label", name);
      twins.forEach((twin) => (twin.textContent = name));
      button.toggleAttribute("data-stopped", stopped);
      if (stopped) videos.get(playing)?.pause();
      else start();
    };
    // a plain click goes through the card's own link, for its view transition or its new tab; a modified one is the browser's
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const card = document.querySelector<HTMLAnchorElement>(`#${held} a[href="${link.getAttribute("href")}"]`);
      if (!card) return;
      e.preventDefault();
      card.click();
    };

    const place: Place = (v, anchor) => {
      if (anchor) arm(v);
      const slug = heldAt(v);
      const at = slug ? corners(`win.${slug}`, anchor) : null;
      const laid = at !== null && lay(link, at);
      if (laid && slug !== held) {
        const { href, text } = leads(slug!);
        link.href = href;
        chip.firstElementChild!.textContent = text;
      }
      held = laid ? slug! : "";
      show(link, laid);
      show(chip, laid);
      show(button, laid && videos.has(held));
      if (laid) {
        // in its lower corners, inside: the word in loose caps stands right above or below the window
        chip.style.transform = `translate(${at[6]}px, ${at[7] - sizeOf(chip).h}px)`;
        button.style.transform = `translate(${at[4]}px, ${at[5]}px)`;
      }
      sync();
    };

    on.add(place);
    videos.forEach((v) => v.addEventListener("playing", onPlaying));
    for (const one of [button, ...twins]) one.addEventListener("click", onPause);
    link.addEventListener("click", onClick);
    document.addEventListener("visibilitychange", sync);
    const io =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver((es) => {
            seen = es[es.length - 1].isIntersecting;
            sync();
          })
        : null;
    io?.observe(link.closest("[data-laptop-pin]") ?? link);
    return () => {
      on.delete(place);
      videos.forEach((v) => v.removeEventListener("playing", onPlaying));
      for (const one of [button, ...twins]) one.removeEventListener("click", onPause);
      link.removeEventListener("click", onClick);
      document.removeEventListener("visibilitychange", sync);
      io?.disconnect();
    };
  }, [on]);

  return (
    <>
      {/* a real href from the start, so it can be crawled; hidden, so not clickable, until a window is held */}
      <a ref={linkRef} className={s.window} href={leads(projects[0].slug).href} data-window-link aria-hidden="true" tabIndex={-1} style={{ visibility: "hidden" }}>
        {projects.map(
          (project) =>
            project.clip && (
              <video key={project.slug} className={s.clip} data-clip={project.slug} data-src={project.clip.src} muted loop playsInline preload="none" disablePictureInPicture>
                <source type='video/mp4; codecs="av01.0.09M.08"' />
                <source type="video/mp4" />
              </video>
            ),
        )}
        <span className={s.plate} />
      </a>
      <span ref={chipRef} className={s.tag} aria-hidden="true" style={{ visibility: "hidden" }}>
        <span className={s.study}>{leads(projects[0].slug).text}</span>
      </span>
      <button ref={buttonRef} type="button" className={s.pause} aria-label={PAUSE} style={{ visibility: "hidden" }}>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path className={s.bars} d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" />
          <path className={s.arrow} d="M4 2l10 6-10 6z" />
        </svg>
      </button>
    </>
  );
}
