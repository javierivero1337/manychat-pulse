import type { RegressionsView } from "@api/types";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_REGRESSIONS } from "./design-samples";
import { Regressions } from "./Regressions";

const body: RegressionsView = { generatedAt: new Date().toISOString(), windowDays: 21, flagged: 1, unparsed: 4, rows: SAMPLE_REGRESSIONS };

afterEach(() => vi.unstubAllGlobals());

function show(view: RegressionsView) {
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(view), { status: 200 }));
  render(
    <MemoryRouter>
      <Regressions />
    </MemoryRouter>,
  );
}

describe("Regressions", () => {
  it("flagged rows first with ratio chip", async () => {
    show(body);
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("1 version doubled its bug rate · Agent 3.27 at 3.5×");
    const rows = screen.getAllByRole("listitem");
    expect(within(rows[0]!).getByText("3.5× · flagged")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("3.27 vs 3.26")).toBeInTheDocument();
    expect(within(rows[0]!).getByText(/vs 0\.4 a day/)).toBeInTheDocument();
  });

  it("no previous line copy", async () => {
    show({ ...body, flagged: 0, rows: [SAMPLE_REGRESSIONS[2]!] });
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("No version stands out");
    expect(screen.getByText("No earlier version to compare")).toBeInTheDocument();
  });

  it("honesty line present", async () => {
    show(body);
    expect(await screen.findByText(/Rates are reported threads per day, not crash rates/)).toBeInTheDocument();
    expect(screen.getByText("4 bug reports gave a version Pulse couldn't read.")).toBeInTheDocument();
  });
});
