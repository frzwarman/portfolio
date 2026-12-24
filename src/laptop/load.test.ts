import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BEATS } from "./beats";
import { loadLaptop, SHOW_URL } from "./load";

/** The model's URL as it is asked for: the show file's name for it plus the loader's version (/models/* is cached for a day). */
const MODEL = `/models/mbp13.glb${SHOW_URL.slice(SHOW_URL.indexOf("?"))}`;

/** Serves /models/* from public/ the way the dev server does (the query is ignored); anything else is a 404. */
function serveFromDisk(missing: string[] = []) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    if (missing.includes(url)) return new Response(null, { status: 404 });
    try {
      return new Response(readFileSync(path.join(process.cwd(), "public", url.split("?")[0])));
    } catch {
      return new Response(null, { status: 404 });
    }
  });
  return asked;
}

afterEach(() => vi.unstubAllGlobals());

describe("loadLaptop", () => {
  it("fetches the show file, the model and the panorama, and decodes every image", async () => {
    const asked = serveFromDisk();
    const decoded: unknown[] = [];
    vi.stubGlobal("createImageBitmap", async (b: Blob) => (decoded.push(b), { width: 1, height: 1, close() {} }));

    const got = await loadLaptop();

    expect(asked.sort()).toEqual(["/models/mbp13-env.png", MODEL, SHOW_URL]);
    expect(got.model.nodes).toHaveLength(149);
    expect(got.show.beats).toHaveLength(Object.keys(BEATS).length);
    expect(got.show.anchors["win.takar.tl"]).toBeDefined();
    expect(got.images).toHaveLength(10);
    expect(got.images.every((im) => im !== null)).toBe(true);
    expect(got.env).toBeDefined();
    expect(decoded).toHaveLength(1 + 10);
  });

  it("keeps going when one model image fails to decode: that slot is null", async () => {
    serveFromDisk();
    let n = 0;
    vi.stubGlobal("createImageBitmap", async () => {
      if (++n === 3) throw new Error("bad image");
      return { width: 1, height: 1, close() {} };
    });
    const got = await loadLaptop();
    expect(got.images.filter((im) => im === null)).toHaveLength(1);
  });

  it("rejects with the URL when a file is missing", async () => {
    serveFromDisk([MODEL]);
    vi.stubGlobal("createImageBitmap", async () => ({}));
    await expect(loadLaptop()).rejects.toThrow(`${MODEL}: 404`);
  });
});
