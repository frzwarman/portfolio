#!/usr/bin/env node
// Gives the trackpad a display, for the world in which it is a guest's phone (film.mjs, the hall): a picture on a plane with
// round corners, a child of Lp_Trackpad, so that it travels with it; and the same picture, small, to some of the caps, which
// hold up phones of their own. They are far too small to see until a pose turns them on. And the ink on the end of esc, which
// shows it has checked in, like the stamp at a door (play.ts turns that on).
//
//   node tools/ballot.mjs public/models/mbp13.glb ballot.webp     (again with a new picture or another --indelible: only those change)
import { readFileSync } from "node:fs";
import { readAccessor, readGlb, writeGlb } from "./glb-io.mjs";
import { linear } from "./tokens.mjs";

const [file, picture] = process.argv.slice(2);
if (!file || !picture) throw new Error("usage: node tools/ballot.mjs <model.glb> <picture.webp>");
const NAME = "Lp_Ballot", glb = readGlb(file), { json, views } = glb, bytes = Uint8Array.from(readFileSync(picture));
const old = json.images.find((im) => im.name === "ballot");
if (old) views[old.bufferView] = bytes;
else {
  const view = (data) => (views.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)), json.bufferViews.push({ buffer: 0, byteLength: data.byteLength, byteOffset: 0 }) - 1);
  const accessor = (data, type, more) => json.accessors.push({ bufferView: view(data), componentType: data instanceof Uint16Array ? 5123 : 5126, count: data.length / { SCALAR: 1, VEC2: 2, VEC3: 3 }[type], type, ...more }) - 1;
  /** A flat card, w by h mm with corners of r, `y` over its middle. The picture is upright on it. */
  const card = (w, h, r, y, material) => {
    const rim = [];
    for (const [sx, sy, from] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]]) for (let i = 0; i <= 6; i++) {
      const a = ((from + i * 15) * Math.PI) / 180;
      rim.push([(sx * (w / 2 - r) + Math.cos(a) * r) / 1000, (sy * (h / 2 - r) + Math.sin(a) * r) / 1000]);
    }
    const points = [[0, 0], ...rim], [u, v] = [w / 1000, h / 1000];
    return {
      attributes: {
        POSITION: accessor(Float32Array.from(points.flatMap(([x, z]) => [x, y / 1000, -z])), "VEC3", { min: [-u / 2, y / 1000, -v / 2], max: [u / 2, y / 1000, v / 2] }),
        NORMAL: accessor(Float32Array.from(points.flatMap(() => [0, 1, 0])), "VEC3"),
        TEXCOORD_0: accessor(Float32Array.from(points.flatMap(([x, z]) => [x / u + 0.5, 0.5 - z / v])), "VEC2"),
      },
      indices: accessor(Uint16Array.from(rim.flatMap((_, i) => [0, i + 1, ((i + 1) % rim.length) + 1])), "SCALAR"),
      material,
    };
  };
  const lit = json.materials.push({ name: "Lp_BallotMat", doubleSided: true, emissiveFactor: [1, 1, 1], emissiveTexture: { index: json.textures.length }, pbrMetallicRoughness: { baseColorFactor: [0, 0, 0, 1], metallicFactor: 0, roughnessFactor: 0.2 } }) - 1;
  const dark = json.materials.findIndex((m) => m.name === "Lp_KeySoot"); // a small phone's frame; the big one's is the trackpad
  json.textures.push({ extensions: { EXT_texture_webp: { source: json.images.length } }, sampler: 0 });
  json.images.push({ name: "ballot", mimeType: "image/webp", bufferView: view(bytes) });
  const mesh = (name, ...primitives) => json.meshes.push({ name, primitives }) - 1;
  const hang = (parent, name, mesh, translation, rotation) => (json.nodes.find((n) => n.name === parent).children ??= []).push(json.nodes.push({ name, mesh, translation, rotation, scale: [0.001, 0.001, 0.001] }) - 1);
  const face = card(76, 125.3, 7.5, 0, lit); // the picture's 580 x 956
  hang("Lp_Trackpad", NAME, mesh(NAME, face), [0, 0.0017, 0], [0, Math.SQRT1_2, 0, Math.SQRT1_2]); // on its side: the phone's top is the trackpad's left
  const small = mesh(`${NAME}_small`, face, card(92, 146, 15, -2, dark));
  for (const cap of ["r1_06", "r1_10", "r1_13", "r2_02", "r2_07", "r2_10", "r3_02", "r3_05", "r2_04", "r3_09"]) hang(`Lp_Key_${cap}`, `${NAME}_${cap}`, small, [0, 0, 0], [0, 0, 0, 1]);

  // a skin over the right end of esc, cut off along a slant: every triangle of the cap, clipped there and lifted a hair
  const cap = json.meshes[json.nodes.find((n) => n.name === "Lp_Key_esc").mesh].primitives[0];
  const [at, up, tris] = [cap.attributes.POSITION, cap.attributes.NORMAL, cap.indices].map((i) => readAccessor(glb, i));
  const wet = [], over = (v) => v[0] + 0.2 * v[2] - 0.0054; // clear of the c
  for (let t = 0; t < tris.length; t += 3) {
    const three = [0, 1, 2].map((k) => [...at.slice(tris[t + k] * 3, tris[t + k] * 3 + 3), ...up.slice(tris[t + k] * 3, tris[t + k] * 3 + 3)]);
    const kept = three.flatMap((a, k) => {
      const b = three[(k + 1) % 3], [u, w] = [over(a), over(b)], cut = a.map((v, i) => v + ((b[i] - v) * u) / (u - w));
      return [...(u >= 0 ? [a] : []), ...(u >= 0 !== w >= 0 ? [cut] : [])];
    });
    for (let k = 2; k < kept.length; k++) wet.push(kept[0], kept[k - 1], kept[k]);
  }
  const skin = Float32Array.from(wet.flatMap((v) => [0, 1, 2].map((i) => v[i] + v[i + 3] * 0.00006))), side = (pick) => [0, 1, 2].map((i) => pick(...wet.map((_, k) => skin[k * 3 + i])));
  const ink = json.materials.push({ name: "Lp_Ink", doubleSided: true, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.45 } }) - 1;
  hang("Lp_Key_esc", "Lp_Ink", mesh("Lp_Ink", {
    attributes: { POSITION: accessor(skin, "VEC3", { min: side(Math.min), max: side(Math.max) }), NORMAL: accessor(Float32Array.from(wet.flatMap((v) => v.slice(3))), "VEC3") },
    indices: accessor(Uint16Array.from(wet.keys()), "SCALAR"),
    material: ink,
  }), [0, 0, 0], [0, 0, 0, 1]);
}
json.materials.find((m) => m.name === "Lp_Ink").pbrMetallicRoughness.baseColorFactor = [...linear("indelible", 18), 1]; // lighter than the hall's ground, or esc looks cut off before it
writeGlb(file, glb);
console.log(`ballot: ${picture} (${bytes.length} bytes) on Lp_Trackpad in ${file}`);
