import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config.mjs";

describe("redirects", () => {
  it("keeps the old URLs working", async () => {
    const redirects = await nextConfig.redirects!();
    expect(redirects.map(({ source, destination }) => [source, destination])).toEqual(
      expect.arrayContaining([
        ["/projects/meja", "/projects/takar"],
        ["/Contact", "/#contact"],
        ["/Education", "/#about"],
        ["/Skills", "/#about"],
      ]),
    );
  });
});
