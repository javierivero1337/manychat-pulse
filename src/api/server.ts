import { createHash, timingSafeEqual } from "node:crypto";
import type { ManualAnalysis } from "../manychat/manualAnalysis.js";
import { MANYCHAT_BASE } from "../sources/manychat.js";
import { buildManychat } from "./manychat.js";
import Fastify, { type FastifyInstance } from "fastify";
import fastifyStatic from "@fastify/static";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { clusterCounts } from "../store/clusters.js";
import { docChunkCount } from "../store/docChunks.js";
import { docCount } from "../store/docs.js";
import { backfilledCount } from "../store/backfill.js";
import { FEATURE_CATEGORY_ID } from "../features/params.js";
import { synthAttemptsSince, synthCounts } from "../store/synth.js";
import { getCircleState, getSourceStates } from "../store/sourceState.js";
import { recentThreads, threadById, threadPosts } from "../store/threads.js";
import type { Db } from "../store/types.js";
import { buildEscalations } from "../escalations/view.js";
import { buildCluster, buildIncidents } from "../incidents/view.js";
import { buildDocsGaps } from "../synth/view.js";
import { buildTriage } from "../triage/view.js";
import { buildRegressions } from "../regressions/view.js";
import { buildFeatureRequests } from "../features/view.js";
import { buildTrends } from "../trends/view.js";
import { parseListFilter } from "./filters.js";
import { buildNow, toThreadView } from "./now.js";
import type { HealthView, PostView, ThreadDetailView } from "./types.js";

export function buildServer(
  db: Db,
  opts: { webDist: string | null; forumBase: string; manychatAiEnabled?: boolean; syncPassword?: string; manualAnalysis?: ManualAnalysis | null; now?: () => Date },
): FastifyInstance {
  const app = Fastify({ logger: false });
  const now = opts.now ?? (() => new Date());
  const count = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
  const serveWeb = opts.webDist !== null && existsSync(opts.webDist);
  const manychat = opts.forumBase === MANYCHAT_BASE;
  const indexPath = opts.webDist ? join(opts.webDist, "index.html") : null;
  const manychatIndex = manychat && indexPath && existsSync(indexPath)
    ? readFileSync(indexPath, "utf8")
      .replace("<head>", '<head><meta name="pulse-mode" content="manychat">')
      .replace("<title>Cursor Forum Pulse · unofficial</title>", "<title>Manychat Pulse</title>")
    : null;

  if (serveWeb) {
    app.register(fastifyStatic, { root: opts.webDist!, ...(manychatIndex ? { index: false } : {}) });
  }

  if (manychatIndex) {
    app.get("/", async (_req, reply) => reply.type("text/html").header("cache-control", "no-store").send(manychatIndex));
    app.get("/index.html", async (_req, reply) => reply.type("text/html").header("cache-control", "no-store").send(manychatIndex));
  }

  app.addHook("onSend", async (req, reply, payload) => {
    if (req.url.startsWith("/api") && !req.url.startsWith("/api/sync")) reply.header("cache-control", "public, max-age=30");
    return payload;
  });

  if (manychat) {
    const attempts = new Map<string, { count: number; until: number }>();
    app.get("/api/sync", async (_req, reply) => {
      reply.header("cache-control", "no-store");
      return { status: opts.manualAnalysis?.status() ?? "unavailable" };
    });
    app.post("/api/sync", async (req, reply) => {
      reply.header("cache-control", "no-store");
      if (!opts.syncPassword || !opts.manualAnalysis) return reply.code(503).send({ error: "Sync is not configured" });
      const nowMs = Date.now();
      const attempt = attempts.get(req.ip);
      if (attempt && attempt.until > nowMs && attempt.count >= 10) return reply.code(429).send({ error: "Too many attempts; try again in a minute" });
      const supplied = typeof req.headers["x-sync-password"] === "string" ? req.headers["x-sync-password"] : "";
      const digest = (value: string) => createHash("sha256").update(value).digest();
      if (!timingSafeEqual(digest(supplied), digest(opts.syncPassword))) {
        const current = attempt && attempt.until > nowMs ? attempt : { count: 0, until: nowMs + 60_000 };
        current.count++;
        attempts.set(req.ip, current);
        return reply.code(401).send({ error: "Incorrect sync password" });
      }
      attempts.delete(req.ip);
      if (!opts.manualAnalysis.start()) return reply.code(409).send({ error: "Analysis is already running" });
      return reply.code(202).send({ status: "running" });
    });
  }

  app.get("/api/health", async (): Promise<HealthView> => ({
    ok: true,
    sources: opts.forumBase === MANYCHAT_BASE ? [...getSourceStates(db), getCircleState(db)] : getSourceStates(db),
    counts: {
      threads: count("SELECT count(*) AS n FROM threads"),
      enriched: count("SELECT count(*) AS n FROM enrichments WHERE status = 'ok'"),
      enrichFailed: count("SELECT count(*) AS n FROM enrichments WHERE status = 'failed'"),
      docs: docCount(db),
      docChunks: docChunkCount(db),
      incidents: count("SELECT count(*) AS n FROM incidents"),
      ...clusterCounts(db),
      ...synthCounts(db),
      backfilled: backfilledCount(db, FEATURE_CATEGORY_ID, new Date(now().getTime() - 7 * 86_400_000).toISOString()),
      synthLastHour: synthAttemptsSince(db, new Date(now().getTime() - 3_600_000).toISOString()),
    },
  }));

  app.get("/api/now", async () => {
    const at = now();
    const view = buildNow(db, opts.forumBase, at);
    return opts.forumBase === MANYCHAT_BASE ? { ...view, manychat: buildManychat(db, at, opts.manychatAiEnabled) } : view;
  });

  app.get("/api/threads", async (req, reply) => {
    const q = req.query as { limit?: string; since?: string };
    const parsed = Number.parseInt(q.limit ?? "", 10);
    const limit = Number.isFinite(parsed) ? Math.min(200, Math.max(1, parsed)) : 50;
    let sinceIso: string | undefined;
    if (q.since !== undefined) {
      const ms = Date.parse(q.since);
      if (Number.isNaN(ms) || !q.since.includes("T")) return reply.code(400).send({ error: "since must be ISO-8601" });
      sinceIso = new Date(ms).toISOString();
    }
    const at = now();
    return { threads: recentThreads(db, { limit, sinceIso }).map((r) => toThreadView(r, opts.forumBase, at)) };
  });

  app.get("/api/threads/:id", async (req, reply) => {
    const id = Number.parseInt((req.params as { id: string }).id, 10);
    if (!Number.isSafeInteger(id) || id <= 0) return reply.code(400).send({ error: "id must be a positive integer" });
    const record = threadById(db, id);
    if (!record) return reply.code(404).send({ error: "thread not found" });
    const posts = threadPosts(db, id);
    const view = (p: (typeof posts)[number]): PostView => ({
      postNumber: p.postNumber, author: p.author, isStaff: p.isStaff, createdAt: p.createdAt, text: p.text,
    });
    const first = posts.find((p) => p.postNumber === 1);
    const staff = posts.find((p) => p.isStaff && p.postNumber > 1);
    const body: ThreadDetailView = {
      thread: toThreadView(record, opts.forumBase, now()),
      firstPost: first ? view(first) : null,
      firstStaffReply: staff ? view(staff) : null,
    };
    return body;
  });

  app.get("/api/incidents", async (req) =>
    buildIncidents(db, opts.forumBase, now(), parseListFilter(req.query as Record<string, unknown>, "incidents")),
  );

  app.get("/api/triage", async (req) =>
    buildTriage(db, opts.forumBase, now(), parseListFilter(req.query as Record<string, unknown>, "triage")),
  );

  app.get("/api/regressions", async () => buildRegressions(db, opts.forumBase, now()));

  app.get("/api/feature-requests", async (req) =>
    buildFeatureRequests(db, opts.forumBase, now(), parseListFilter(req.query as Record<string, unknown>, "feature-requests")),
  );

  app.get("/api/docs-gaps", async (req) => buildDocsGaps(db, now(), parseListFilter(req.query as Record<string, unknown>, "docs-gaps")));

  app.get("/api/trends", async () => buildTrends(db, now()));

  app.get("/api/escalations", async (req) =>
    buildEscalations(db, opts.forumBase, now(), 50, parseListFilter(req.query as Record<string, unknown>, "escalations")),
  );

  app.get("/api/clusters/:id", async (req, reply) => {
    const id = Number.parseInt((req.params as { id: string }).id, 10);
    if (!Number.isSafeInteger(id) || id <= 0) return reply.code(400).send({ error: "id must be a positive integer" });
    const view = buildCluster(db, opts.forumBase, now(), id);
    if (!view) return reply.code(404).send({ error: "cluster not found" });
    return view;
  });

  app.setNotFoundHandler(async (req, reply) => {
    if (serveWeb && req.method === "GET" && !req.url.startsWith("/api")) {
      if (manychatIndex) return reply.type("text/html").header("cache-control", "no-store").send(manychatIndex);
      return reply.code(200).sendFile("index.html");
    }
    return reply.code(404).send({ error: "not found" });
  });

  return app;
}
