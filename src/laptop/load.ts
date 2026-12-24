/**
 * Fetches and decodes everything the laptop scene draws: the show file (public/models/mbp13.json), the model it
 * names, the lighting panorama it names and the model's embedded images. The parsers are imported inside the
 * function, so importing this module adds nothing to the first view's JavaScript.
 */
import type { Model } from "@/paper-gl/glb";
import type { Show } from "@/paper-gl/show";

/** What createScene needs besides the canvas (SceneOptions without onState). */
export type LaptopAssets = {
  model: Model;
  show: Show;
  env: ImageBitmap;
  /** model.images decoded, by index; null where one failed to decode (the scene draws that slot white). */
  images: (ImageBitmap | null)[];
};

/** /models/* is cached for a day (next.config.mjs), so the show file and the model it names carry a version: bump it when either file changes. */
const VERSION = "?v=12";
export const SHOW_URL = `/models/mbp13.json${VERSION}`;

const get = (url: string) => fetch(url).then((r) => (r.ok ? r : Promise.reject(new Error(`${url}: ${r.status}`))));
// the shaders expect straight alpha and the file's own colour values
const bitmap = (b: Blob) => createImageBitmap(b, { premultiplyAlpha: "none", colorSpaceConversion: "none" });

/** Rejects with an Error naming the file when a fetch fails or the show file does not fit the model. */
export async function loadLaptop(showUrl = SHOW_URL): Promise<LaptopAssets> {
  const [{ parseGlb }, { prepareShow }, file] = await Promise.all([
    import("@/paper-gl/glb"),
    import("@/paper-gl/show"),
    get(showUrl).then((r) => r.json()),
  ]);
  const [buf, envBlob] = await Promise.all([get(file.model + VERSION).then((r) => r.arrayBuffer()), get(file.env.src).then((r) => r.blob())]);
  const model = parseGlb(buf);
  const show = prepareShow(file, model);
  const [env, images] = await Promise.all([
    bitmap(envBlob),
    Promise.all(model.images.map((im) => bitmap(new Blob([im.bytes], { type: im.mime })).catch(() => null))),
  ]);
  return { model, show, env, images };
}
