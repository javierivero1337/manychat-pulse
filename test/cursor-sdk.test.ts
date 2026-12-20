import { access } from "node:fs/promises";
import { expect, it, vi } from "vitest";
import { z } from "zod";
import { cursorSdkLlm } from "../src/llm/cursor.js";

const mocked = vi.hoisted(() => ({
  create: vi.fn(), send: vi.fn(), dispose: vi.fn(),
}));

vi.mock("@cursor/sdk", () => ({
  Agent: { create: mocked.create },
  JsonlLocalAgentStore: class {},
}));

const config = { apiKey: "mock-sdk-key", model: "composer-2.5", dataDir: "./data", dims: 1024 };
const input = {
  system: "Use the attached evidence only.",
  user: '{"evidence":"A public report"}',
  schema: z.object({ summary: z.string() }),
  toolName: "record_manychat_analysis",
};

it("runs the SDK with tools and ambient settings disabled, validates JSON, and disposes the workspace", async () => {
  mocked.send.mockResolvedValue({
    status: "finished",
    wait: async () => ({ status: "finished", result: '{"summary":"A validated result"}' }),
  });
  mocked.create.mockResolvedValue({ send: mocked.send, [Symbol.asyncDispose]: mocked.dispose });
  const output = await cursorSdkLlm(config).synthesize(input);
  expect(output).toEqual({ summary: "A validated result" });
  expect(mocked.create).toHaveBeenCalledWith(expect.objectContaining({
    apiKey: config.apiKey, model: { id: config.model }, tools: [],
    local: expect.objectContaining({ settingSources: [] }),
  }));
  expect(mocked.send).toHaveBeenCalledWith(expect.stringContaining(input.user));
  expect(mocked.dispose).toHaveBeenCalledOnce();
  const opts = mocked.create.mock.calls[0]![0];
  await expect(access(opts.local.cwd)).rejects.toMatchObject({ code: "ENOENT" });
});

it("rejects malformed or mismatched model output and missing keys", async () => {
  const result = (text: string) => async () => ({ status: "finished", result: text });
  await expect(cursorSdkLlm(config, result("not JSON")).synthesize(input)).rejects.toMatchObject({ kind: "schema" });
  await expect(cursorSdkLlm(config, result('{"summary": 3}')).synthesize(input)).rejects.toMatchObject({ kind: "schema" });
  await expect(cursorSdkLlm({ ...config, apiKey: "" }).synthesize(input)).rejects.toThrow("CURSOR_API_KEY is not set");
});


it("accepts a single JSON object wrapped in assistant prose or a code fence", async () => {
  const finish = (text: string) => async () => ({ status: "finished", result: text });
  const json = '{"summary":"A usable analysis"}';
  for (const text of [`Here is the result.\n${json}\nEnd of result.`, `Here it is.\n\x60\x60\x60json\n${json}\n\x60\x60\x60\nDone.`]) {
    await expect(cursorSdkLlm(config, finish(text)).synthesize(input)).resolves.toEqual({ summary: "A usable analysis" });
  }
  await expect(cursorSdkLlm(config, finish(`${json}\n${json}`)).synthesize(input)).rejects.toMatchObject({ kind: "schema" });
});
