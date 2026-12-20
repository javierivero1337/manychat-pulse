import { expect, it, vi } from "vitest";
import { buildManychat } from "../src/api/manychat.js";
import { pollCircle } from "../src/sources/circle.js";
import { openDb } from "../src/store/db.js";

it("combines a Circle thread and its nested public comments without duplicates on repeat polls", async () => {
  const at = "2026-12-20T01:00:00.000Z";
  const db = openDb(":memory:");
  const body = (text: string) => ({ body: { type: "doc", content: [{ type: "paragraph", content: [{ text }] }] } });
  const post = { id: 123, name: "Instagram permissions", slug: "instagram-permissions", status: "published", published_at: at };
  const comment = (id: number, text: string) => ({ id, created_at: at, tiptap_body: body(text) });
  const fetch = vi.fn(async (url: string) => {
    let value: unknown;
    if (url.includes("/post_details?")) value = [{ id: 123, comments_count: 2, user_likes_count: 0 }];
    else if (url.includes("/comments?")) value = {
      records: [{ ...comment(5, "A possible cause"), replies: [comment(6, "That explains it")] }],
      has_next_page: false,
    };
    else value = { records: [{ ...post, tiptap_body: body("Permissions won’t refresh") }], has_next_page: false };
    return { status: 200, text: JSON.stringify(value) };
  });
  try {
    expect(await pollCircle(db, fetch)).toMatchObject({ listed: 1, commentsRead: 2 });
    expect(await pollCircle(db, fetch)).toMatchObject({ listed: 1, commentsRead: 0 });
    const result = buildManychat(db, new Date(at));
    expect(result.coverage.recent).toBe(1);
    expect(result.threads).toHaveLength(1);
    expect(result.threads[0]).toMatchObject({
      url: "https://manychat-community.circle.so/c/ask-the-room/instagram-permissions",
      replies: 2, channels: ["Instagram"],
      circle: { text: "Permissions won’t refresh", comments: [{ text: "A possible cause" }, { text: "That explains it" }] },
    });
  } finally {
    db.close();
  }
});
