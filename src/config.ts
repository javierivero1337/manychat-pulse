// Load .env before reading process.env. Safe in prod (Railway): when no .env
// file exists, dotenv is a no-op and the platform's env vars are used as-is.
import "dotenv/config";

export type Config = {
  port: number;
  dataDir: string;
  gatewayUrl: string;
  gatewayKey: string;
  cursorApiKey: string;
  cursorModel: string;
  syncPassword: string;
  routeFast: string;
  routeBest: string;
  embedModel: string;
  embedDims: number;
  forumBase: string;
  statusUrl: string;
  docsIndexUrl: string;
  forumRpm: number;
  synthMaxPerHour: number;
  worker: "on" | "off";
};

// An empty value (e.g. a copied .env.example line with no value) means "unset".
function read(env: NodeJS.ProcessEnv, name: string, fallback: string): string {
  const v = env[name];
  return v === undefined || v === "" ? fallback : v;
}

function positiveInt(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const n = Number(read(env, name, String(fallback)));
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return n;
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const worker = read(env, "WORKER", "on");
  if (worker !== "on" && worker !== "off") {
    throw new Error('WORKER must be "on" or "off"');
  }
  const forumBase = read(env, "FORUM_BASE", "https://forum.cursor.com").replace(/\/+$/, "");
  return {
    port: positiveInt(env, "PORT", 3000),
    dataDir: read(env, "DATA_DIR", forumBase === "https://community.manychat.com" ? "./data/manychat" : "./data"),
    gatewayUrl: read(env, "GATEWAY_URL", "https://gw.mavi.to"),
    gatewayKey: read(env, "GATEWAY_KEY", ""),
    cursorApiKey: read(env, "CURSOR_API_KEY", "").trim(),
    syncPassword: read(env, "SYNC_PASSWORD", ""),
    cursorModel: read(env, "CURSOR_MODEL", "composer-2.5").trim() || "composer-2.5",
    routeFast: read(env, "ROUTE_FAST", "cursor-pulse-fast"),
    routeBest: read(env, "ROUTE_BEST", "cursor-pulse-best"),
    embedModel: read(env, "EMBED_MODEL", "voyage-4"),
    embedDims: positiveInt(env, "EMBED_DIMS", 1024),
    forumBase,
    statusUrl: read(env, "STATUS_URL", "https://status.cursor.com/api/v2/incidents.json"),
    docsIndexUrl: read(env, "DOCS_INDEX_URL", "https://cursor.com/llms.txt"),
    forumRpm: positiveInt(env, "FORUM_RPM", 30),
    synthMaxPerHour: positiveInt(env, "SYNTH_MAX_PER_HOUR", 20),
    worker,
  };
}

export const config: Config = loadConfig(process.env);
