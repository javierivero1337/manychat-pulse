/**
 * Ordered schema migrations. Kept in TS (not .sql files) so `tsc` ships them in dist.
 * Never edit an applied migration: append a new one.
 */
export const migrations: { version: number; name: string; sql: (embedDims: number) => string }[] = [
  {
    version: 1,
    name: "init",
    sql: (dims) => `
      CREATE TABLE threads (
        id INTEGER PRIMARY KEY,
        category_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        slug TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_posted_at TEXT NOT NULL,
        posts_count INTEGER NOT NULL,
        like_count INTEGER NOT NULL DEFAULT 0,
        views INTEGER NOT NULL DEFAULT 0,
        has_accepted_answer INTEGER NOT NULL DEFAULT 0,
        has_staff_reply INTEGER NOT NULL DEFAULT 0,
        first_staff_reply_at TEXT,
        detail_posts_count INTEGER,
        detail_last_posted_at TEXT,
        fetched_at TEXT NOT NULL
      );
      CREATE INDEX threads_created ON threads(created_at);

      CREATE TABLE posts (
        id INTEGER PRIMARY KEY,
        thread_id INTEGER NOT NULL REFERENCES threads(id),
        post_number INTEGER NOT NULL,
        author TEXT NOT NULL,
        is_staff INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        text TEXT NOT NULL
      );
      CREATE INDEX posts_thread ON posts(thread_id, post_number);

      CREATE TABLE enrichments (
        thread_id INTEGER PRIMARY KEY REFERENCES threads(id),
        prompt_version TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('ok','failed')),
        kind TEXT, area TEXT, app_version TEXT, os TEXT, model TEXT,
        has_request_id INTEGER, ticket_ids TEXT, sentiment INTEGER, summary TEXT,
        error TEXT,
        created_at TEXT NOT NULL
      );

      CREATE VIRTUAL TABLE vec_threads USING vec0(embedding float[${dims}]);

      CREATE TABLE incidents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        impact TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        resolved_at TEXT,
        updates TEXT NOT NULL,
        shortlink TEXT NOT NULL
      );

      CREATE TABLE docs (
        path TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        section TEXT NOT NULL,
        markdown TEXT NOT NULL,
        hash TEXT NOT NULL,
        fetched_at TEXT NOT NULL
      );

      CREATE TABLE source_state (
        source TEXT PRIMARY KEY,
        last_ok_at TEXT,
        last_error TEXT,
        last_error_at TEXT
      );
    `,
  },
  {
    version: 2,
    name: "clusters",
    sql: (dims) => `
      CREATE TABLE clusters (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        area TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_thread_at TEXT NOT NULL,
        thread_count INTEGER NOT NULL,
        representative_thread_id INTEGER NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('open','closed'))
      );

      CREATE TABLE cluster_members (
        thread_id INTEGER PRIMARY KEY REFERENCES threads(id),
        cluster_id INTEGER NOT NULL REFERENCES clusters(id),
        distance REAL NOT NULL,
        assigned_at TEXT NOT NULL
      );
      CREATE INDEX cluster_members_cluster ON cluster_members(cluster_id);

      CREATE VIRTUAL TABLE vec_clusters USING vec0(embedding float[${dims}]);
    `,
  },
];
