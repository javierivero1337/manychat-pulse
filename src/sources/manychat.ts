import { markError, markOk } from "../store/sourceState.js";
import { threadsNeedingDetail, upsertPosts, upsertThread } from "../store/threads.js";
import type { Db, PostRow, ThreadRow } from "../store/types.js";
import type { Fetcher } from "./fetcher.js";

export const MANYCHAT_BASE = "https://community.manychat.com";
export const MANYCHAT_SECTIONS = [
  "ask-and-troubleshoot-5",
  "general-q-a-43",
  "known-issues-tracker-70",
  "welcome-to-the-manychat-community-41",
];

type Topic = {
  publicId: string; categoryId: string; categoryName: string; title: string; content: string;
  topicUrl: { destination: string }; publishedAt: string; lastActivityAt: string;
  replyCount: number; likes: number; views: number; hasBestAnswer: boolean; sticky: boolean;
  author: { username: string };
};
type Reply = { publicReplyId: string; authorId: string; repliedAt: string; content: string };
type Detail = {
  topic: { content: string };
  authors: Record<string, { name: string; userTitle: string }>;
  repliesProps: { replies: Reply[] };
};

function decode(text: string): string {
  const named: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
  return text.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (entity, code: string) => {
    if (!code.startsWith("#")) return named[code.toLowerCase()] ?? entity;
    const hex = code[1]?.toLowerCase() === "x";
    const value = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
    return value <= 0x10ffff ? String.fromCodePoint(value) : entity;
  });
}

export function plain(html: string): string {
  return decode(html.replace(/<br\s*\/?>|<\/(?:p|div|li|blockquote|h[1-6])>/gi, "\n")
    .replace(/<[^>]*>/g, "")).trim().slice(0, 20_000);
}

function props<T>(html: string, key: string, valid: (value: unknown) => boolean = () => true): T {
  for (const match of html.matchAll(/\bdata-props="([^"]*)"/g)) {
    const raw = decode(match[1]!);
    if (!raw.includes(`"${key}":`)) continue;
    const value = JSON.parse(raw);
    if (Object.hasOwn(value, key) && valid(value[key])) return value as T;
  }
  throw new Error(`Manychat page did not expose ${key}`);
}

async function page(fetch: Fetcher, url: string): Promise<string> {
  const res = await fetch(url);
  if (res.status !== 200) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text;
}

export async function pollManychat(db: Db, fetch: Fetcher, options: { since?: string; detailLimit?: number } = {}) {
  const fetchedAt = new Date().toISOString();
  const topics = new Map<number, Topic>();
  const errors: string[] = [];
  const sections: { section: string; pages: number; collected: number; complete: boolean }[] = [];
  for (const section of MANYCHAT_SECTIONS) {
    try {
      let url: string | null = `${MANYCHAT_BASE}/${section}?sort=publishedAt`;
      let pages = 0;
      const ids = new Set<number>();
      const visited = new Set<string>();
      while (url) {
        if (visited.has(url) || new URL(url).origin !== MANYCHAT_BASE) throw new Error("Invalid pagination URL");
        visited.add(url);
        const html = await page(fetch, url);
        const { topics: items, nextPageUrl }: { topics: Topic[]; nextPageUrl?: string | null } =
          props(html, "sortLinks");
        pages++;
        for (const topic of items) {
          const id = Number(topic.publicId);
          if ((!options.since && topic.sticky) || !Number.isSafeInteger(id) || id <= 0) continue;
          if (options.since && new Date(topic.publishedAt).toISOString() < options.since) continue;
          if (new URL(topic.topicUrl.destination).origin !== MANYCHAT_BASE) continue;
          topics.set(id, topic);
          ids.add(id);
        }
        const reachedCutoff = options.since && items.some((topic) =>
          !topic.sticky && new Date(topic.publishedAt).toISOString() < options.since!);
        url = options.since && nextPageUrl && !reachedCutoff ? new URL(nextPageUrl, url).href : null;
      }
      sections.push({ section, pages, collected: ids.size, complete: true });
    } catch (error) {
      errors.push(`${section}: ${error instanceof Error ? error.message : error}`);
    }
  }

  const rows = [...topics].map(([id, t]): ThreadRow => ({
    id, categoryId: Number(t.categoryId), title: t.title, slug: new URL(t.topicUrl.destination).pathname,
    createdAt: new Date(t.publishedAt).toISOString(), lastPostedAt: new Date(t.lastActivityAt).toISOString(),
    postsCount: t.replyCount + 1, likeCount: t.likes, views: t.views, hasAcceptedAnswer: t.hasBestAnswer, fetchedAt,
  })).sort((a, b) => b.lastPostedAt.localeCompare(a.lastPostedAt));
  const needsDetail = new Set(threadsNeedingDetail(db, rows));
  let detailRequests = 0;
  let repliesRead = 0;
  for (const row of rows) {
    const topic = topics.get(row.id)!;
    const first: PostRow = {
      id: -row.id, threadId: row.id, postNumber: 1, author: topic.author.username,
      isStaff: false, createdAt: row.createdAt, text: plain(topic.content),
    };
    const posts = [first];
    if (row.postsCount === 1) row.firstStaffReplyAt = null;
    if (row.postsCount > 1 && needsDetail.has(row.id) && detailRequests < (options.detailLimit ?? 12)) {
      detailRequests++;
      try {
        const detail = props<Detail>(await page(fetch, topic.topicUrl.destination), "repliesProps");
        first.text = plain(detail.topic.content);
        for (const [index, reply] of detail.repliesProps.replies.entries()) {
          const author = detail.authors[reply.authorId];
          posts.push({
            id: Number(reply.publicReplyId), threadId: row.id, postNumber: index + 2,
            author: author?.name ?? "Community member", isStaff: /Manychat Team Member|Head of Community/i.test(author?.userTitle ?? ""),
            createdAt: new Date(reply.repliedAt).toISOString(), text: plain(reply.content),
          });
        }
        repliesRead += posts.length - 1;
        if (posts.length === row.postsCount) row.firstStaffReplyAt = posts.find((p) => p.isStaff)?.createdAt ?? null;
      } catch {
        // The list still gives us text and the public reply count. Retry detail on a later poll.
      }
    }
    db.transaction(() => {
      upsertThread(db, row);
      if (needsDetail.has(row.id)) upsertPosts(db, posts);
    })();
  }
  if (errors.length) markError(db, "forum", errors.join(" | "), fetchedAt);
  else markOk(db, "forum", fetchedAt);
  if ((options.since && errors.length) || errors.length === MANYCHAT_SECTIONS.length) throw new Error(errors.join(" | "));
  return { listed: rows.length, detailRequests, repliesRead, sections, errors };
}

export const MANYCHAT_UPDATE_CATEGORY = 500_000;
export const MANYCHAT_CHANGELOG = MANYCHAT_BASE + "/product-updates";

export async function pollManychatUpdates(db: Db, fetch: Fetcher) {
  const fetchedAt = new Date().toISOString();
  const html = await page(fetch, MANYCHAT_CHANGELOG);
  const { productUpdates } = props<{ productUpdates: Topic[] }>(html, "productUpdates", Array.isArray);
  const rows = productUpdates.map((topic): ThreadRow => ({
    id: Number(topic.publicId), categoryId: MANYCHAT_UPDATE_CATEGORY, title: topic.title,
    slug: new URL(topic.topicUrl.destination).pathname, createdAt: new Date(topic.publishedAt).toISOString(),
    lastPostedAt: new Date(topic.lastActivityAt).toISOString(), postsCount: topic.replyCount + 1,
    likeCount: topic.likes, views: topic.views, hasAcceptedAnswer: false, fetchedAt,
  }));
  db.transaction(() => {
    for (const row of rows) upsertThread(db, row);
  })();
  return { listed: rows.length };
}
