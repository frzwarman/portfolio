import type { Metadata } from "next";
import { PaperGL } from "@/paper-gl/PaperGL";
import { takarClip } from "@/turn/clips/takar";
import { Easing } from "./Easing";
import { Keyframes } from "./Keyframes";
import { Outbox } from "./Outbox";
import s from "./lab.module.css";

const description =
  "Four small motion studies behind the site: a WebGL paper sheet, the keyframe clip of Takar's turn, the paper and software easings, and an offline outbox.";

export const metadata: Metadata = {
  title: "Lab",
  description,
  alternates: { canonical: "/lab" },
  openGraph: { type: "website", url: "/lab", title: "Lab | Muhamad Fariz Warman", description },
  twitter: { card: "summary_large_image", title: "Lab | Muhamad Fariz Warman", description },
};

const studies = [
  {
    id: "paper",
    title: "Paper",
    line: "A raw WebGL2 sheet of 2,009 vertices, rolled round a cylinder in the vertex shader and brought back by a critically damped spring, so it settles once and never bounces.",
    body: <PaperGL className={s.paperGL} />,
  },
  {
    id: "keyframes",
    title: "Keyframes",
    line: `These are the ${takarClip.tracks.length} tracks that turn Takar's order chit into its order panel on the home page, sampled here by the same hand-written sampler at whatever point you scrub to.`,
    body: <Keyframes />,
  },
  {
    id: "easing",
    title: "Easing",
    line: "Paper eases out with weight and lands once; software jumps in three exact steps; both here run on the same clock.",
    body: <Easing />,
  },
  {
    id: "outbox",
    title: "Outbox",
    line: "Orders taken with the network off wait on the device and leave oldest first when it comes back, the way Takar's outbox replays its queue.",
    body: <Outbox />,
  },
] as const;

export default function LabPage() {
  return (
    <main id="main" className={s.page}>
      <header className={s.head}>
        <h1>Lab</h1>
        <p>Four small studies behind the turns on the home page, taken apart so they can be handled one at a time.</p>
      </header>
      {studies.map((study, i) => (
        <section key={study.id} id={study.id} className={s.study} aria-labelledby={`${study.id}-title`}>
          <div className={s.copy}>
            <p className={s.number}>{i + 1}</p>
            <h2 id={`${study.id}-title`}>{study.title}</h2>
            <p className={s.line}>{study.line}</p>
          </div>
          <div className={s.work}>{study.body}</div>
        </section>
      ))}
    </main>
  );
}
