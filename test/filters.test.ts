import { describe, expect, it } from "vitest";
import { countAreas, matchesQuery, parseListFilter } from "../src/api/filters.js";

describe("list filters", () => {
  it("defaults per page", () => {
    expect(parseListFilter({}, "escalations")).toEqual({ area: null, window: "7d", q: "" });
    expect(parseListFilter({}, "docs-gaps").window).toBe("14d");
    expect(parseListFilter({}, "feature-requests").window).toBe("90d");
  });

  it("valid params kept", () => {
    expect(parseListFilter({ area: "Grok Bot", window: "24h", q: "  reset  " }, "triage")).toEqual({ area: "Grok Bot", window: "24h", q: "reset" });
  });

  it("invalid params fall back", () => {
    expect(parseListFilter({ area: "Nope", window: "90d" }, "escalations")).toEqual({ area: null, window: "7d", q: "" });
    expect(parseListFilter({ area: ["Agent", "Tab"], q: "x".repeat(150) }, "incidents")).toMatchObject({ area: "Agent" });
    expect(parseListFilter({ q: "x".repeat(150) }, "incidents").q).toHaveLength(100);
    expect(parseListFilter({ window: 7 }, "triage").window).toBe("7d");
  });

  it("query match is case-insensitive", () => {
    expect(matchesQuery("RESET", ["How to reset the bot"])).toBe(true);
    expect(matchesQuery("", [])).toBe(true);
    expect(matchesQuery("x", [null, undefined, "abc"])).toBe(false);
  });

  it("area counts skip null", () => {
    expect(countAreas(["Agent", null, "Agent", "Tab"], (a) => a)).toEqual({ Agent: 2, Tab: 1 });
  });
});
