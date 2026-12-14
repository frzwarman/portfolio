import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadLaptop } from "./load";

/** Serves /models/* from public/ the way the dev server does; anything else is a 404. */
function serveFromDisk(missing: string[] = []) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    if (missing.includes(url)) return new Response(null, { status: 404 });
    try {
      return new Response(readFileSync(path.join(process.cwd(), "public", url)));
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

    expect(asked.sort()).toEqual(["/models/mbp13-env.png", "/models/mbp13.glb", "/models/mbp13.json"]);
    expect(got.model.nodes).toHaveLength(137);
    expect(got.show.beats).toHaveLength(18);
    expect(got.show.anchors["win.takar.tl"]).toBeDefined();
    expect(got.images).toHaveLength(8);
    expect(got.images.every((im) => im !== null)).toBe(true);
    expect(got.env).toBeDefined();
    expect(decoded).toHaveLength(1 + 8);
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
    serveFromDisk(["/models/mbp13.glb"]);
    vi.stubGlobal("createImageBitmap", async () => ({}));
    await expect(loadLaptop()).rejects.toThrow("/models/mbp13.glb: 404");
  });
});
