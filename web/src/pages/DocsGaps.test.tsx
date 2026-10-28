import type { DocsGapsView, DocsGapView } from "@api/types";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocsGaps } from "./DocsGaps";

const gap = (clusterId: number, verdict: DocsGapView["verdict"], label: string): DocsGapView => ({
  clusterId, label, area: "Grok Bot", threadCount: 4, lastThreadAt: new Date().toISOString(), verdict,
  reason: "Because.", cited: verdict === "missing" ? [] : [{ title: "Grok Bot computer", url: "https://cursor.com/help/grok-bot/computer-recovery" }],
  hasArticle: verdict !== "covered", score: 4,
});

const body: DocsGapsView = {
  generatedAt: new Date().toISOString(),
  counts: { missing: 2, stale: 0, covered: 1, pending: 3 },
  freshness: { synthOkAt: new Date().toISOString(), latestBreakdownAt: new Date(Date.now() - 9 * 60_000).toISOString() },
  gaps: [gap(1, "missing", "Bot computer frozen"), gap(2, "missing", "Teams trigger silent"), gap(3, "covered", "Reset steps")],
  filter: { area: null, window: "14d", q: "" },
  windows: ["14d", "7d"],
  areaCounts: {},
};

function show(b: DocsGapsView = body) {
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(b), { status: 200 }));
  render(
    <MemoryRouter>
      <DocsGaps />
    </MemoryRouter>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("DocsGaps", () => {
  it("headline counts missing", async () => {
    show();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("3 recurring issues · 2 have no help article");
  });

  it("covered below the divider", async () => {
    show();
    const divider = await screen.findByRole("heading", { name: "Covered by the docs" });
    const covered = screen.getByRole("button", { name: "Reset steps" });
    const missing = screen.getByRole("button", { name: "Teams trigger silent" });
    expect(divider.compareDocumentPosition(covered) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(divider.compareDocumentPosition(missing) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(screen.getByRole("link", { name: "Grok Bot computer" })).toHaveAttribute("href", "https://cursor.com/help/grok-bot/computer-recovery");
  });

  it("pending footnote", async () => {
    show();
    expect(await screen.findByText("3 more issues are waiting for a breakdown.")).toBeInTheDocument();
  });

  it("filtered to nothing offers to clear filters", async () => {
    show({ ...body, filter: { area: "Agent", window: "7d", q: "mcp" }, gaps: [] });
    expect(await screen.findByText("Nothing matches these filters")).toBeInTheDocument();
    expect(screen.getByText(/from the last 7 days\. Opus/)).toBeInTheDocument();
  });
});
