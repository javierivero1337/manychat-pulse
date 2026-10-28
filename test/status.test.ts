import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDb } from "../src/store/db.js";
import { getSourceStates } from "../src/store/sourceState.js";
import type { Fetcher } from "../src/sources/fetcher.js";
import { parseIncidents, pollStatus } from "../src/sources/status.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const load = (f: string) => readFileSync(path.resolve(__dirname, "fixtures/status", f), "utf8");

const STATUS_URL = "https://status.cursor.com/api/v2/incidents.json";

function fakeFetch(status: number, text: string): Fetcher {
  return async () => ({ status, text });
}

describe("status source", () => {
  it("parses 6 incidents", () => {
    const incidents = parseIncidents(JSON.parse(load("incidents.json")));
    expect(incidents).toHaveLength(6);
    expect(incidents[0]).toMatchObject({ impact: "major", createdAt: "2026-10-27T20:33:09.000Z" });
    expect(incidents[0].updates.length).toBeGreaterThan(0);
    expect(incidents[0].updates.map((u) => u.createdAt)).toEqual(
      [...incidents[0].updates.map((u) => u.createdAt)].sort(),
    );
  });

  it("resolved_at null when unresolved", () => {
    const incidents = parseIncidents(JSON.parse(load("incidents.json")));
    const open = incidents.find((i) => i.status === "investigating");
    expect(open?.resolvedAt).toBeNull();
    expect(incidents.filter((i) => i.resolvedAt !== null).length).toBe(5);
  });

  it("500 marks error", async () => {
    const db = openDb(":memory:");
    const result = await pollStatus(db, fakeFetch(500, ""), STATUS_URL);
    expect(result).toEqual({ upserted: 0 });
    const status = getSourceStates(db).find((s) => s.source === "status");
    expect(status?.lastError).toBe("HTTP 500");
  });
});
