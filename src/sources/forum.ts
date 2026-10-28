import { markError, markOk } from "../store/sourceState.js";
import { threadsNeedingDetail, upsertPosts, upsertThread } from "../store/threads.js";
import type { Db, ListedTopic, PostRow, ThreadRow } from "../store/types.js";
import type { Fetcher } from "./fetcher.js";

const DETAIL_LIMIT = 40;

interface RawTopic {
  id: number;
  title: string;
  slug: string;
  category_id: number;
  created_at: string;
  last_posted_at: string;
  posts_count: number;
  like_count?: number;
  views?: number;
  has_accepted_answer?: boolean;
  pinned?: boolean;
}

interface RawPost {
  id: number;
  topic_id: number;
  post_number: number;
  username: string;
  created_at: string;
  cooked?: string;
  staff?: boolean;
  admin?: boolean;
  moderator?: boolean;
}

interface RawDetail extends Omit<RawTopic, "pinned"> {
  post_stream?: { posts?: RawPost[] };
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export function parseTopicList(json: unknown): ListedTopic[] {
  const raw: RawTopic[] = (json as { topic_list?: { topics?: RawTopic[] } })?.topic_list?.topics ?? [];
  return raw
    .filter((t) => t.pinned !== true)
    .map((t) => ({
      id: t.id,
      title: t.title,
      slug: t.slug,
      categoryId: t.category_id,
      createdAt: t.created_at,
      lastPostedAt: t.last_posted_at,
      postsCount: t.posts_count,
      likeCount: t.like_count ?? 0,
      views: t.views ?? 0,
      hasAcceptedAnswer: t.has_accepted_answer ?? false,
    }));
}

export function parseTopicDetail(json: unknown): { thread: ThreadRow; posts: PostRow[] } {
  const d = json as RawDetail;
  const rawPosts = d.post_stream?.posts ?? [];
  const posts: PostRow[] = rawPosts.map((p) => ({
    id: p.id,
    threadId: p.topic_id,
    postNumber: p.post_number,
    author: p.username,
    isStaff: !!(p.staff || p.admin || p.moderator),
    createdAt: p.created_at,
    text: stripHtml(p.cooked ?? ""),
  }));

  let firstStaff: PostRow | undefined;
  for (const p of posts) {
    if (p.isStaff && p.postNumber > 1 && (!firstStaff || p.postNumber < firstStaff.postNumber)) firstStaff = p;
  }

  const thread: ThreadRow = {
    id: d.id,
    categoryId: d.category_id,
    title: d.title,
    slug: d.slug,
    createdAt: d.created_at,
    lastPostedAt: d.last_posted_at,
    postsCount: d.posts_count,
    likeCount: d.like_count ?? 0,
    views: d.views ?? 0,
    hasAcceptedAnswer: d.has_accepted_answer ?? false,
    firstStaffReplyAt: firstStaff ? firstStaff.createdAt : null,
    fetchedAt: new Date().toISOString(),
  };
  return { thread, posts };
}

export async function pollForum(db: Db, fetch: Fetcher, base: string): Promise<{ listed: number; fetched: number }> {
  let listed: ListedTopic[];
  try {
    const res = await fetch(`${base}/latest.json`);
    if (res.status !== 200) {
      markError(db, "forum", `HTTP ${res.status}`, new Date().toISOString());
      return { listed: 0, fetched: 0 };
    }
    listed = parseTopicList(JSON.parse(res.text));
  } catch (err) {
    markError(db, "forum", err instanceof Error ? err.message : String(err), new Date().toISOString());
    return { listed: 0, fetched: 0 };
  }

  // Must be computed before the list upserts overwrite the stored last_posted_at / posts_count.
  const ids = threadsNeedingDetail(db, listed).slice(0, DETAIL_LIMIT);

  const fetchedAt = new Date().toISOString();
  for (const t of listed) upsertThread(db, { ...t, fetchedAt });

  let fetched = 0;
  for (const id of ids) {
    try {
      const res = await fetch(`${base}/t/${id}.json`);
      if (res.status !== 200) continue;
      const { thread, posts } = parseTopicDetail(JSON.parse(res.text));
      upsertThread(db, thread);
      upsertPosts(db, posts);
      fetched++;
    } catch {
      // one bad detail must not stop the rest
    }
  }

  markOk(db, "forum", new Date().toISOString());
  return { listed: listed.length, fetched };
}
