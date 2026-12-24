#!/usr/bin/env node
// Draws the site's loose keycaps from the laptop's own model with the site's own renderer: public/laptop/keys/{h,e,l,o}.webp
// for Contact's HELLO and esc.webp for the footer and the 404, each 700 px wide, and 320 as <name>-s.webp.
//
//   node tools/loose-caps.mjs [--out public/laptop/keys]
//
// Run it when the caps or their light have changed. Needs Google Chrome and cwebp, as tools/capture-stills.mjs does.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { openPage } from "./capture-stills.mjs";

const root = fileURLToPath(new URL("..", import.meta.url)), at = (file) => path.join(root, file);
const { values: o } = parseArgs({ options: { out: { type: "string", default: at("public/laptop/keys") } } });

/** The camera's place round the cap in degrees (az to the right, el up), which picks the light, and how the cap is turned to it. */
const CAPS = {
  h: { key: "r2_06", az: -38, el: 60, yaw: 10, tilt: -21 },
  e: { key: "r1_03", az: -30, el: 60, yaw: 5, tilt: -21 },
  l: { key: "r2_09", az: -22, el: 60, yaw: 0, tilt: -21 },
  o: { key: "r1_09", az: -4, el: 60, yaw: -10, tilt: -21 },
  esc: { key: "esc", az: -15, el: 66, yaw: 0, tilt: -16 },
};
/** The pictures' shapes, which the pages have in their markup, and their widths in px. */
const SHAPE = { letter: 700 / 659, esc: 700 / 428 }, WIDTHS = { "": 700, "-s": 320 };
const [WIDE, HIGH] = [1440, 900], FAR = 0.0665, HEIGHT = 0.3; // px; metres from the lens to the cap; metres over the floor

const rad = (deg) => (deg * Math.PI) / 180;
/** The turn (a quaternion) that has a cap face the camera, then yaws and tilts it. */
function turn({ az, el, yaw, tilt }) {
  const [a, b, c] = [az, 90 - el + tilt, -yaw].map((v) => rad(v) / 2), [sa, sb, sc] = [a, b, c].map(Math.sin), [ca, cb, cc] = [a, b, c].map(Math.cos);
  return [ca * sb * cc + sa * cb * sc, sa * cb * cc - ca * sb * sc, ca * cb * sc - sa * sb * cc, ca * cb * cc + sa * sb * sc];
}

// a film of its own: a beat for each cap, every other part out of sight under the floor
const show = JSON.parse(readFileSync(at("public/models/mbp13.json"), "utf8")), caps = Object.keys(CAPS);
delete show.cues, delete show.starts, delete show.tall;
show.beats = caps.map((id, i) => ({ id, at: i / 8 }));
show.poses = Object.fromEntries(caps.map((id) => [id, show.nodes.map((n) => (n === `Lp_Key_${CAPS[id].key}` ? [0, HEIGHT, 0, ...turn(CAPS[id]), 1] : [0, -3, 0, 0, 0, 0, 1, 0.001]))]));
show.cameras = { wide: Object.fromEntries(caps.map((id) => {
  const a = rad(CAPS[id].az), e = rad(CAPS[id].el);
  return [id, { eye: [Math.sin(a) * Math.cos(e) * FAR, HEIGHT + Math.sin(e) * FAR, Math.cos(a) * Math.cos(e) * FAR], target: [0, HEIGHT, 0], up: [0, 1, 0], fovY: 30, aspect: WIDE / HIGH }];
})) };

const { outputFiles: [bundle] } = await build({
  bundle: true, write: false, format: "iife", alias: { "@": at("src") },
  stdin: { resolveDir: root, contents: `
    import { parseGlb } from "@/paper-gl/glb"; import { createScene } from "@/paper-gl/scene"; import { prepareShow } from "@/paper-gl/show";
    const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    const picture = (b, type) => createImageBitmap(new Blob([b], { type }), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    // every beat's picture as a PNG, and the box of what is solid in it, with two px round it: left, top, right, bottom
    window.draw = async (glb, env, file) => {
      const model = parseGlb(bytes(glb).buffer), canvas = document.createElement("canvas"), copy = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const scene = createScene(canvas, { model, show: prepareShow(file, model), env: await picture(bytes(env), "image/png"), images: await Promise.all(model.images.map((m) => picture(m.bytes, m.mime))) });
      return file.beats.map((beat) => {
        scene.resize(${WIDE}, ${HIGH}, 2);
        scene.frame(beat.at);
        const [w, h] = [copy.canvas.width, copy.canvas.height] = [canvas.width, canvas.height], box = [w, h, 0, 0];
        copy.drawImage(canvas, 0, 0);
        const { data } = copy.getImageData(0, 0, w, h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 200) (box[0] = Math.min(box[0], x - 2)), (box[1] = Math.min(box[1], y - 2)), (box[2] = Math.max(box[2], x + 3)), (box[3] = Math.max(box[3], y + 3));
        return { png: copy.canvas.toDataURL().split(",")[1], box };
      });
    };` },
});

/** A box grown about its middle to a shape: cwebp's x, y, width and height. */
function frame([x0, y0, x1, y1], shape) {
  const w = Math.max(x1 - x0, (y1 - y0) * shape), h = w / shape;
  return [(x0 + x1 - w) / 2, (y0 + y1 - h) / 2, w, h].map(Math.round);
}

const tmp = mkdtempSync(path.join(tmpdir(), "caps-")), page = await openPage("about:blank", { width: WIDE, height: HIGH });
try {
  await page.run(bundle.text + ";0");
  const got = await page.run(`draw(${[readFileSync(at("public/models/mbp13.glb"), "base64"), readFileSync(at("public/models/mbp13-env.png"), "base64"), show].map((v) => JSON.stringify(v)).join(", ")})`);
  const letters = got.slice(0, -1).map((g) => g.box), all = [Math.min, Math.min, Math.max, Math.max].map((f, i) => f(...letters.map((b) => b[i]))); // one frame for the four letters
  for (const [i, id] of caps.entries()) {
    const png = path.join(tmp, `${id}.png`), crop = id === "esc" ? frame(got[i].box, SHAPE.esc) : frame(all, SHAPE.letter);
    writeFileSync(png, Buffer.from(got[i].png, "base64"));
    for (const [size, width] of Object.entries(WIDTHS)) {
      const file = path.join(o.out, `${id}${size}.webp`);
      execFileSync("cwebp", ["-quiet", "-q", 88, "-alpha_q", "100", "-m", "6", "-sharp_yuv", "-crop", ...crop, "-resize", width, 0, png, "-o", file].map(String));
      console.log(`${id}${size}: ${width} px wide, ${statSync(file).size} bytes`);
    }
  }
} finally {
  await page.close();
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(0);
