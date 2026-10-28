/** Docs index: chunk sizes, in characters. */
export const CHUNK_MAX_CHARS = 1500;
export const CHUNK_MIN_CHARS = 200;
export const CHUNKS_PER_DOC_MAX = 60;
/** Embeddings per docindex run (10 batches of 64); the first full index spreads over a few runs. */
export const DOCINDEX_MAX_CHUNKS_PER_RUN = 640;

/** Retrieval: nearest chunks to a cluster centroid, then grouped by doc. */
export const RETRIEVE_K = 24;
export const RETRIEVE_DOCS = 6;
export const RETRIEVE_CHUNKS_PER_DOC = 2;
export const RETRIEVE_MAX_CHARS = 9000;

/** Synthesis: which clusters, how often, how many. The hourly cap is env (`SYNTH_MAX_PER_HOUR`). */
export const SYNTH_MIN_THREADS = 2;
export const SYNTH_ACTIVE_DAYS = 14;
export const SYNTH_DEBOUNCE_MIN = 30;
export const SYNTH_RETRY_FAILED_MIN = 60;
export const SYNTH_BATCH = 5;
export const SYNTH_THREADS_MAX = 12;
