DROP TABLE entries;
--> statement-breakpoint
DROP TABLE entry_details;
--> statement-breakpoint
CREATE TABLE maps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE tiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  builtin_key TEXT,
  blob_key TEXT,
  content_type TEXT,
  layer TEXT NOT NULL DEFAULT 'objects',
  passable INTEGER NOT NULL DEFAULT 1,
  destructible INTEGER NOT NULL DEFAULT 0,
  hp INTEGER NOT NULL DEFAULT 1,
  kind TEXT NOT NULL DEFAULT 'decor',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
