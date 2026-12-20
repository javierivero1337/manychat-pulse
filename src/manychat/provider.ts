import type { Config } from "../config.js";
import { cursorSdkLlm } from "../llm/cursor.js";
import { gatewayLlm } from "../llm/gateway.js";
import { LOCAL_EMBEDDING_SPACE } from "../llm/localEmbeddings.js";
import { MANYCHAT_BASE } from "../sources/manychat.js";

export function manychatCursorProvider(config: Config) {
  return {
    llm: cursorSdkLlm({ apiKey: config.cursorApiKey, model: config.cursorModel, dataDir: config.dataDir, dims: config.embedDims }),
    embeddingSpace: LOCAL_EMBEDDING_SPACE,
  };
}

export function manychatAnalysisProvider(config: Config) {
  if (config.forumBase !== MANYCHAT_BASE) return null;
  if (config.cursorApiKey) return manychatCursorProvider(config);
  return config.gatewayKey ? { llm: gatewayLlm(config), embeddingSpace: `mavi:${config.embedModel}` } : null;
}
