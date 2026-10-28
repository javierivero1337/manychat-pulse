import type { IncidentsView } from "@api/types";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_BURST_AHEAD, SAMPLE_BURST_MATCHED, SAMPLE_INCIDENTS } from "./design-samples";
import { Incidents } from "./Incidents";

function serve(body: IncidentsView) {
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }));
}

const view = (over: Partial<IncidentsView>): IncidentsView => ({
  generatedAt: new Date().toISOString(), bursts: [], quietIncidents: [],
  filter: { area: null, window: "7d", q: "" }, windows: ["7d", "24h"], areaCounts: {}, ...over,
});

function renderPage() {
  return render(
    <MemoryRouter>
      <Incidents />
    </MemoryRouter>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("Incidents", () => {
  it("renders bursts with lead time", async () => {
    serve(view({ bursts: [SAMPLE_BURST_AHEAD, SAMPLE_BURST_MATCHED] }));
    renderPage();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("2 bursts in 7 days · 2 hit the forum before the status page");
    expect(screen.getByText("40 min ahead of status page")).toBeInTheDocument();
    expect(screen.getByText("Ahead of status page · 1 h 12 min and counting")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: SAMPLE_BURST_MATCHED.title })).toBeInTheDocument();
  });

  it("empty state when no bursts", async () => {
    serve(view({}));
    renderPage();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("No bursts in 7 days");
    expect(screen.getByText("No bursts in the last 7 days")).toBeInTheDocument();
  });

  it("quiet incidents listed", async () => {
    serve(view({ quietIncidents: SAMPLE_INCIDENTS }));
    renderPage();
    expect(await screen.findByRole("heading", { name: "Quiet in the forum" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: SAMPLE_INCIDENTS[1].name })).toBeInTheDocument();
  });

  it("filtered to nothing offers to clear filters", async () => {
    serve(view({ filter: { area: "Agent", window: "24h", q: "mcp" } }));
    renderPage();
    expect(await screen.findByText("Nothing matches these filters")).toBeInTheDocument();
  });

  it("empty default names the window", async () => {
    serve(view({}));
    renderPage();
    expect(await screen.findByText("No bursts in the last 7 days")).toBeInTheDocument();
  });
});
