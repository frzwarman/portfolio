#!/usr/bin/env node
// Takes the stage's stills from the live page, so a poster and the live scene that replaces it are the same picture.
//
//   node tools/capture-stills.mjs <out folder> [--only shut,takar] [--shape wide] [--url http://localhost:3000/] [--q 88]
//
// Needs the site running (npm run dev, or a build), Google Chrome (CHROME=<path> if it lives elsewhere) and cwebp. It
// writes <out folder>/{wide,tall}/<still>.webp, 1440x810 and 810x1440 with a see-through ground, one per name in STILLS
// (src/laptop/beats.ts). To put them on the site: copy them over public/laptop, then raise RENDER in beats.ts.
//
// The scene is the page's own, on this machine's GPU, and nothing of the page is in the picture: every other layer is
// hidden and the stage's CSS framing is taken off, because the page puts that framing on the stills again.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The stills' two shapes, in px (stillSrc in src/laptop/beats.ts). */
const SHAPES = { wide: [1440, 810], tall: [810, 1440] };
/** The page is drawn at twice that and made smaller: smoother edges than the scene has by itself. */
const DPR = 2;
/** Where a still is taken, if not at its own beat: with the page at the top the live lid opens itself a little, and at the end it lies shut in the same place. */
const AT = { shut: "end" };
/** How finely a still is kept (cwebp's -q), if not at 88: a phone waits for this one first, and on a slow line 4 kB more were 60 ms. */
const Q = { "tall/shut": "84" };
/** How long a picture may take, in ms, on a machine that is busy with other things. */
const PATIENCE = 120000;
/**
 * Ahead of the page's own scripts. Its clock moves by the same step for every frame drawn, however long that takes here:
 * the stage gives the scene up for good when frames come late.
 */
const BEFORE = `(() => {
  let t = 0, last;
  const next = requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => next((now) => { if (now !== last) (last = now), (t += 33); f(t); });
  performance.now = () => t;
})()`;

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

/**
 * A headless Chrome with one page on the real GPU: { cdp, run, png, close }. run(js) evaluates an expression in the
 * page and awaits it; png(clip?) is a screenshot with a see-through ground. `before` runs ahead of the page's own scripts.
 */
export async function openPage(url, { width, height, dpr = 1, touch = false, before = "" }) {
  const dir = mkdtempSync(path.join(tmpdir(), "stills-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check", "--mute-audio", `--window-size=${width},${height}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  // a run that is stopped takes its browser with it
  const stop = () => (chrome.kill("SIGKILL"), process.exit(1));
  process.once("SIGINT", stop).once("SIGTERM", stop);
  const close = async () => {
    const gone = new Promise((r) => ((chrome.exitCode ?? chrome.signalCode) === null ? chrome.once("exit", r) : r()));
    chrome.kill(); // it takes its helpers with it
    const late = setTimeout(() => chrome.kill("SIGKILL"), 10000);
    await gone;
    clearTimeout(late);
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  try {
    const address = await new Promise((resolve, reject) => {
      let said = "";
      const late = setTimeout(() => reject(new Error("Chrome did not start")), PATIENCE);
      chrome.on("error", reject);
      chrome.stderr.on("data", (d) => {
        const at = (said += d).match(/ws:\/\/\S+/);
        if (at) (clearTimeout(late), resolve(at[0]));
      });
    });
    const ws = new WebSocket(address);
    await new Promise((resolve, reject) => ((ws.onopen = resolve), (ws.onerror = reject)));
    let id = 0;
    const waiting = new Map();
    let loaded, navigated = false; // about:blank loads too
    const load = new Promise((r) => (loaded = r));
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.method === "Page.loadEventFired" && navigated) loaded();
      const w = waiting.get(m.id);
      if (w) (waiting.delete(m.id), m.error ? w[1](new Error(m.error.message)) : w[0](m.result));
    };
    const send = (method, params = {}, sessionId) => new Promise((...w) => (waiting.set(++id, w), ws.send(JSON.stringify({ id, method, params, sessionId }))));
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const cdp = (method, params) => send(method, params, sessionId);
    await cdp("Page.enable");
    await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile: touch });
    await cdp("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
    // no hot reload in the middle of a picture: the dev server's socket never opens. And no strip kept free for a scroll bar
    // (scrollbar-gutter in globals.css), which is hidden here: a Mac with a mouse has one, and the page would be 15px short
    const own = `window.WebSocket = class extends EventTarget { send() {} close() {} };
      document.addEventListener("readystatechange", () => document.documentElement.style.setProperty("scrollbar-gutter", "auto"), { once: true });`;
    await cdp("Page.addScriptToEvaluateOnNewDocument", { source: own + before });
    const run = async (expression) => {
      const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    const png = async (clip) => Buffer.from((await cdp("Page.captureScreenshot", { format: "png", ...(clip && { clip: { scale: 1, ...clip } }) })).data, "base64");
    navigated = true;
    const { errorText } = await cdp("Page.navigate", { url });
    if (errorText) throw new Error(`${url}: ${errorText}`);
    await load;
    return { cdp, run, png, close };
  } catch (e) {
    await close();
    throw e;
  }
}

async function main() {
  const [out, ...rest] = process.argv.slice(2);
  if (!out || out.startsWith("--")) throw new Error("usage: node tools/capture-stills.mjs <out folder> [--only shut,takar] [--shape wide|tall] [--url page] [--q 88]");
  const o = Object.fromEntries(rest.flatMap((v, i) => (v.startsWith("--") ? [[v.slice(2), rest[i + 1]]] : [])));
  const beats = JSON.parse(readFileSync(new URL("../src/laptop/timeline.json", import.meta.url), "utf8"));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (const shape of o.shape ? [o.shape] : Object.keys(SHAPES)) {
    const [width, height] = SHAPES[shape];
    mkdirSync(path.join(out, shape), { recursive: true });
    const page = await openPage(o.url ?? "http://localhost:3000/", { width, height, dpr: DPR, before: BEFORE });
    try {
      const mode = () => page.run(`document.querySelector("[data-laptop-stage]")?.dataset.mode`);
      if (!(await mode())) throw new Error(`the page came without its stage: ${await page.run(`document.title || document.body.innerText.slice(0, 200)`)}`);
      for (const end = Date.now() + PATIENCE; (await mode()) !== "live"; await sleep(100)) if (Date.now() > end) throw new Error(`the scene is not live at ${width}x${height} (${await mode()})`);
      const names = await page.run(`[...document.querySelectorAll("[data-still]")].map((e) => e.dataset.still)`); // STILLS, as the page has them
      const box = await page.run(`(() => {
        document.documentElement.style.scrollBehavior = "auto";
        document.head.insertAdjacentHTML("beforeend", "<style>*{visibility:hidden!important;background:none!important}[data-laptop-stage] canvas{visibility:visible!important;opacity:1!important;transition:none!important}</style>");
        const canvas = document.querySelector("[data-laptop-stage] canvas");
        canvas.parentElement.style.setProperty("transform", "none", "important");
        const b = canvas.getBoundingClientRect();
        return [b.width, b.height];
      })()`);
      if (box[0] !== width || box[1] !== height) throw new Error(`the stage is ${box.join("x")}, not ${width}x${height}`);
      for (const name of names.filter((n) => !o.only || o.only.split(",").includes(n))) {
        const p = beats[AT[name] ?? name] / beats.room;
        await page.run(`(() => { const pin = document.querySelector("[data-laptop-pin]"); scrollTo(0, pin.getBoundingClientRect().top + scrollY + ${p} * (pin.offsetHeight - innerHeight)); })()`); // one jump: the picture cuts there
        // it has come to rest when 20 frames change nothing: a project that has just arrived breathes for a while
        const frames = () => page.run(`(async () => { for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame); const b = document.querySelector("[data-laptop-stage] canvas").getBoundingClientRect(); return [b.x + scrollX, b.y + scrollY]; })()`);
        let png, last;
        for (const end = Date.now() + PATIENCE; !last?.equals(png); ) {
          if (Date.now() > end) throw new Error(`${name} does not come to rest`);
          const [x, y] = await frames();
          last = png;
          png = await page.png({ x, y, width, height });
        }
        if ((await mode()) !== "live") throw new Error(`the scene stopped at ${name} (${await mode()})`);
        const file = path.join(out, shape, `${name}.webp`), big = `${file}.png`;
        writeFileSync(big, png);
        execFileSync("cwebp", ["-quiet", "-q", o.q ?? Q[`${shape}/${name}`] ?? "88", "-m", "6", "-sharp_yuv", "-resize", String(width), String(height), big, "-o", file]);
        rmSync(big);
        console.log(`${file} at p ${p.toFixed(4)}, ${readFileSync(file).length} bytes`);
      }
    } finally {
      await page.close();
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
  process.exit(0);
}
