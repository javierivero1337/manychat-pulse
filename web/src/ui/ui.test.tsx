import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_BURST_MATCHED, SAMPLE_INCIDENTS, SAMPLE_NOW, SAMPLE_THREADS, SAMPLE_VOLUME } from "@/pages/design-samples";
import { DraftPanel } from "./DraftPanel";
import { Stat } from "./Stat";
import { ThreadRow } from "./ThreadRow";
import { Timeline } from "./Timeline";
import { VerdictChip } from "./VerdictChip";

function stubMatchMedia(reduced: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduced && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

afterEach(() => vi.unstubAllGlobals());

describe("design system", () => {
  it("VerdictChip says its verdict in words", () => {
    render(
      <>
        <VerdictChip verdict="missing" />
        <VerdictChip verdict="stale" />
        <VerdictChip verdict="covered" />
      </>,
    );
    for (const t of ["No help article", "Docs out of date", "Covered by the docs"]) expect(screen.getByText(t)).toBeInTheDocument();
  });

  it("Stat shows final value under reduced motion", () => {
    stubMatchMedia(true);
    render(<Stat label="Waiting 4h+" value={12} />);
    expect(screen.getByTestId("stat-value")).toHaveTextContent("12");
    expect(screen.getByText("Waiting 4h+")).toBeInTheDocument();
  });

  it("DraftPanel copies to clipboard", async () => {
    stubMatchMedia(false);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<DraftPanel title="Suggested reply" markdown={"Hello **there**"} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy draft" }));
    });
    expect(writeText).toHaveBeenCalledWith("Hello **there**");
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("ThreadRow is a link with accessible name", () => {
    stubMatchMedia(false);
    const onOpen = vi.fn();
    const thread = SAMPLE_THREADS[1];
    render(<ThreadRow thread={thread} now={SAMPLE_NOW} onOpen={onOpen} />);
    const link = screen.getByRole("link", { name: /Cursor completely broken after trying to update, Bug reports, opened 6 hours ago/ });
    expect(link).toHaveAttribute("href", thread.url);
    fireEvent.click(link);
    expect(onOpen).toHaveBeenCalledWith(thread);
    fireEvent.click(link, { metaKey: true });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("Timeline bars are focusable", () => {
    stubMatchMedia(false);
    render(<Timeline volume={SAMPLE_VOLUME} incidents={SAMPLE_INCIDENTS} />);
    const bars = screen.getAllByRole("button");
    expect(bars).toHaveLength(48);
    // One tab stop (the latest hour); the rest are reachable with the arrow keys.
    expect(bars.filter((b) => b.tabIndex === 0)).toHaveLength(1);
    expect(bars[47]).toHaveAttribute("tabindex", "0");
    bars[47].focus();
    fireEvent.keyDown(bars[47], { key: "ArrowLeft" });
    expect(document.activeElement).toBe(bars[46]);
    fireEvent.keyDown(bars[46], { key: "Home" });
    expect(document.activeElement).toBe(bars[0]);
    expect(bars[0]).toHaveAccessibleName(/\d+ threads?/);
    expect(screen.getByRole("link", { name: "Elevated errors for Grok Bot computers" })).toBeInTheDocument();
  });

  it("Timeline draws a bracket with its lead time", () => {
    stubMatchMedia(false);
    const { container } = render(<Timeline volume={SAMPLE_VOLUME} incidents={SAMPLE_INCIDENTS} bursts={[SAMPLE_BURST_MATCHED]} />);
    expect(screen.getByText("40 min ahead of status page")).toBeInTheDocument();
    expect(screen.getAllByTestId("lead-bracket")).toHaveLength(1);
    expect(container.querySelector("figcaption")).toHaveTextContent("Grok Bot burst of 9 threads");
  });
});
