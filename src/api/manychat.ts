import { MANYCHAT_ANALYSIS_VERSION } from "../manychat/params.js";
import { MANYCHAT_GUIDES } from "../manychat/docs.js";
import { clustersOfKindActiveSince, clusterThreads } from "../store/clusters.js";
import { getSynth } from "../store/synth.js";
import { CIRCLE_CATEGORY, CIRCLE_URL, publicTopicUrl } from "../sources/circle.js";
import { MANYCHAT_BASE, MANYCHAT_SECTIONS, MANYCHAT_UPDATE_CATEGORY } from "../sources/manychat.js";
import { MANYCHAT_STATUS } from "../sources/manychatStatus.js";
import { incidentsSince } from "../store/incidents.js";
import { getCircleState, getSourceStates } from "../store/sourceState.js";
import { recentThreads, threadPosts } from "../store/threads.js";
import type { Db } from "../store/types.js";
import { referenceGuide, signals } from "./manychatSignals.js";

const DAY = 86_400_000;
const SUPPORT = [43, 58, 61, CIRCLE_CATEGORY];
const CHANNELS = [
  ["Instagram", /\binstagram\b/i],
  ["WhatsApp", /\bwhats[\s-]*app\b/i],
  ["Messenger", /\b(?:messenger|facebook)\b/i],
  ["TikTok", /\btiktok\b/i],
  ["Telegram", /\btelegram\b/i],
] as const;

function topicView(db: Db, thread: ReturnType<typeof recentThreads>[number]) {
  const isCircle = thread.categoryId === CIRCLE_CATEGORY;
  const [first, ...comments] = threadPosts(db, thread.id, isCircle ? 51 : 1);
  const section = thread.slug.split("/")[1] ?? "";
  const text = first?.text ?? "";
  const channels = CHANNELS.filter(([, pattern]) => pattern.test(`${thread.title}\n${text}`)).map(([name]) => name);
  const signal = signals(thread.title, text);
  return {
    id: thread.id, title: thread.title, url: publicTopicUrl(MANYCHAT_BASE, thread.slug, thread.id, thread.categoryId),
    section: isCircle ? "Circle · Ask the community" : section.replace(/-\d+$/, "").replaceAll("-", " "),
    createdAt: thread.createdAt, replies: thread.postsCount - 1, answered: thread.hasAcceptedAnswer,
    categoryId: thread.categoryId, channels, likes: thread.likeCount, excerpt: text.slice(0, 285),
    ...signal,
    guide: referenceGuide(signal.theme, channels.length === 1 ? channels[0]! : null, signal.guide),
    circle: isCircle ? {
      text: text.slice(0, 4000),
      comments: comments.map(({ id, author, createdAt, text }) => ({ id, author, createdAt, text: text.slice(0, 2000) })),
    } : null,
  };
}

export type ManychatTopic = ReturnType<typeof topicView>;

function groups(topics: ManychatTopic[]) {
  const byTheme = new Map<string, ManychatTopic[]>();
  for (const topic of topics) {
    const channel = topic.channels.length === 1 ? topic.channels[0] : null;
    const name = channel ? `${channel} · ${topic.theme}` : topic.theme;
    const current = byTheme.get(name) ?? [];
    current.push(topic);
    byTheme.set(name, current);
  }
  return [...byTheme].map(([name, posts]) => ({
    name, count: posts.length, unanswered: posts.filter((post) => post.replies === 0 && !post.answered).length,
    guide: posts[0]!.guide, posts: posts.slice(0, 5),
  })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function buildManychat(db: Db, now: Date, aiEnabled = false) {
  const nowMs = now.getTime();
  const since = (days: number) => new Date(nowMs - days * DAY).toISOString();
  const all = recentThreads(db, { limit: 100_000 });
  const stored = all.filter((thread) => thread.categoryId !== MANYCHAT_UPDATE_CATEGORY);
  const threads = stored.filter((thread) => thread.createdAt >= since(90)).map((thread) => topicView(db, thread));
  const hour = 3_600_000;
  const lastHour = Math.floor(nowMs / hour) * hour;
  const recent = threads.filter((thread) => thread.createdAt >= since(2));
  const support = threads.filter((thread) => SUPPORT.includes(thread.categoryId));
  const issues = stored.filter((thread) => thread.categoryId === 70).slice(0, 12).map((thread) => topicView(db, thread));
  const open = support.filter((thread) => thread.replies === 0 && !thread.answered);
  const waiting = open.filter((thread) => Date.parse(thread.createdAt) <= nowMs - 4 * hour);
  const reports = support.filter((thread) => thread.problem && !thread.request);
  const recurring = groups(reports.filter((thread) => thread.theme !== "Other")).filter((group) => group.count >= 2);
  const sourceStates = getSourceStates(db);
  const byThread = new Map(threads.map((topic) => [topic.id, topic]));
  const clusterViews = (kind: "issue" | "feature") => clustersOfKindActiveSince(db, kind, since(90))
    .filter((cluster) => cluster.threadCount >= (kind === "feature" ? 1 : 2))
    .sort((a, b) => b.threadCount - a.threadCount || b.lastThreadAt.localeCompare(a.lastThreadAt))
    .flatMap((cluster) => {
      const topics = clusterThreads(db, cluster.id).reverse().flatMap((thread) => {
        const topic = byThread.get(thread.id);
        return topic ? [topic] : [];
      });
      if (topics.length < (kind === "feature" ? 1 : 2)) return [];
      const saved = getSynth(db, cluster.id);
      const analysis = saved?.status === "ok" && saved.promptVersion === MANYCHAT_ANALYSIS_VERSION ? saved : null;
      // A screened-out feature candidate records a successful analysis with no draft.
      if (kind === "feature" && analysis && !analysis.reply) return [];
      return [{
        kind, id: cluster.id, area: cluster.area, count: topics.length,
        lastThreadAt: topics[0]!.createdAt, firstThreadAt: topics.at(-1)!.createdAt,
        evidence: topics.map(({ id, title, url, createdAt, section }) => ({ id, title, url, createdAt, section })),
        label: analysis?.label ?? topics[0]!.title,
        analysis: analysis && {
          summary: analysis.summary, verdict: analysis.verdict, reason: analysis.reason, article: analysis.article,
          reply: analysis.reply, attemptedAt: analysis.attemptedAt, threadCountAt: analysis.threadCountAt,
          citations: MANYCHAT_GUIDES.filter((doc) => analysis.citedPaths.includes(doc.url))
            .map(({ title, url }) => ({ title, url })),
        },
      }];
    }).slice(0, 20);
  const coverage = (circle: boolean) => {
    const posts = stored.filter((thread) => (thread.categoryId === CIRCLE_CATEGORY) === circle);
    const inWindow = posts.filter((thread) => thread.createdAt >= since(90));
    return {
      total: posts.length, inWindow: inWindow.length,
      oldestInWindow: inWindow.at(-1)?.createdAt ?? null, oldestStored: posts.at(-1)?.createdAt ?? null,
      latest: posts[0]?.createdAt ?? null,
    };
  };
  const windows = [7, 30, 90].map((days) => ({
    days,
    channels: CHANNELS.map(([name]) => {
      const matches = threads.filter((thread) => thread.channels.some((channel) => channel === name));
      const current = matches.filter((thread) => thread.createdAt >= since(days));
      return {
        name, current: current.length,
        previous: days === 90 ? null : matches.filter((thread) => thread.createdAt >= since(days * 2) && thread.createdAt < since(days)).length,
        posts: current.slice(0, 4),
      };
    }).sort((a, b) => b.current - a.current),
  }));

  return {
    generatedAt: now.toISOString(), windowStart: since(90),
    sources: MANYCHAT_SECTIONS.map((section) => MANYCHAT_BASE + "/" + section),
    circle: { url: CIRCLE_URL, state: getCircleState(db), coverage: coverage(true) },
    forum: sourceStates.find((state) => state.source === "forum") ?? null,
    forumCoverage: coverage(false),
    status: sourceStates.find((state) => state.source === "status") ?? null,
    statusUrl: MANYCHAT_STATUS,
    ai: {
      enabled: aiEnabled, guides: MANYCHAT_GUIDES.length, clusters: clusterViews("issue"), features: clusterViews("feature"),
      state: sourceStates.find((state) => state.source === "synth") ?? null,
      clusterState: sourceStates.find((state) => state.source === "cluster") ?? null,
    },
    circleArchive: stored.filter((thread) => thread.categoryId === CIRCLE_CATEGORY).map((thread) => topicView(db, thread)),
    coverage: {
      recent: recent.length, total: threads.length, newToday: recent.filter((thread) => thread.createdAt >= since(1)).length,
      waiting: waiting.length, waitingRecent: waiting.filter((thread) => thread.createdAt >= since(2)).length,
      noReplies: open.filter((thread) => thread.createdAt >= since(2)).length,
      channels: CHANNELS.map(([name]) => ({ name, count: recent.filter((thread) => thread.channels.includes(name)).length }))
        .filter(({ count }) => count > 0).sort((a, b) => b.count - a.count),
    },
    volume: Array.from({ length: 48 }, (_, i) => {
      const start = lastHour - (47 - i) * hour;
      return { hour: new Date(start).toISOString(), count: recent.filter((t) => {
        const published = Date.parse(t.createdAt);
        return published >= start && published < start + hour;
      }).length };
    }),
    issues,
    threads: threads.slice(0, 25),
    incidents: incidentsSince(db, since(90)).map((notice) => {
      const signal = signals(notice.name, "");
      const related = signal.theme === "Follow to DM"
        ? threads.filter((post) => post.theme === signal.theme && post.problem).slice(0, 4) : [];
      return { ...notice, related };
    }),
    recurring: recurring.slice(0, 12),
    docs: recurring.filter((group) => group.unanswered > 0)
      .sort((a, b) => b.unanswered - a.unanswered || b.count - a.count).slice(0, 12),
    requests: groups(support.filter((thread) => thread.request)).slice(0, 14),
    daily: Array.from({ length: 90 }, (_, i) => {
      const end = nowMs - (89 - i) * DAY;
      const start = end - DAY;
      const posts = threads.filter((thread) => Date.parse(thread.createdAt) >= start && Date.parse(thread.createdAt) < end);
      return { day: new Date(start).toISOString(), forum: posts.filter((post) => !post.circle).length, circle: posts.filter((post) => post.circle).length };
    }),
    windows,
  };
}

export type ManychatView = ReturnType<typeof buildManychat>;
