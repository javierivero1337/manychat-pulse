import type Database from "better-sqlite3";
import type { Enrichment } from "../enrich/schema.js";

export type Db = Database.Database;

export type ThreadRow = {
  id: number;
  categoryId: number;
  title: string;
  slug: string;
  createdAt: string;
  lastPostedAt: string;
  postsCount: number;
  likeCount: number;
  views: number;
  hasAcceptedAnswer: boolean;
  /** Only known after a detail fetch; list polls leave the stored value alone. */
  firstStaffReplyAt?: string | null;
  fetchedAt: string;
};

/** What a Discourse topic list tells us, before any detail fetch. */
export type ListedTopic = Omit<ThreadRow, "firstStaffReplyAt" | "fetchedAt">;

export type PostRow = {
  id: number;
  threadId: number;
  postNumber: number;
  author: string;
  isStaff: boolean;
  createdAt: string;
  text: string;
};

export type ThreadForEnrich = {
  id: number;
  title: string;
  categoryId: number;
  posts: PostRow[];
};

/** A thread plus its enrichment, as read models consume it. The API maps it to ThreadView. */
export type ThreadRecord = ThreadRow & {
  firstStaffReplyAt: string | null;
  hasStaffReply: boolean;
  enrichment: Enrichment | null;
};

export type IncidentUpdate = { status: string; body: string; createdAt: string };

export type IncidentRow = {
  id: string;
  name: string;
  impact: string;
  status: string;
  createdAt: string;
  resolvedAt: string | null;
  updates: IncidentUpdate[];
  shortlink: string;
};

export type DocRow = {
  path: string;
  title: string;
  section: string;
  markdown: string;
  hash: string;
  fetchedAt: string;
};

export type SourceName = "updates" | "circle" | "forum" | "status" | "docs" | "enrich" | "cluster" | "docindex" | "synth" | "backfill";

export type SourceState = {
  source: SourceName;
  lastOkAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
};

export type ClusterKind = "issue" | "feature";

export type ClusterRow = {
  id: number;
  kind: ClusterKind;
  area: string;
  createdAt: string;
  lastThreadAt: string;
  threadCount: number;
  representativeThreadId: number;
  status: "open" | "closed";
};

/** An enriched thread with a vector that no cluster has claimed yet. */
export type Unclustered = {
  threadId: number;
  createdAt: string;
  area: string;
  embedding: Float32Array;
  /** From the enrichment: feature threads only cluster with feature threads. Defaults to "issue". */
  kind?: ClusterKind;
};

export type DocChunk = { id: number; path: string; ord: number; heading: string; text: string; docHash: string };

export type Verdict = "covered" | "stale" | "missing";

/** One Opus breakdown of a cluster. A failed row keeps only the error. */
export type SynthRow = {
  clusterId: number;
  promptVersion: string;
  status: "ok" | "failed";
  threadCountAt: number;
  label: string | null;
  summary: string | null;
  verdict: Verdict | null;
  reason: string | null;
  citedPaths: string[];
  article: string | null;
  reply: string | null;
  error: string | null;
  attemptedAt: string;
};
