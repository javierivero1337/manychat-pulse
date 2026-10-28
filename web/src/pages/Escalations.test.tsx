import type { EscalationsView } from "@api/types";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_THREADS } from "./design-samples";
import { Escalations } from "./Escalations";

const body: EscalationsView = {
  generatedAt: new Date().toISOString(),
  filter: { area: null, window: "7d", q: "" },
  windows: ["7d", "24h"],
  areaCounts: {},
  total: 12,
  inOutage: 3,
  threads: [
    {
      ...SAMPLE_THREADS[0],
      score: 9,
      reasons: [
        { tone: "hot", text: "No staff reply · 30h" },
        { tone: "warm", text: "T-I8096 +2" },
        { tone: "hot", text: "Part of an outage" },
      ],
    },
  ],
};

afterEach(() => vi.unstubAllGlobals());

describe("Escalations", () => {
  it("rows show reasons as chips", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body), { status: 200 }));
    render(
      <MemoryRouter>
        <Escalations />
      </MemoryRouter>,
    );
    expect(await screen.findByText("T-I8096 +2")).toBeInTheDocument();
    expect(screen.getByText("Part of an outage")).toBeInTheDocument();
    expect(screen.getByText("No staff reply · 30h")).toBeInTheDocument();
    expect(screen.getByText("Top 1 of 12")).toBeInTheDocument();
  });

  it("headline counts outage threads", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body), { status: 200 }));
    render(
      <MemoryRouter>
        <Escalations />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("12 open support threads, ranked · 3 are part of an outage");
  });
});
