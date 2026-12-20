import { markError, markOk } from "../store/sourceState.js";
import { threadsNeedingDetail, upsertPosts, upsertThread } from "../store/threads.js";
import type { Db, PostRow, ThreadRow } from "../store/types.js";
import type { Fetcher } from "./fetcher.js";
import { plain } from "./manychat.js";

export const CIRCLE_URL = "https://manychat-community.circle.so/c/ask-the-room";
export const CIRCLE_CATEGORY = 2921688;
const API = "https://manychat-community.circle.so/internal_api";
const ID_OFFSET = 1_000_000_000_000;

type Node = { text?: string; type?: string; content?: Node[] };
type Body = { tiptap_body?: { body?: Node }; body_trix_content?: string | null };
type Member = { name?: string; first_name?: string; admin?: boolean };
type CirclePost = Body & {
  id: number; name: string; slug: string; status: string; published_at: string;
  pinned_at_top_of_space: boolean; community_member?: Member; truncated_content?: string;
};
type Detail = {
  id: number; comments_count: number; user_likes_count: number;
  last_replied_or_posted?: { created_at: string };
};
type Comment = Body & { id: number; created_at: string; community_member?: Member; replies?: Comment[] };
type Page<T> = { records: T[]; has_next_page: boolean };

function nodeText(node: Node): string {
  if (node.text) return node.text;
  if (node.type === "hardBreak") return "\n";
  const children = (node.content ?? []).map(nodeText);
  return children.join(node.type === "paragraph" || node.type === "heading" ? "" : "\n");
}

function bodyText(body: Body): string {
  const document = body.tiptap_body?.body;
  return (document ? nodeText(document) : plain(body.body_trix_content ?? "")).trim().slice(0, 20_000);
}

function author(member?: Member): string {
  return member?.name || member?.first_name || "Community member";
}

async function request<T>(fetch: Fetcher, route: string): Promise<T> {
  const response = await fetch(API + route);
  if (response.status !== 200) throw new Error(`Circle HTTP ${response.status} for ${route.split("?")[0]}`);
  return JSON.parse(response.text) as T;
}

async function readPages<T>(fetch: Fetcher, route: string, all: boolean): Promise<T[]> {
  const records: T[] = [];
  for (let page = 1; page <= (all ? 1000 : 2); page++) {
    const result = await request<Page<T>>(fetch, `${route}&page=${page}`);
    records.push(...result.records);
    if (!result.has_next_page) return records;
  }
  if (all) throw new Error("Circle pagination did not finish");
  return records;
}

function flatten(comments: Comment[]): Comment[] {
  return comments.flatMap((comment) => [comment, ...flatten(comment.replies ?? [])]);
}

export function publicTopicUrl(base: string, slug: string, id: number, categoryId: number): string {
  if (categoryId === CIRCLE_CATEGORY) return `${CIRCLE_URL}/${encodeURIComponent(slug)}`;
  return slug.startsWith("/") ? base + slug : `${base}/t/${slug}/${id}`;
}

export async function pollCircle(db: Db, fetch: Fetcher, all = false) {
  const at = new Date().toISOString();
  try {
    const feed = await readPages<CirclePost>(fetch, `/spaces/${CIRCLE_CATEGORY}/posts?include_top_pinned_post=true&used_on=posts&per_page=15`, all);
    const topics = [...new Map(feed.filter((post) => post.status === "published" && (all || !post.pinned_at_top_of_space))
      .map((post) => [post.id, post])).values()];
    const details: Detail[] = [];
    for (let index = 0; index < topics.length; index += 30) {
      const ids = topics.slice(index, index + 30).map((post) => post.id);
      details.push(...await request<Detail[]>(fetch, "/post_details?post_ids=" + encodeURIComponent(ids.join(","))));
    }
    const byId = new Map(details.map((detail) => [detail.id, detail]));
    const errors: string[] = [];
    let commentsRead = 0;
    for (const post of topics) {
      const detail = byId.get(post.id);
      if (!detail || !Number.isSafeInteger(detail.comments_count) || detail.comments_count < 0) {
        errors.push(`Missing comment count for Circle post ${post.id}`);
        continue;
      }
      const id = ID_OFFSET + post.id;
      const createdAt = new Date(post.published_at).toISOString();
      const row: ThreadRow = {
        id, categoryId: CIRCLE_CATEGORY, title: post.name, slug: post.slug, createdAt,
        lastPostedAt: new Date(detail.last_replied_or_posted?.created_at ?? createdAt).toISOString(),
        postsCount: detail.comments_count + 1, likeCount: detail.user_likes_count, views: 0,
        hasAcceptedAnswer: false, fetchedAt: at,
      };
      const posts: PostRow[] = [{
        id: -id, threadId: id, postNumber: 1, author: author(post.community_member), isStaff: post.community_member?.admin === true,
        createdAt, text: bodyText(post) || post.truncated_content || "",
      }];
      if (all || threadsNeedingDetail(db, [row]).length) {
        try {
          const comments = detail.comments_count
            ? flatten(await readPages<Comment>(fetch, `/posts/${post.id}/comments?per_page=15`, all))
            : [];
          const unique = [...new Map(comments.map((comment) => [comment.id, comment])).values()]
            .sort((a, b) => a.created_at.localeCompare(b.created_at));
          posts.push(...unique.map((comment, index) => ({
            id: ID_OFFSET + comment.id, threadId: id, postNumber: index + 2, author: author(comment.community_member),
            isStaff: comment.community_member?.admin === true, createdAt: new Date(comment.created_at).toISOString(),
            text: bodyText(comment),
          })));
          commentsRead += unique.length;
          if (all && unique.length !== detail.comments_count) errors.push(`Circle post ${post.id}: read ${unique.length} of ${detail.comments_count} listed comments`);
          row.firstStaffReplyAt = posts.slice(1).find((comment) => comment.isStaff)?.createdAt ?? null;
        } catch (error) {
          errors.push(error instanceof Error ? error.message : String(error));
        }
      }
      db.transaction(() => {
        upsertThread(db, row);
        if (row.firstStaffReplyAt !== undefined) db.prepare("DELETE FROM posts WHERE thread_id = ? AND post_number > 1").run(id);
        upsertPosts(db, posts);
      })();
    }
    if (errors.length) markError(db, "circle", errors.join(" | "), at);
    else markOk(db, "circle", at);
    return { listed: topics.length, commentsRead, errors };
  } catch (error) {
    markError(db, "circle", error instanceof Error ? error.message : String(error), at);
    throw error;
  }
}
