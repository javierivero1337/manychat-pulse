import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { gatewayLlm, LlmError } from "../src/llm/gateway.js";

/** A local stand-in for the gateway: answers /v1/messages and /v1/embeddings with whatever the test sets. */
async function stub(handlers: {
  messages?: (body: any) => { status?: number; body: unknown };
  embeddings?: (body: any) => { status?: number; body: unknown };
}): Promise<{ url: string; app: FastifyInstance; calls: { embeddings: number } }> {
  const app = Fastify();
  const calls = { embeddings: 0 };
  app.post("/v1/messages", async (req, reply) => {
    const r = handlers.messages!(req.body);
    return reply.code(r.status ?? 200).send(r.body);
  });
  app.post("/v1/embeddings", async (req, reply) => {
    calls.embeddings++;
    const r = handlers.embeddings!(req.body);
    return reply.code(r.status ?? 200).send(r.body);
  });
  const url = await app.listen({ port: 0, host: "127.0.0.1" });
  return { url, app, calls };
}

const message = (input: unknown) => ({
  id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason: "tool_use",
  stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
  content: [{ type: "tool_use", id: "tu_1", name: "record", input }],
});

const Schema = z.object({ kind: z.enum(["bug", "question"]), os: z.string().nullable() });
const DIMS = 4;
let app: FastifyInstance | undefined;
afterEach(async () => app?.close());

function llmFor(url: string) {
  return gatewayLlm({ gatewayUrl: url, gatewayKey: "k", routeFast: "fast", routeBest: "best", embedModel: "voyage-4", embedDims: DIMS });
}

describe("gateway llm", () => {
  it("synthesize uses the best route", async () => {
    let seen: any;
    const s = await stub({ messages: (b) => ((seen = b), { body: message({ kind: "bug", os: "mac" }) }) });
    app = s.app;
    const out = await llmFor(s.url).synthesize({ system: "sys", user: "u", schema: Schema, toolName: "record" });
    expect(out).toEqual({ kind: "bug", os: "mac" });
    expect(seen.model).toBe("best");
    expect(seen.max_tokens).toBe(4096);
  });

  it("synthesize schema mismatch → LlmError schema", async () => {
    const s = await stub({ messages: () => ({ body: message({ kind: "rant", os: "mac" }) }) });
    app = s.app;
    const err = await llmFor(s.url).synthesize({ system: "", user: "u", schema: Schema, toolName: "record" }).catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err.kind).toBe("schema");
  });

  it("extract returns parsed tool input", async () => {
    let seen: any;
    const s = await stub({ messages: (b) => ((seen = b), { body: message({ kind: "bug", os: "mac" }) }) });
    app = s.app;
    const out = await llmFor(s.url).extract({ system: "sys", user: "u", schema: Schema, toolName: "record" });
    expect(out).toEqual({ kind: "bug", os: "mac" });
    expect(seen.model).toBe("fast");
    expect(seen.tool_choice).toEqual({ type: "tool", name: "record" });
    expect(seen.tools[0].input_schema.type).toBe("object");
  });

  it("extract unwraps stringified input", async () => {
    const s = await stub({ messages: () => ({ body: message({ input: '{"kind":"question","os":null}' }) }) });
    app = s.app;
    const out = await llmFor(s.url).extract({ system: "", user: "u", schema: Schema, toolName: "record" });
    expect(out).toEqual({ kind: "question", os: null });
  });

  it("extract coerces stringified values", async () => {
    const S = z.object({ ok: z.boolean(), n: z.number(), ids: z.array(z.string()), note: z.string() });
    const s = await stub({ messages: () => ({ body: message({ input: JSON.stringify({ ok: "true", n: "-1", ids: '["T-I1"]', note: "Mac 0.68" }) }) }) });
    app = s.app;
    const out = await llmFor(s.url).extract({ system: "", user: "u", schema: S, toolName: "record" });
    expect(out).toEqual({ ok: true, n: -1, ids: ["T-I1"], note: "Mac 0.68" });
  });

  it("extract schema mismatch → LlmError schema", async () => {
    const s = await stub({ messages: () => ({ body: message({ kind: "rant", os: "mac" }) }) });
    app = s.app;
    const err = await llmFor(s.url).extract({ system: "", user: "u", schema: Schema, toolName: "record" }).catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err.kind).toBe("schema");
  });

  it("embed batches 130 into 3 calls", async () => {
    const s = await stub({
      embeddings: (b) => ({
        body: { object: "list", model: "voyage-4", data: b.input.map((_: string, i: number) => ({ object: "embedding", index: i, embedding: [i, 0, 0, 1] })) },
      }),
    });
    app = s.app;
    const out = await llmFor(s.url).embed(Array.from({ length: 130 }, (_, i) => `t${i}`));
    expect(out).toHaveLength(130);
    expect(s.calls.embeddings).toBe(3);
    expect(out[0]).toBeInstanceOf(Float32Array);
  });

  it("embed dim mismatch", async () => {
    const s = await stub({ embeddings: () => ({ body: { object: "list", data: [{ object: "embedding", index: 0, embedding: [1, 2] }] } }) });
    app = s.app;
    const err = await llmFor(s.url).embed(["x"]).catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err.message).toBe("embedding has 2 dims, expected 4");
  });

  it("missing key fails only on use", async () => {
    const llm = gatewayLlm({ gatewayUrl: "http://127.0.0.1:1", gatewayKey: "", routeFast: "fast", routeBest: "best", embedModel: "voyage-4", embedDims: DIMS });
    const err = await llm.embed(["x"]).catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err.message).toBe("GATEWAY_KEY is not set");
  });

  it("500 → LlmError http", async () => {
    const s = await stub({ messages: () => ({ status: 500, body: { type: "error", error: { type: "api_error", message: "boom" } } }) });
    app = s.app;
    const llm = gatewayLlm({ gatewayUrl: s.url, gatewayKey: "k", routeFast: "fast", routeBest: "best", embedModel: "voyage-4", embedDims: DIMS });
    const err = await llm.extract({ system: "", user: "u", schema: Schema, toolName: "record" }).catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err.kind).toBe("http");
    expect(err.message).toContain("500");
  }, 20_000);
});
