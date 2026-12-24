import type { Metadata } from "next";
import { owner } from "@/config/portfolio";
import { PaperGL } from "@/paper-gl/PaperGL";
import { takarClip } from "@/turn/clips/takar";
import { Easing } from "./Easing";
import { Fold } from "./Fold";
import { Keyframes } from "./Keyframes";
import { Laptop } from "./Laptop";
import { Outbox } from "./Outbox";
import { Study } from "./Study";
import { fromAddress } from "./word";
import { WordMachine } from "./WordMachine";
import s from "./lab.module.css";

type Props = { searchParams: { word?: string | string[]; c?: string | string[] } };

/** A link with a word in it says the word where it is shared. */
export function generateMetadata({ searchParams }: Props): Metadata {
  const { word } = fromAddress(searchParams);
  const title = word ? `${word}, in laptop keys` : "Lab: your word in laptop keys";
  const description = word
    ? `The keys of a 3D laptop fly out and spell ${word}. Then type a word of your own.`
    : "Type a word, and the keys of a 3D laptop fly out and spell it. Save it as a picture or send the link. Below it, the home page's film on one slider.";
  const share = `${title} | ${owner.name}`;
  return {
    title,
    description,
    alternates: { canonical: "/lab" },
    openGraph: { type: "website", url: "/lab", title: share, description, siteName: owner.name },
    twitter: { card: "summary_large_image", title: share, description },
  };
}

const studies = [
  {
    id: "paper",
    title: "Paper",
    line: "A raw WebGL2 sheet of 2,009 vertices, rolled round a cylinder in the vertex shader and brought back by a critically damped spring, so it settles once and never bounces.",
    body: <PaperGL className={s.paperGL} />,
  },
  {
    id: "fold",
    title: "Fold",
    line: "A shop banner modeled and rigged in Blender, read from a 19 KB glTF file by its own loader and folded on its crease by the same WebGL2 code, with no 3D library.",
    body: <Fold />,
  },
  {
    id: "keyframes",
    title: "Keyframes",
    line: `The ${takarClip.tracks.length} tracks that moved Takar's order on an earlier home page, read by the same sampler at whatever point you scrub to.`,
    body: <Keyframes />,
  },
  {
    id: "easing",
    title: "Easing",
    line: "One curve eases out with weight and lands once; the other jumps in three exact steps. Both run on the same clock.",
    body: <Easing />,
  },
  {
    id: "outbox",
    title: "Outbox",
    line: "Orders taken with the network off wait on the device and leave oldest first when it comes back, the way Takar's outbox replays its queue.",
    body: <Outbox />,
  },
] as const;

export default function LabPage({ searchParams }: Props) {
  const { word, c } = fromAddress(searchParams);
  return (
    <main id="main" className={s.page}>
      <WordMachine key={`${word} ${c}`} word={word} c={c} name={owner.name} />

      <section id="laptop" aria-labelledby="laptop-title">
        <header className={s.head}>
          <h2 id="laptop-title">The whole film, one slider</h2>
          <p>
            The home page&apos;s laptop, without the scroll: begun in Blender, most of its parts rebuilt by script, merged from 295 primitives into 11 draw calls (13 with its shadows),
            lit by a baked studio panorama and one lamp, in raw WebGL2. The Earth behind Atlas has its credit <a href="/#atlas">on Atlas&apos;s card</a>.
          </p>
        </header>
        <Laptop />
      </section>

      <section aria-labelledby="studies-title">
        <header className={s.head}>
          <h2 id="studies-title">Earlier studies</h2>
          <p>Five smaller ones, from before the laptop. Open one and move it.</p>
        </header>
        {studies.map(({ body, ...study }) => (
          <Study key={study.id} {...study}>
            {body}
          </Study>
        ))}
      </section>
    </main>
  );
}
