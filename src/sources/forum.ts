import { getSourceStates, markError, markOk } from "../store/sourceState.js";
import { threadsMissingDetail, threadsNeedingDetail, upsertPosts, upsertThread } from "../store/threads.js";
import type { Db, ListedTopic, PostRow, ThreadRow } from "../store/types.js";
import type { Fetcher } from "./fetcher.js";

const DETAIL_LIMIT = 40;
/** How far back the detail backlog reaches; older never-detailed threads are left alone. */
const BACKLOG_DAYS = 7;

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

/** Cooked Discourse HTML → plain text that keeps block structure: paragraphs, headings and list items become
 *  lines separated by a blank line, so the detail sheet can render them as paragraphs. */
function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h[1-6]|li|pre|blockquote|div|tr)>/gi, "\n\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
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

/** /latest pages read per poll at most (30 topics each). Enough to cover 48 h on a cold start. */
const MAX_PAGES = 8;
const BACKFILL_MS = 48 * 3_600_000;
/** Re-read a little before the last good poll so a slow page or clock skew can't drop a bump. */
const OVERLAP_MS = 10 * 60_000;

function hasMore(json: unknown): boolean {
  return !!(json as { topic_list?: { more_topics_url?: string } })?.topic_list?.more_topics_url;
}

/**
 * Lists /latest (ordered by last activity) page by page until a page reaches past the cutoff: 48 h back on a
 * cold start, otherwise just past the previous good poll. A thread created in the window was active in it too,
 * so this sees every new thread. Then fetches details for threads that are new or changed.
 */
export async function pollForum(
  db: Db,
  fetch: Fetcher,
  base: string,
  opts: { now?: Date; maxPages?: number } = {},
): Promise<{ listed: number; fetched: number }> {
  const nowMs = (opts.now ?? new Date()).getTime();
  const lastOk = getSourceStates(db).find((s) => s.source === "forum")?.lastOkAt;
  const cutoffMs = lastOk ? Math.max(nowMs - BACKFILL_MS, Date.parse(lastOk) - OVERLAP_MS) : nowMs - BACKFILL_MS;

  const byId = new Map<number, ListedTopic>();
  for (let page = 0; page < (opts.maxPages ?? MAX_PAGES); page++) {
    const url = page === 0 ? `${base}/latest.json` : `${base}/latest.json?page=${page}`;
    let json: unknown;
    try {
      const res = await fetch(url);
      if (res.status !== 200) {
        if (page === 0) {
          markError(db, "forum", `HTTP ${res.status}`, new Date().toISOString());
          return { listed: 0, fetched: 0 };
        }
        break; // a later page failing keeps what we have; the next poll overlaps it
      }
      json = JSON.parse(res.text);
    } catch (err) {
      if (page === 0) {
        markError(db, "forum", err instanceof Error ? err.message : String(err), new Date().toISOString());
        return { listed: 0, fetched: 0 };
      }
      break;
    }
    const topics = parseTopicList(json);
    for (const t of topics) if (!byId.has(t.id)) byId.set(t.id, t);
    const oldest = Math.min(...topics.map((t) => Date.parse(t.lastPostedAt)));
    if (topics.length === 0 || oldest < cutoffMs || !hasMore(json)) break;
  }
  const listed = [...byId.values()];

  // Must be computed before the list upserts overwrite the stored last_posted_at / posts_count.
  const ids = threadsNeedingDetail(db, listed).slice(0, DETAIL_LIMIT);

  const fetchedAt = new Date().toISOString();
  for (const t of listed) upsertThread(db, { ...t, fetchedAt });

  // Spare detail budget goes to the backlog: threads stored by an earlier poll that never got their posts.
  const spare = DETAIL_LIMIT - ids.length;
  if (spare > 0) {
    const since = new Date(nowMs - BACKLOG_DAYS * 86_400_000).toISOString();
    for (const id of threadsMissingDetail(db, spare + ids.length, since)) {
      if (ids.length >= DETAIL_LIMIT) break;
      if (!ids.includes(id)) ids.push(id);
    }
  }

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
