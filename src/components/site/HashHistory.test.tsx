import { render } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HashHistory } from "./HashHistory";

const replace = vi.fn();
const router = { replace }; // one object, as Next's is: a new one each render would restart the effect and forget the remembered state
vi.mock("next/navigation", () => ({ usePathname: vi.fn(() => "/"), useRouter: () => router }));

// Next's router does nothing on Back to a history entry without its state, and a plain hash link makes such an entry:
// jump with the bar, open a case study, press Back, and the study stayed on screen under the home address
describe("HashHistory", () => {
  const tree = { __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: ["", {}] };
  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(usePathname).mockReturnValue("/");
    replace.mockClear();
    history.replaceState(null, "", "/");
  });

  it("gives the entry a plain hash link makes the router state of the page it is on", () => {
    vi.useFakeTimers();
    history.replaceState(tree, "", "/");
    const { container } = render(
      <>
        <HashHistory />
        <a href="/#takar">
          <span>Takar</span>
        </a>
      </>,
    );
    container.querySelector("span")!.click();
    vi.runAllTimers(); // jsdom follows a link, and fires popstate, on later tasks
    expect(location.hash).toBe("#takar");
    expect(history.state).toEqual(tree);
    expect(replace).not.toHaveBeenCalled();
  });

  it("leaves alone an entry the router made, and a click that goes nowhere", () => {
    vi.useFakeTimers();
    history.replaceState(tree, "", "/");
    const { container } = render(
      <>
        <HashHistory />
        <button type="button">Copy</button>
      </>,
    );
    container.querySelector("button")!.click();
    window.dispatchEvent(new PopStateEvent("popstate", { state: { __NA: true, other: 1 } }));
    vi.runAllTimers();
    expect(history.state).toEqual(tree);
    expect(replace).not.toHaveBeenCalled();
  });

  it("never writes one page's state onto an entry of another page", () => {
    vi.useFakeTimers();
    history.replaceState(tree, "", "/");
    const page = () => (
      <>
        <HashHistory />
        <a href="/#takar">Takar</a>
      </>
    );
    const { container, rerender } = render(page());
    container.querySelector("a")!.click();
    vi.runAllTimers(); // the home page's state is now the one remembered
    vi.mocked(usePathname).mockReturnValue("/projects/takar");
    rerender(page()); // the router moved on to a case study
    history.replaceState(null, "", "/projects/takar#result"); // a hash typed into the address bar there
    window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
    expect(history.state).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it("leaves an entry alone when the event carries the router's state, and after it is unmounted", () => {
    history.replaceState(null, "", "/#arus");
    vi.mocked(usePathname).mockReturnValue("/projects/arus");
    const { unmount } = render(<HashHistory />);
    window.dispatchEvent(new PopStateEvent("popstate", { state: tree })); // the router handles this one
    expect(replace).not.toHaveBeenCalled();
    unmount();
    window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
    expect(replace).not.toHaveBeenCalled();
    expect(history.state).toBeNull();
  });

  it("sends the router to the address on Back to an entry without state while another page is showing", () => {
    vi.mocked(usePathname).mockReturnValue("/projects/siteos"); // what is on screen
    history.replaceState(null, "", "/?from=bar#siteos"); // where Back has just landed
    render(<HashHistory />);
    window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
    expect(replace).toHaveBeenCalledWith("/?from=bar#siteos");
    expect(history.state).toBeNull();
  });
});
