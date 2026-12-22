import { render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { About } from "@/components/home/About";

vi.mock("@/components/home/AboutDeskLayer", () => {
  throw new Error("ChunkLoadError: Loading chunk failed"); // the connection dropped, or a new version went live meanwhile
});

it("keeps the page when a part that comes later does not arrive", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  render(
    <main>
      <h1>The page</h1>
      <About />
    </main>,
  );
  await waitFor(() => expect(document.getElementById("about-panel")).toHaveAttribute("hidden")); // nor does it keep the room free for it
  expect(screen.getByRole("heading", { name: "The page" })).toBeInTheDocument();
  expect(screen.getByRole("img", { name: /^A desk in an apartment at night/ })).toBeInTheDocument();
});
