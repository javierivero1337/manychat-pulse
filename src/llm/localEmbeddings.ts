import path from "node:path";
import type { Llm } from "./gateway.js";
import { LlmError } from "./gateway.js";

const MODEL = "Xenova/paraphrase-multilingual-MiniLM-L12-v2";
const REVISION = "2c4055b12046f11709e9df2c122e59ffbdc2f900";
const DIMENSIONS = 384;
export const LOCAL_EMBEDDING_SPACE = `${MODEL}@${REVISION}/q8`;

async function load(cache: string) {
  const { pipeline } = await import("@huggingface/transformers");
  return pipeline("feature-extraction", MODEL, {
    revision: REVISION, device: "cpu", dtype: "q8", cache_dir: cache,
  });
}

export function localEmbeddings(dataDir: string, dims: number): Llm["embed"] {
  let loading: ReturnType<typeof load> | undefined;
  return async (texts) => {
    if (!texts.length) return [];
    if (dims < DIMENSIONS) throw new LlmError("schema", "Cursor mode requires EMBED_DIMS of at least 384");
    try {
      loading ??= load(path.resolve(dataDir, "models")).catch((error: unknown) => {
        loading = undefined;
        throw error;
      });
      const extractor = await loading;
      const embeddings: Float32Array[] = [];
      for (let start = 0; start < texts.length; start += 8) {
        const batch = texts.slice(start, start + 8);
        const result = await extractor(batch, { pooling: "mean", normalize: true });
        const values = result.data;
        if (!(values instanceof Float32Array) || result.dims[0] !== batch.length || result.dims[1] !== DIMENSIONS) {
          throw new LlmError("schema", "Unexpected shape from the local embedding model");
        }
        for (let i = 0; i < batch.length; i++) {
          // Preserve the database dimensions used by the earlier showcase.
          const vector = new Float32Array(dims);
          vector.set(values.subarray(i * DIMENSIONS, (i + 1) * DIMENSIONS));
          embeddings.push(vector);
        }
      }
      return embeddings;
    } catch (error) {
      if (error instanceof LlmError) throw error;
      throw new LlmError("network", "Could not run the local embedding model. Check the model download and cache.");
    }
  };
}
