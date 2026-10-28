import { describe, expect, it } from "vitest";
import { detectBurst } from "../src/incidents/bursts.js";
import { matchIncident } from "../src/incidents/match.js";
import type { IncidentRow } from "../src/store/types.js";

const T0 = Date.parse("2026-10-27T10:00:00.000Z");
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();
const OPTS = { minThreads: 4, windowMin: 120 };

function incident(name: string, createdMin: number, body = ""): IncidentRow {
  return {
    id: name, name, impact: "minor", status: "resolved", createdAt: at(createdMin), resolvedAt: null,
    updates: body ? [{ status: "investigating", body, createdAt: at(createdMin) }] : [], shortlink: "https://stspg.io/x",
  };
}

describe("bursts", () => {
  it("four in two hours is a burst", () => {
    const b = detectBurst([at(110), at(0), at(50), at(20)], { ...OPTS, nowIso: at(600) });
    expect(b).toMatchObject({ startedAt: at(0), detectedAt: at(110), threadsInWindow: 4 });
  });

  it("spread out is not a burst", () => {
    expect(detectBurst([at(0), at(50), at(100), at(150)], { ...OPTS, nowIso: at(600) })).toBeNull();
  });

  it("ongoing vs ended", () => {
    const times = [at(0), at(10), at(20), at(30)];
    expect(detectBurst(times, { ...OPTS, nowIso: at(60) })!.endedAt).toBeNull();
    expect(detectBurst(times, { ...OPTS, nowIso: at(210) })!.endedAt).toBe(at(30));
  });

  it("matches by area keyword", () => {
    const b = detectBurst([at(0), at(10), at(20), at(30)], { ...OPTS, nowIso: at(300) })!;
    const hit = matchIncident(b, { area: "Grok Bot", titles: ["Bot computer frozen", "Shell hangs"] },
      [incident("Delayed responses in Grok Bot", 40)], { slackMin: 120, nowIso: at(300) });
    expect(hit?.name).toBe("Delayed responses in Grok Bot");
  });

  it("ignores generic words", () => {
    const b = detectBurst([at(0), at(10), at(20), at(30)], { ...OPTS, nowIso: at(300) })!;
    const hit = matchIncident(b, { area: "Other", titles: ["Cursor error on save"] },
      [incident("Elevated errors for Cursor", 40)], { slackMin: 120, nowIso: at(300) });
    expect(hit).toBeNull();
  });

  it("outside the time slack", () => {
    const b = detectBurst([at(0), at(10), at(20), at(30)], { ...OPTS, nowIso: at(300) })!;
    const hit = matchIncident(b, { area: "Grok Bot", titles: ["Grok Bot frozen"] },
      [incident("Grok Bot unavailable", -300)], { slackMin: 120, nowIso: at(300) });
    expect(hit).toBeNull();
  });
});
