import { LlmError, type Llm } from "./gateway.js";

/**
 * Deterministic Llm for tests. `extract` validates whatever `opts.extract` returns with the caller's schema, so
 * a fake can exercise the real schema-failure path. `embed` hashes each text into a stable unit-ish vector.
 */
export function fakeLlm(opts: {
  extract?: (user: string) => unknown;
  synthesize?: (user: string) => unknown;
  dims: number;
}): Llm {
  return {
    async extract({ user, schema }) {
      const raw = opts.extract ? opts.extract(user) : {};
      if (raw instanceof Error) throw raw;
      const parsed = schema.safeParse(raw);
      if (!parsed.success) throw new LlmError("schema", "fake: tool input failed validation");
      return parsed.data;
    },
    async synthesize({ user, schema }) {
      const raw = opts.synthesize ? opts.synthesize(user) : {};
      if (raw instanceof Error) throw raw;
      const parsed = schema.safeParse(raw);
      if (!parsed.success) throw new LlmError("schema", "fake: tool input failed validation");
      return parsed.data;
    },
    async embed(texts) {
      return texts.map((t) => {
        const v = new Float32Array(opts.dims);
        for (let i = 0; i < t.length; i++) v[(t.charCodeAt(i) * 31 + i) % opts.dims]! += 1;
        return v;
      });
    },
  };
}
