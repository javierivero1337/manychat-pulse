import { describe, it, expect } from "vitest";
import { loadConfig } from "../src/config.js";

describe("config", () => {
  it("defaults", () => {
    const c = loadConfig({});
    expect(c.forumRpm).toBe(30);
    expect(c.embedDims).toBe(1024);
    expect(c.routeFast).toBe("cursor-pulse-fast");
  });

  it("bad rpm", () => {
    expect(() => loadConfig({ FORUM_RPM: "abc" })).toThrow("FORUM_RPM must be a positive integer");
  });
});
