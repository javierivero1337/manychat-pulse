import type { FeatureRequestsView } from "@api/types";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VerdictChip } from "@/ui";
import { FeatureRequests } from "./FeatureRequests";

const recent = new Date(Date.now() - 3 * 3600_000).toISOString();
const body: FeatureRequestsView = {
  generatedAt: new Date().toISOString(),
  total: 30,
  repeated: 7,
  historyFrom: "2026-08-02T10:00:00.000Z",
  backfillDone: true,
  filter: { area: null, window: "90d", q: "" },
  windows: ["90d", "30d", "14d"],
  areaCounts: {},
  rows: [
    { clusterId: 4, label: "Per-project model defaults", labeled: true, area: "Agent", threadCount: 6, likes: 40, recentThreads: 3, lastThreadAt: recent, verdict: "missing", score: 20 },
    { clusterId: 9, label: "Raw title of a thread", labeled: false, area: "Tab", threadCount: 2, likes: 0, recentThreads: 0, lastThreadAt: recent, verdict: null, score: 2 },
  ],
};

afterEach(() => vi.unstubAllGlobals());

function show(view: FeatureRequestsView) {
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(view), { status: 200 }));
  render(
    <MemoryRouter>
      <FeatureRequests />
    </MemoryRouter>,
  );
}

describe("FeatureRequests", () => {
  it("ranked with rank column", async () => {
    show(body);
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("7 requests asked more than once · the most asked 6 times");
    const rows = screen.getAllByRole("listitem");
    expect(within(rows[0]!).getByText("1")).toBeInTheDocument();
    expect(within(rows[0]!).getByRole("button", { name: "Per-project model defaults" })).toBeInTheDocument();
    expect(within(rows[0]!).getByText("Asked 3 times in 14 days")).toBeInTheDocument();
    expect(within(rows[1]!).getByText("Not labeled yet")).toBeInTheDocument();
    expect(screen.getByText("Top 2 of 30")).toBeInTheDocument();
    expect(screen.queryByText(/still loading 90 days/)).toBeNull();
  });

  it("backfill note while loading", async () => {
    show({ ...body, backfillDone: false });
    expect(await screen.findByText("History so far reaches back to Aug 2; Pulse is still loading 90 days.")).toBeInTheDocument();
  });

  it("feature verdict words", async () => {
    show(body);
    expect(await screen.findByText("Not in the docs")).toBeInTheDocument();
    render(<VerdictChip verdict="covered" kind="feature" />);
    expect(screen.getByText("Already possible")).toBeInTheDocument();
  });

  it("filtered to nothing offers to clear filters", async () => {
    show({ ...body, filter: { area: "Agent", window: "30d", q: "mcp" }, total: 0, rows: [] });
    expect(await screen.findByText("Nothing matches these filters")).toBeInTheDocument();
    expect(screen.getByText(/in the last 30 days, with duplicates/)).toBeInTheDocument();
  });
});
