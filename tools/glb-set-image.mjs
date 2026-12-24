#!/usr/bin/env node
// Swaps one embedded image of a GLB in place, keeping everything else (nodes, materials, COLOR_0, other images).
//
//   node tools/glb-set-image.mjs public/models/mbp13.glb win_takar new-picture.webp
//
// The image is found by its glTF name (the laptop's: win_arus, win_forma, win_pixy, win_siteos, win_takar, stk_*). The new file
// must be the same format as the old one (the material's texture says EXT_texture_webp); its size may differ, but
// keep the aspect ratio of the window it lands on.
import { readFileSync } from "node:fs";
import { readGlb, writeGlb } from "./glb-io.mjs";

const [file, name, picture] = process.argv.slice(2);
if (!file || !name || !picture) {
  console.error("usage: node tools/glb-set-image.mjs <model.glb> <image name> <picture.webp>");
  process.exit(1);
}
const glb = readGlb(file);
const images = glb.json.images ?? [];
const image = images.find((im) => im.name === name);
if (!image) throw new Error(`${file} has no image "${name}"; it has ${images.map((im) => im.name).join(", ")}`);
const bytes = readFileSync(picture);
const MAGIC = { "image/webp": (b) => b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP", "image/png": (b) => b.readUInt32BE(0) === 0x89504e47, "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 };
const check = MAGIC[image.mimeType];
if (!check || !check(bytes)) throw new Error(`${picture} is not ${image.mimeType}, the format of "${name}"`);
if (images.some((im) => im !== image && im.bufferView === image.bufferView)) throw new Error(`"${name}" shares its bytes with another image`);
glb.views[image.bufferView] = Uint8Array.from(bytes);
writeGlb(file, glb);
console.log(`glb-set-image: ${name} <- ${picture} (${bytes.length} bytes) in ${file}`);
