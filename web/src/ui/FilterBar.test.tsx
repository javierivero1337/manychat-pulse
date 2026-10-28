import { PAGE_WINDOWS, type FilterPage } from "@api/filters";
import type { FilterEcho } from "@api/types";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useListFilter } from "@/lib/filters";
import { FilterBar, NoMatches } from "./FilterBar";

const COUNTS: FilterEcho["areaCounts"] = { Agent: 7, "Grok Bot": 12, Billing: 0 };

function Probe() {
  return <output data-testid="search">{useLocation().search}</output>;
}

/** The filter hook wired to the bar, echoing back what the server would. */
function Harness({ page }: { page: FilterPage }) {
  const [filter, setFilter, clear] = useListFilter(page);
  const echo = { filter, windows: PAGE_WINDOWS[page], areaCounts: COUNTS };
  return (
    <>
      <FilterBar echo={echo} onChange={setFilter} />
      <NoMatches echo={echo} onClear={clear} />
      <Probe />
    </>
  );
}

const renderAt = (page: FilterPage, url = "/") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Harness page={page} />
    </MemoryRouter>,
  );

const search = () => screen.getByTestId("search").textContent;

afterEach(() => vi.useRealTimers());

describe("FilterBar", () => {
  it("chips toggle the area in the URL, busiest first, empty areas hidden", async () => {
    const user = userEvent.setup();
    renderAt("escalations");
    const chips = screen.getAllByRole("button", { pressed: false }).map((b) => b.textContent);
    expect(chips).toEqual(["Grok Bot12", "Agent7"]);
    expect(screen.getByRole("button", { name: /All areas/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: /Billing/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: /Agent/ }));
    expect(search()).toBe("?area=Agent");
    expect(screen.getByRole("button", { name: /Agent/ })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: /Agent/ }));
    expect(search()).toBe("");
  });

  it("keeps a selected area with nothing left so it can be turned off", () => {
    renderAt("escalations", "/?area=Billing");
    expect(screen.getByRole("button", { name: /Billing/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows the window toggle only when the page offers more than one", async () => {
    const user = userEvent.setup();
    renderAt("feature-requests");
    expect(screen.getByRole("radiogroup", { name: "Time window" })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Last 30 days" }));
    expect(search()).toBe("?window=30d");
    // The default window stays out of the URL.
    await user.click(screen.getByRole("radio", { name: "Last 90 days" }));
    expect(search()).toBe("");
  });

  it("hides the window toggle on a page with one window", () => {
    render(
      <MemoryRouter>
        <FilterBar echo={{ filter: { area: null, window: "7d", q: "" }, windows: ["7d"], areaCounts: {} }} onChange={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("radiogroup", { name: "Time window" })).toBeNull();
  });

  it("search waits for a pause in typing, and Escape clears it", () => {
    vi.useFakeTimers();
    renderAt("triage");
    const input = screen.getByRole("searchbox", { name: "Search titles and summaries" });
    fireEvent.change(input, { target: { value: "  tab freeze " } });
    expect(search()).toBe("");
    act(() => vi.advanceTimersByTime(250));
    expect(search()).toBe("?q=tab+freeze");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(search()).toBe("");
    expect(input).toHaveValue("");
  });

  it("clear filters resets area, window and search", async () => {
    const user = userEvent.setup();
    renderAt("docs-gaps", "/?area=Agent&window=7d&q=mcp");
    expect(screen.getByRole("searchbox")).toHaveValue("mcp");
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(search()).toBe("");
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(screen.getByRole("button", { name: /All areas/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("no matches names the filter and only the ways out that exist", () => {
    const echo = (over: object) => ({ filter: { area: null, window: "7d" as const, q: "", ...over }, windows: PAGE_WINDOWS.escalations, areaCounts: {} });
    const { rerender } = render(<NoMatches echo={echo({ q: "zzzz" })} onClear={() => {}} />);
    expect(screen.getByText("No titles or summaries contain “zzzz” in the last 7 days. Try other words.")).toBeInTheDocument();
    rerender(<NoMatches echo={echo({ area: "Agent", window: "24h" })} onClear={() => {}} />);
    expect(screen.getByText("Nothing in Agent in the last 24 h. Try all areas or the last 7 days.")).toBeInTheDocument();
  });
});
