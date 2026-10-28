import type { TrendsView } from "@api/types";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_TRENDS } from "./design-samples";
import { Trends } from "./Trends";

const body: TrendsView = {
  generatedAt: new Date().toISOString(),
  historyFrom: "2026-08-01T00:00:00.000Z",
  rows: SAMPLE_TRENDS,
  quiet: ["Billing", "SDK"],
};

function show(view: TrendsView) {
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(view), { status: 200 }));
  render(
    <MemoryRouter>
      <Trends />
    </MemoryRouter>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("Trends", () => {
  it("groups in status order", async () => {
    show(body);
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("2 areas rising this week · Grok Bot up 75%");
    const groups = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(groups).toEqual(["Rising", "Steady", "Falling"]);
    const rising = screen.getByRole("heading", { name: "Rising" }).closest("section")!;
    const areas = within(rising).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(areas).toEqual(["Grok Bot", "Bugbot"]);
    expect(within(rising).getByText("Rising", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Grok Bot computers frozen/ })).toBeInTheDocument();
    expect(screen.getByText("+1 more")).toBeInTheDocument();
    expect(screen.queryByText(/Comparing from/)).toBeNull();
  });

  it("new this week copy", async () => {
    show({ ...body, rows: [SAMPLE_TRENDS[1]!] });
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("1 area rising this week · Bugbot, new this week");
    expect(screen.getByText("New this week")).toBeInTheDocument();
  });

  it("quiet footnote", async () => {
    show({ ...body, rows: [], historyFrom: new Date(Date.now() - 3 * 86_400_000).toISOString() });
    expect(await screen.findByText("Quiet this week: Billing, SDK.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("No area is rising this week");
    expect(screen.getByText(/Comparing from/)).toBeInTheDocument();
  });
});
