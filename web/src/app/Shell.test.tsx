import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_KEY } from "@/lib/theme";
import { NAV } from "./nav";
import { Shell } from "./Shell";

// jsdom has no matchMedia; the sidebar asks it whether the viewport is mobile.
vi.stubGlobal("matchMedia", (query: string) => ({
  matches: false,
  media: query,
  addEventListener: () => {},
  removeEventListener: () => {},
}));

function renderShell() {
  return render(
    <MemoryRouter>
      <Shell>
        <p>body</p>
      </Shell>
    </MemoryRouter>,
  );
}

describe("Shell", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.add("dark");
  });

  it("renders nav items", () => {
    renderShell();
    for (const item of NAV) expect(screen.getByRole("link", { name: new RegExp(item.label) })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Design system/ })).toBeInTheDocument();
    // Sidebar footer on desktop, page footer on phones: both carry the line.
    expect(screen.getAllByText(/Unofficial\. Built on public forum data/)).toHaveLength(2);
  });

  it("theme toggle persists", () => {
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: "Switch to light theme" }));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
    fireEvent.click(screen.getByRole("button", { name: "Switch to dark theme" }));
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
  });
});
