import { describe, expect, it, vi } from "vitest";
import { buildServer } from "../src/api/server.js";
import { loadConfig } from "../src/config.js";
import { buildJobs } from "../src/jobs.js";
import { fakeLlm } from "../src/llm/fake.js";
import { openDb } from "../src/store/db.js";

describe("manual Manychat analysis", () => {
  it("keeps AI out of the automatic worker", () => {
    const db = openDb(":memory:");
    const config = loadConfig({ FORUM_BASE: "https://community.manychat.com", CURSOR_API_KEY: "test" });
    const fetch = vi.fn();
    const jobs = buildJobs(db, { config, fetchers: { forum: fetch, docs: fetch, status: fetch }, llm: fakeLlm({ dims: 1024 }) });
    expect(jobs.map((job) => job.name)).toEqual(["forum", "circle", "status", "updates"]);
    db.close();
  });

  it("requires the password and prevents overlapping syncs", async () => {
    const db = openDb(":memory:");
    const start = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
    const app = buildServer(db, { webDist: null, forumBase: "https://community.manychat.com", syncPassword: "secret", manualAnalysis: { start, status: () => "idle", stop: async () => {} } });
    expect((await app.inject({ method: "POST", url: "/api/sync" })).statusCode).toBe(401);
    expect(start).not.toHaveBeenCalled();
    expect((await app.inject({ method: "POST", url: "/api/sync", headers: { "x-sync-password": "secret" } })).statusCode).toBe(202);
    expect((await app.inject({ method: "POST", url: "/api/sync", headers: { "x-sync-password": "secret" } })).statusCode).toBe(409);
    await app.close();
    db.close();
  });
});
