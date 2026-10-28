import type { Enrichment } from "../enrich/schema.js";
import type { IncidentRow, SourceState } from "../store/types.js";

export type { Enrichment };
export type { SourceState, IncidentRow };

export type ThreadView = {
  id: number;
  title: string;
  url: string;
  categoryId: number;
  category: string;
  createdAt: string;
  postsCount: number;
  hoursWithoutStaff: number | null;
  enrichment: Enrichment | null;
};

export type NowView = {
  generatedAt: string;
  sources: SourceState[];
  stats: { threads24h: number; waiting4h: number; activeIncidents: number; grokShare24h: number };
  topArea2h: { area: string; count: number } | null;
  volume: { hour: string; count: number }[];
  incidents: IncidentRow[];
  waiting: ThreadView[];
};

export type PostView = { postNumber: number; author: string; isStaff: boolean; createdAt: string; text: string };

/** One thread for the detail sheet: the row plus its opening post and the first staff reply, if any. */
export type ThreadDetailView = {
  thread: ThreadView;
  firstPost: PostView | null;
  firstStaffReply: PostView | null;
};

export type HealthView = {
  ok: true;
  sources: SourceState[];
  counts: {
    threads: number;
    enriched: number;
    enrichFailed: number;
    docs: number;
    incidents: number;
    clusters: number;
    clustered: number;
  };
};
