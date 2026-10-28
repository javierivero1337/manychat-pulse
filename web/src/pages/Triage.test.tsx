import type { TriageView } from "@api/types";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_THREADS } from "./design-samples";
import { Triage } from "./Triage";

const reply = { markdown: "Thanks for the report.", cited: [{ title: "Reporting a bug", url: "https://cursor.com/help/troubleshooting/reporting-bugs" }] };

const body: TriageView = {
  generatedAt: new Date().toISOString(),
  filter: { area: null, window: "7d", q: "" },
  windows: ["7d", "24h"],
  areaCounts: {},
  total: 9,
  missingAll: 4,
  threads: [
    { ...SAMPLE_THREADS[0]!, missing: ["requestId", "version", "os"], reply },
    { ...SAMPLE_THREADS[1]!, missing: ["version"], reply },
  ],
};

afterEach(() => vi.unstubAllGlobals());

function show(view: TriageView) {
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(view), { status: 200 }));
  render(
    <MemoryRouter>
      <Triage />
    </MemoryRouter>,
  );
}

describe("Triage", () => {
  it("headline counts threads", async () => {
    show(body);
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("9 bug reports are missing details · 4 have none of them");
  });

  it("chips name each missing field", async () => {
    show(body);
    expect(await screen.findByText("Needs request ID")).toBeInTheDocument();
    expect(screen.getByText("Needs OS")).toBeInTheDocument();
    expect(screen.getAllByText("Needs version")).toHaveLength(2);
    expect(screen.getByText("Top 2 of 9")).toBeInTheDocument();
  });

  it("empty state", async () => {
    show({ ...body, total: 0, missingAll: 0, threads: [] });
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Every recent bug report has what support needs");
    expect(screen.getByText("Nothing to ask for")).toBeInTheDocument();
  });

  it("filtered to nothing offers to clear filters", async () => {
    show({ ...body, filter: { area: "Agent", window: "24h", q: "mcp" }, total: 0, missingAll: 0, threads: [] });
    expect(await screen.findByText("Nothing matches these filters")).toBeInTheDocument();
    expect(screen.queryByText("Nothing to ask for")).toBeNull();
  });
});
