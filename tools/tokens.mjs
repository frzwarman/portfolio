// The site's colours for the scripts that build the laptop, read out of src/styles/tokens.css: as CSS writes them, and as the
// linear red, green and blue that glTF factors are in. `lift` moves a colour's lightness, in %.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/styles/tokens.css"), "utf8"); // no new URL(): the tests' bundler rewrites it
function lch(token, lift = 0) {
  const found = css.match(new RegExp(`--${token}:\\s*oklch\\(([\\d.]+)% ([\\d.]+) ([\\d.]+)\\)`));
  if (!found) throw new Error(`tokens.css has no --${token} in oklch()`);
  const [l, c, h] = found.slice(1).map(Number);
  return [l + lift, c, h];
}
export const oklch = (token, lift) => { const [l, c, h] = lch(token, lift); return `oklch(${l}% ${c} ${h})`; };
export function linear(token, lift) {
  const [l, c, h] = lch(token, lift), a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
  const [x, y, z] = [[0.3963377774, 0.2158037573], [-0.1055613458, -0.0638541728], [-0.0894841775, -1.291485548]].map(([p, q]) => (l / 100 + p * a + q * b) ** 3);
  return [[4.0767416621, -3.3077115913, 0.2309699292], [-1.2684380046, 2.6097574011, -0.3413193965], [-0.0041960863, -0.7034186147, 1.707614701]].map(([p, q, r]) => +Math.min(1, Math.max(0, p * x + q * y + r * z)).toFixed(4));
}
