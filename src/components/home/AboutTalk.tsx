import Link from "next/link";
import { Fragment, type CSSProperties } from "react";
import { contacts, education, experience, owner, skills, studies } from "@/config/portfolio";
import s from "./AboutDesk.module.css";

/*
  What the person at the desk says, as a small tree: a line, where it can lead (a page, or a thing in the room to look
  at) and what the visitor can say back. Everything comes from the config, the public pages or the case studies; nothing
  else may be added here without a source.
*/

/** Where a line leads: an address, or an object of the room by its id (SPOTS in AboutDeskLayer.tsx). */
export type Go = { label: string; href: string } | { label: string; look: string };
export type Line = { say: string; go?: readonly Go[]; ask: readonly (readonly [reply: string, to: string])[] };

const [now, before, first] = experience;
const [school, university] = education;
/** "Mar 2026" as he would say it. */
const said = (month: string) => new Date(`1 ${month}`).toLocaleDateString("en", { month: "long", year: "numeric" });
const email = contacts.find((c) => c.href.startsWith("mailto:"))!;

const ROOT: Line["ask"] = [
  ["What are you working on?", "now"],
  ["How do you work?", "how"],
  ["What have you shipped?", "shipped"],
  ["Are you available?", "free"],
];

/** The hard part of each product with a case study, as it is told there, and the product to go on to. */
const HARD = [
  ["takar", "In Takar, a tablet cannot tell a lost reply from a lost order. So every resend carries the same id, and the server returns the first result."],
  ["forma", "In Forma, a hall that votes at once. Each phone makes one id and keeps it, and the table takes one vote for an id, so a second tap adds nothing."],
  ["pixy", "In Pixy, exporting a photo bigger than the GPU can draw in one go. It draws tiles and joins them."],
  ["siteos", "In SiteOS, keeping the preview true to the public page, across two apps on two origins."],
  ["arus", "In Arus I found a hole: a signed-in user could invite themselves as owner of a workspace whose id they knew. I fixed it and added a test."],
] as const;

export const TALK: Readonly<Record<string, Line>> = {
  desk: { say: "Music on, coding. Say hi and I'll turn around.", ask: [["Say hi", "hello"]] },
  hello: { say: `Hi, I'm Fariz. ${owner.statement}`, ask: ROOT },
  more: { say: "What else do you want to know?", ask: ROOT },
  bye: { say: "Say hello any time.", ask: [["Say hi", "more"]] },

  now: {
    say: `I'm a ${now.role} at ${now.company}, in ${now.place}, since ${said(now.period.split(" - ")[0])}.`,
    ask: [
      ["And before that?", "before"],
      ["What did you study?", "study"],
      ["What do you build with?", "tools"],
    ],
  },
  before: {
    say: `A ${before.role} at ${before.company}, in ${before.place}. Before that, an intern at ${first.company}, in ${first.place}.`,
    go: [{ label: "Look at the wall", look: "certificates" }],
    ask: [
      ["What have you shipped?", "shipped"],
      ["What did you study?", "study"],
    ],
  },
  study: {
    say: `${school.program} at ${school.school}, and ${university.program} at the ${university.school}.`,
    go: [{ label: "Look at the wall", look: "certificates" }],
    ask: [
      ["What do you build with?", "tools"],
      ["What are you working on?", "now"],
    ],
  },
  tools: {
    say: `${skills.slice(0, 4).join(", ")}. The rest is in the nightstand.`,
    go: [{ label: "Open the drawer", look: "nightstand" }],
    ask: [
      ["How is this page made?", "page"],
      ["How do you work?", "how"],
    ],
  },
  page: {
    say: "The laptop began in Blender, scripts rebuilt most of its parts, and raw WebGL2 draws it, with no 3D library.",
    go: [{ label: "Open the Lab", href: "/lab" }],
    ask: [
      ["What have you shipped?", "shipped"],
      ["What was hard?", "hard-takar"],
    ],
  },

  how: {
    say: "I was the sole developer on all five products that have a case study. On Forma and Takar, that runs from client to database.",
    ask: [
      ["Do you use AI?", "ai"],
      ["What was hard?", "hard-takar"],
      ["What is not finished?", "limits"],
    ],
  },
  ai: {
    say: "Yes, on all five and on this site. Forma, Takar, SiteOS and Pixy were built with AI coding agents, and their case studies say so.",
    go: [{ label: "Read Takar's case study", href: "/projects/takar" }],
    ask: [
      ["What was hard?", "hard-takar"],
      ["What is not finished?", "limits"],
    ],
  },
  limits: {
    say: "Every case study lists its limits. Takar's printing, for one, has not been tested on a real printer yet.",
    go: [{ label: "Read Takar's known limits", href: "/projects/takar#limits-heading" }],
    ask: [
      ["What was hard?", "hard-takar"],
      ["Are you available?", "free"],
    ],
  },

  shipped: { say: "Five products, each with a case study. Pick one.", ask: studies.map((p) => [p.name, p.slug] as const) },
  ...Object.fromEntries(
    studies.map((p) => [
      p.slug,
      {
        say: p.lead ? `${p.lead} ${p.line}` : `${p.name} ${p.line[0].toLowerCase()}${p.line.slice(1)}`,
        go: [{ label: "Read the case study", href: `/projects/${p.slug}` }],
        ask: [
          ["What was hard?", `hard-${p.slug}`],
          ["Show me another", "shipped"],
          ["Anything smaller?", "small"],
        ],
      } satisfies Line,
    ]),
  ),
  ...Object.fromEntries(
    HARD.map(([slug, say], i) => [
      `hard-${slug}`,
      {
        say,
        go: [{ label: "Read how it works", href: `/projects/${slug}#hard-problem` }],
        ask: [
          ["Another one", `hard-${HARD[(i + 1) % HARD.length][0]}`],
          ["Show me the products", "shipped"],
        ],
      } satisfies Line,
    ]),
  ),
  small: {
    say: "Four smaller pieces hang beside SiteOS and Pixy, each credited as what it is. One follows a course, one was a take-home exercise.",
    go: [{ label: "See the earlier work", href: "#earlier" }],
    ask: [
      ["Show me the products", "shipped"],
      ["Are you available?", "free"],
    ],
  },

  free: {
    say: "Yes. I'm open to freelance projects and full-time roles. A few lines are enough to start.",
    go: [
      { label: "Email me", href: email.href },
      { label: "Other ways to reach me", href: "#contact" },
    ],
    ask: [
      ["Where are you?", "where"],
      ["What are you working on?", "now"],
    ],
  },
  where: {
    say: `In ${owner.city}, ${owner.country}.`,
    go: [{ label: "Look out of the window", look: "window" }],
    ask: [
      ["Are you available?", "free"],
      ["What are you working on?", "now"],
    ],
  },
};

/** The two lines said over the shoulder: they are at work, before the visitor's hi and after the goodbye. */
export const atWork = (at: string) => at === "desk" || at === "bye";

/** A key's cap: the number that says a reply, or esc. */
export const Cap = ({ children }: { children: string }) => (
  <kbd className={s.cap} data-cap={children} aria-hidden="true">
    {children}
  </kbd>
);

function Way({ go, onLook }: { go: Go; onLook: (id: string) => void }) {
  if ("look" in go)
    return (
      <button type="button" className={s.way} onClick={() => onLook(go.look)}>
        {go.label}
      </button>
    );
  if (go.href.startsWith("/"))
    return (
      <Link className={s.way} href={go.href}>
        {go.label}
      </Link>
    );
  const out = go.href.startsWith("http");
  return (
    <a className={s.way} href={go.href} {...(out && { target: "_blank", rel: "noreferrer" })}>
      {go.label}
      {out && <span className="sr-only"> (opens in a new tab)</span>}
    </a>
  );
}

/** One exchange: his line, where it leads, and the replies. Each reply has a number key, 0 goes back to the first questions, esc ends it. */
export function Talk({ at, here, asked, onSay, onLook }: { at: string; here: boolean; asked: ReadonlySet<string>; onSay: (to: string, key: number) => void; onLook: (id: string) => void }) {
  const { say, go, ask } = TALK[at];
  const words = say.split(" ");
  const again = (to: string) => !atWork(at) && asked.has(to); // a hi is always a new one
  return (
    <>
      <div className={s.bubble}>
        <p id="about-who" className={s.who}>
          Fariz
        </p>
        {/* he speaks word by word; read out, it is one sentence, said politely as it changes, and not to a visitor who is back in the film */}
        <p className={s.says} aria-live={here ? "polite" : "off"}>
          <span className="sr-only">{say}</span>
          <span key={at} aria-hidden="true" style={{ "--n": words.length } as CSSProperties}>
            {words.map((word, i) => (
              <Fragment key={i}>
                <span className={s.word} style={{ "--i": i } as CSSProperties}>
                  {word}
                </span>{" "}
              </Fragment>
            ))}
          </span>
        </p>
        {go && (
          <p className={s.ways}>
            {go.map((way) => (
              <Way key={way.label} go={way} onLook={onLook} />
            ))}
          </p>
        )}
      </div>
      <ul key={at} className={s.replies} aria-label="Say">
        {ask.map(([reply, to], i) => (
          <li key={reply} style={{ "--i": i } as CSSProperties}>
            <button type="button" className={s.reply} data-asked={again(to) || undefined} aria-keyshortcuts={String(i + 1)} onClick={() => onSay(to, i + 1)}>
              <Cap>{String(i + 1)}</Cap>
              {reply}
              {again(to) && <span className="sr-only">, asked before</span>}
            </button>
          </li>
        ))}
        {!atWork(at) && (
          <li className={s.exits} style={{ "--i": ask.length } as CSSProperties}>
            {ask !== ROOT && (
              <button type="button" className={s.reply} aria-keyshortcuts="0" onClick={() => onSay("more", 0)}>
                <Cap>0</Cap>
                Something else
              </button>
            )}
            <button type="button" className={s.reply} aria-keyshortcuts="Escape" onClick={() => onSay("bye", 0)}>
              <Cap>esc</Cap>
              Bye
            </button>
          </li>
        )}
      </ul>
    </>
  );
}
