#!/usr/bin/env node
// Makes the pictures that are shown when somebody shares an address (1200x630), from the live site: the home page's opening
// (src/app/opengraph-image.jpg), the Lab's word (src/app/lab/opengraph-image.jpg) and each project's world in the middle
// of its hold (public/og/<slug>.jpg), with the header, the key bar and the small words out of the way.
//
//   node tools/share-pictures.mjs [--only home,lab,takar] [--url http://localhost:3000/] [--out <folder for all of them>]
//
// Needs the site running (npm run dev, or a build) and Google Chrome, as tools/capture-stills.mjs does.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { openPage } from "./capture-stills.mjs";

const { values: o } = parseArgs({ options: { only: { type: "string" }, url: { type: "string", default: "http://localhost:3000/" }, out: { type: "string" } } });
const beats = JSON.parse(readFileSync(new URL("../src/laptop/timeline.json", import.meta.url), "utf8"));
const wanted = ({ name }) => !o.only || o.only.split(",").includes(name);
const film = [
  { name: "home", at: beats.tongue, file: "src/app/opengraph-image.jpg" },
  ...Object.keys(beats)
    .filter((id) => `${id}.key` in beats && id !== "atlas") // Atlas has no page of its own to share
    .map((id) => ({ name: id, at: (beats[id] + beats[`${id}.hold`]) / 2, file: `public/og/${id}.jpg` })),
].filter(wanted);
const lab = [{ name: "lab", file: "src/app/lab/opengraph-image.jpg" }].filter(wanted);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// a 1200x630 window gets the page's flow layout: one that is wide enough for the film, in the same shape, scaled down
const [width, height] = [1440, 756];

/** Opens an address, waits until its 3D picture is there, and takes `shots` of it without what `hidden` names. */
async function take(url, live, hidden, shots) {
  if (!shots.length) return;
  const page = await openPage(url, { width, height });
  try {
    const up = () => page.run(live);
    for (const end = Date.now() + 60000; !(await up()); await sleep(100)) if (Date.now() > end) throw new Error(`${url}: the 3D picture did not come up`);
    await page.run(`document.documentElement.style.scrollBehavior = "auto", document.head.insertAdjacentHTML("beforeend", "<style>${hidden} { opacity: 0 !important }</style>")`);
    for (const { name, at = 0, file } of shots) {
      const y = await page.run(`(() => { const pin = document.querySelector("[data-laptop-pin]"); if (pin) scrollTo(0, pin.getBoundingClientRect().top + scrollY + ${at / beats.room} * (pin.offsetHeight - innerHeight)); return scrollY; })()`);
      await sleep(3000); // the picture eases after the scroll, and the project's recording starts
      const { data } = await page.cdp("Page.captureScreenshot", { format: "jpeg", quality: 86, clip: { x: 0, y, width, height, scale: 1200 / width } });
      if (!(await up())) throw new Error(`the 3D picture stopped at ${name}: this machine is busy, run it again`);
      const to = o.out ? path.join(o.out, `${name}.jpg`) : file;
      mkdirSync(path.dirname(to), { recursive: true });
      writeFileSync(to, Buffer.from(data, "base64"));
      console.log(`${to}, ${readFileSync(to).length} bytes`);
    }
  } finally {
    await page.close();
  }
}

await take(o.url, `document.querySelector("[data-laptop-stage]")?.dataset.mode === "live"`, "header, [data-step]:not([data-step=intro]), [data-step=intro] p, [data-laptop-stage] nav, [data-laptop-stage] nav ~ div, [data-laptop-stage] canvas ~ div", film);
await take(new URL("lab?word=your+word", o.url).href, `document.querySelector("[data-live]") !== null`, "header, form", lab);
process.exit(0);
