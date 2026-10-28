import type { NowView } from "@api/types";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NowState } from "@/lib/api";
import { SAMPLE_BURST_AHEAD, SAMPLE_BURST_NEVER, SAMPLE_INCIDENTS, SAMPLE_MODULES, SAMPLE_THREADS, SAMPLE_VOLUME } from "./design-samples";
import { headline, Now } from "./Now";

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

function fixture(forumAgeMin: number): NowView {
  return {
    generatedAt: new Date().toISOString(),
    sources: [
      { source: "forum", lastOkAt: minutesAgo(forumAgeMin), lastError: null, lastErrorAt: null },
      { source: "status", lastOkAt: minutesAgo(1), lastError: null, lastErrorAt: null },
      { source: "docs", lastOkAt: minutesAgo(60), lastError: null, lastErrorAt: null },
    ],
    stats: { threads24h: 53, waiting4h: 7, activeIncidents: 1, grokShare24h: 0.38 },
    topArea2h: { area: "Grok Bot", count: 9 },
    volume: SAMPLE_VOLUME,
    incidents: SAMPLE_INCIDENTS,
    waiting: SAMPLE_THREADS,
    bursts: [],
    modules: [],
  };
}

const state = (data: NowView): NowState => ({ data, error: null, loading: false, refresh: () => {} });

function renderNow(data: NowView) {
  return render(
    <MemoryRouter>
      <Now state={state(data)} />
    </MemoryRouter>,
  );
}

describe("Now", () => {
  beforeEach(() => {
    // Reduced motion: stats render their final value, no count-up.
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  });

  it("renders stats from fixture", () => {
    renderNow(fixture(1));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Grok Bot: 9 threads in the last 2 h · 1 active incident");
    const values = screen.getAllByTestId("stat-value").map((el) => el.textContent);
    expect(values).toEqual(["53", "7", "1", "38%"]);
    expect(screen.getAllByRole("link", { name: /opened/ })).toHaveLength(SAMPLE_THREADS.length);
    expect(screen.getByText("Oldest 3 of 7 · 4 h or more")).toBeInTheDocument();
    expect(screen.queryByText(/may be too/)).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Data is fresh" })).toBeInTheDocument();
  });

  it("stale notice when forum old", () => {
    renderNow(fixture(14));
    expect(screen.getByText("Forum data 14 minutes old")).toBeInTheDocument();
    expect(screen.getByText("Forum polling is behind; numbers below may be too.")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Data is stale" })).toBeInTheDocument();
  });

  it("headline falls back to 24 h volume when no area is busy", () => {
    const d = fixture(1);
    expect(headline({ ...d, topArea2h: { area: "Plugins", count: 1 }, stats: { ...d.stats, activeIncidents: 0 } })).toEqual({
      lead: "53 new threads in the last 24 h",
      tail: "7 waiting on staff",
      tone: "warm",
    });
  });

  it("headline leads with a live burst", () => {
    renderNow({ ...fixture(1), bursts: [SAMPLE_BURST_AHEAD] });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Tab: 5 similar threads in 2 h · Ahead of status page · 1 h 12 min and counting",
    );
    // A burst that ended long ago doesn't take the headline.
    expect(headline({ ...fixture(1), bursts: [SAMPLE_BURST_NEVER] }).lead).toBe("Grok Bot: 9 threads in the last 2 h");
  });

  it("seven module lines in nav order", () => {
    renderNow({ ...fixture(1), modules: SAMPLE_MODULES });
    const section = screen.getByRole("heading", { name: "Across Pulse" }).closest("section")!;
    const links = within(section).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "/incidents", "/escalations", "/docs-gaps", "/triage", "/regressions", "/feature-requests", "/trends",
    ]);
    expect(links[1]).toHaveTextContent("Escalations56 open support threads, ranked · 5 are part of an outage");
    expect(within(links[1]!).getAllByText("Outage")).not.toHaveLength(0);
    // Neutral modules carry no chip.
    expect(within(links[4]!).queryByText("Regressed")).toBeNull();
  });

  it("error module text", () => {
    renderNow({ ...fixture(1), modules: SAMPLE_MODULES });
    const trends = screen.getByRole("link", { name: /^Trends/ });
    expect(trends).toHaveTextContent("TrendsUnavailable right now");
    expect(within(trends).queryByText("Rising")).toBeNull();
  });
});
