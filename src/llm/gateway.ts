import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { z } from "zod";
import type { Config } from "../config.js";

export type Llm = {
  /** One forced tool call on the fast route; the tool input is validated with `schema`. */
  extract<T>(args: { system: string; user: string; schema: z.ZodType<T>; toolName: string }): Promise<T>;
  /** One forced tool call on the best route (Opus); same validation as `extract`, longer output and timeout. */
  synthesize<T>(args: { system: string; user: string; schema: z.ZodType<T>; toolName: string }): Promise<T>;
  /** Embeddings with the configured named model, in input order. */
  embed(texts: string[]): Promise<Float32Array[]>;
};

export class LlmError extends Error {
  constructor(
    readonly kind: "schema" | "http" | "network",
    message: string,
  ) {
    super(message);
    this.name = "LlmError";
  }
}

const EMBED_BATCH = 64;

/** JSON Schema for a tool's input_schema: Anthropic wants a bare object schema, no `$schema` key. */
function toolSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _drop, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}

/**
 * The gateway sometimes returns a forced tool's input as `{ input: "<JSON string>" }` (seen 2026-10-27 on route
 * `fast`). Accept that shape as well as the plain object.
 */
export function unwrapToolInput(raw: unknown): unknown {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const keys = Object.keys(raw);
    const inner = (raw as Record<string, unknown>).input;
    if (keys.length === 1 && typeof inner === "string") {
      try {
        return JSON.parse(inner);
      } catch {
        throw new LlmError("schema", "tool input was a string that is not JSON");
      }
    }
  }
  return raw;
}

const JSON_LITERAL = /^\s*(true|false|null|-?\d+(\.\d+)?|\[[\s\S]*\]|\{[\s\S]*\})\s*$/;

/**
 * The gateway's tool emulation can also stringify top-level values (`"true"`, `"-1"`, `'["T-1"]'`). Used only as
 * a second pass after the plain input failed validation, so a real string field is never rewritten needlessly.
 */
export function coerceJsonStrings(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string" && JSON_LITERAL.test(v)) {
      try {
        out[k] = JSON.parse(v);
        continue;
      } catch {
        // not actually JSON: keep the string
      }
    }
    out[k] = v;
  }
  return out;
}

function toLlmError(err: unknown): LlmError {
  if (err instanceof LlmError) return err;
  if (err instanceof Anthropic.APIConnectionError || err instanceof OpenAI.APIConnectionError) {
    return new LlmError("network", err.message);
  }
  if (err instanceof Anthropic.APIError || err instanceof OpenAI.APIError) {
    return new LlmError("http", `gateway HTTP ${err.status ?? "?"}: ${err.message}`);
  }
  return new LlmError("network", err instanceof Error ? err.message : String(err));
}

/** One forced tool call through `client()`; returns the validated tool input. Shared by `extract` and `synthesize`. */
async function forcedToolCall<T>(
  client: () => Anthropic,
  args: { model: string; max_tokens: number; system: string; user: string; schema: z.ZodType<T>; toolName: string },
): Promise<T> {
  const { model, max_tokens, system, user, schema, toolName } = args;
  let res: Anthropic.Message;
  try {
    res = await client().messages.create({
      model,
      max_tokens,
      system,
      messages: [{ role: "user", content: user }],
      tools: [{ name: toolName, description: "Record the result.", input_schema: toolSchema(schema) as Anthropic.Tool.InputSchema }],
      tool_choice: { type: "tool", name: toolName },
    });
  } catch (err) {
    throw toLlmError(err);
  }
  const block = res.content.find((b) => b.type === "tool_use" && b.name === toolName);
  if (!block || block.type !== "tool_use") throw new LlmError("schema", `no ${toolName} tool call in the response`);
  const input = unwrapToolInput(block.input);
  const first = schema.safeParse(input);
  if (first.success) return first.data;
  const second = schema.safeParse(coerceJsonStrings(input));
  if (second.success) return second.data;
  throw new LlmError("schema", `tool input failed validation: ${z.prettifyError(first.error)}`);
}

export function gatewayLlm(
  cfg: Pick<Config, "gatewayUrl" | "gatewayKey" | "routeFast" | "routeBest" | "embedModel" | "embedDims">,
): Llm {
  // Clients are created on first use, so a process without GATEWAY_KEY can still poll sources and serve the API.
  let anthropicClient: Anthropic | undefined;
  let anthropicBestClient: Anthropic | undefined;
  let openaiClient: OpenAI | undefined;
  const requireKey = () => {
    if (!cfg.gatewayKey) throw new LlmError("http", "GATEWAY_KEY is not set");
  };
  const anthropic = () => {
    requireKey();
    return (anthropicClient ??= new Anthropic({ baseURL: cfg.gatewayUrl, apiKey: cfg.gatewayKey, maxRetries: 2, timeout: 120_000 }));
  };
  const anthropicBest = () => {
    requireKey();
    return (anthropicBestClient ??= new Anthropic({ baseURL: cfg.gatewayUrl, apiKey: cfg.gatewayKey, maxRetries: 2, timeout: 180_000 }));
  };
  const openai = () => {
    requireKey();
    return (openaiClient ??= new OpenAI({ baseURL: `${cfg.gatewayUrl}/v1`, apiKey: cfg.gatewayKey, maxRetries: 2, timeout: 60_000 }));
  };

  return {
    async extract({ system, user, schema, toolName }) {
      return forcedToolCall(anthropic, { model: cfg.routeFast, max_tokens: 1024, system, user, schema, toolName });
    },

    async synthesize({ system, user, schema, toolName }) {
      return forcedToolCall(anthropicBest, { model: cfg.routeBest, max_tokens: 4096, system, user, schema, toolName });
    },

    async embed(texts) {
      const out: Float32Array[] = [];
      for (let i = 0; i < texts.length; i += EMBED_BATCH) {
        let res: OpenAI.CreateEmbeddingResponse;
        try {
          res = await openai().embeddings.create({ model: cfg.embedModel, input: texts.slice(i, i + EMBED_BATCH) });
        } catch (err) {
          throw toLlmError(err);
        }
        for (const d of [...res.data].sort((a, b) => a.index - b.index)) {
          if (d.embedding.length !== cfg.embedDims) {
            throw new LlmError("schema", `embedding has ${d.embedding.length} dims, expected ${cfg.embedDims}`);
          }
          out.push(Float32Array.from(d.embedding));
        }
      }
      return out;
    },
  };
}
