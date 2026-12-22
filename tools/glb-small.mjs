/*
 * What a small picture needs of public/models/mbp13.glb, by the parts' own names:
 *  - the chip's letters are the mark on the laptop's screen, lighter and spaced, and large on the die;
 *  - the base plate's inner wall leans in by half a millimetre: upright it was thinner than a pixel from above, and broke into dashes.
 * usage: node tools/glb-small.mjs   (running it twice changes nothing). Raise VERSION in src/laptop/load.ts after a run.
 */
import { readAccessor, readGlb, writeGlb } from "./glb-io.mjs";

const FILE = new URL("../public/models/mbp13.glb", import.meta.url).pathname;
const WIDE = 0.0098, LEAN = 0.0005; // metres: the letters across a die of 12.5 mm, and the wall's foot
const glb = readGlb(FILE), { json, views } = glb;
const prim = (node, material) => json.meshes[json.nodes.find((n) => n.name === node).mesh].primitives.find((p) => json.materials[p.material].name === material);
/** The accessor's numbers, and a way to put others in their place. Every accessor of this model has a view to itself. */
const read = (i) => Array.from(readAccessor(glb, i));
const write = (i, numbers, Kind = Float32Array, width = 3) => {
  views[json.accessors[i].bufferView] = new Uint8Array(Kind.from(numbers).buffer);
  json.accessors[i].count = numbers.length / width;
};

// the letters: the mark is a plate with its letters after it, read from below with its top at +z; the die is read from above, top at -z
{
  const mark = prim("Lp_ScreenMark", "Lp_FwMark"), ink = prim("Lp_SoC_Die", "Lp_DieInk");
  const from = read(mark.attributes.POSITION), first = 28, points = from.slice(first * 3);
  const xs = points.filter((_, i) => i % 3 === 0), k = WIDE / (Math.max(...xs) - Math.min(...xs)), y = read(ink.attributes.POSITION)[1];
  const placed = points.map((v, i) => [v * k, y, -v * k][i % 3]), n = placed.length / 3;
  const { attributes: a } = ink, shade = read(a.COLOR_0).slice(0, 4), axis = (f) => [0, 1, 2].map((c) => f(...placed.filter((_, i) => i % 3 === c)));
  write(a.POSITION, placed);
  Object.assign(json.accessors[a.POSITION], { min: axis(Math.min), max: axis(Math.max) });
  write(a.NORMAL, placed.map((_, i) => +(i % 3 === 1)));
  write(a.TEXCOORD_0, Array(n * 2).fill(0), Float32Array, 2);
  write(a.COLOR_0, Array(n).fill(shade).flat(), Uint8Array, 4);
  write(ink.indices, read(mark.indices).filter((i) => i >= first).map((i) => i - first), Uint16Array, 1);
}

// the wall: its upper edge says where it stands and which way is in
{
  const { attributes: a } = prim("Lp_BottomCase", "Lp_Alu"), P = read(a.POSITION), N = read(a.NORMAL), top = json.accessors[a.POSITION].max[1];
  const at = (i) => `${P[i].toFixed(6)} ${P[i + 2].toFixed(6)}`, upright = (i) => Math.abs(N[i + 1]) < 0.01, wall = new Map();
  for (let i = 0; i < P.length; i += 3) if (upright(i) && P[i + 1] > top - 1e-5 && P[i] * N[i] + P[i + 2] * N[i + 2] < 0) wall.set(at(i), [N[i], N[i + 2]]);
  const floor = Math.max(...P.filter((v, i) => i % 3 === 1 && v < top - 1e-5 && wall.has(at(i - 1)))), up = LEAN / (top - floor);
  for (let i = 0; i < P.length; i += 3) {
    const inward = wall.get(at(i));
    if (!inward) continue;
    if (upright(i)) [N[i], N[i + 1], N[i + 2]] = [inward[0], up, inward[1]].map((v) => v / Math.hypot(1, up));
    if (P[i + 1] < top - 1e-5) (P[i] += inward[0] * LEAN), (P[i + 2] += inward[1] * LEAN);
  }
  write(a.POSITION, P);
  write(a.NORMAL, N);
  console.log(`wall: ${wall.size} points`);
}
writeGlb(FILE, glb);
