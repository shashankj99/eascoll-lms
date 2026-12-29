import type { DatabaseSync } from "node:sqlite";

export function migrateInventory(db: DatabaseSync) {
  if (!db.prepare("PRAGMA table_info(catalog_edition)").all().some((row) => row.name === "revision")) {
    db.exec("ALTER TABLE catalog_edition ADD COLUMN revision INTEGER NOT NULL DEFAULT 0");
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS catalog_edition_change (
      id INTEGER PRIMARY KEY, edition_id INTEGER NOT NULL REFERENCES catalog_edition(id),
      actor_id TEXT NOT NULL REFERENCES user(id), changed_at INTEGER NOT NULL, previous_record TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS catalog_copy_change (
      id INTEGER PRIMARY KEY, copy_id INTEGER NOT NULL REFERENCES catalog_copy(id),
      actor_id TEXT NOT NULL REFERENCES user(id), changed_at INTEGER NOT NULL,
      previous_state TEXT NOT NULL, new_state TEXT NOT NULL, reason TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS catalog_copy_change_history ON catalog_copy_change(copy_id, id DESC);
    CREATE TABLE IF NOT EXISTS catalog_import_audit (
      id INTEGER PRIMARY KEY, actor_id TEXT NOT NULL REFERENCES user(id),
      imported_at INTEGER NOT NULL, copy_count INTEGER NOT NULL, edition_count INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS catalog_stock_check (
      id INTEGER PRIMARY KEY, department_id INTEGER REFERENCES catalog_department(id),
      scope_name TEXT NOT NULL, started_at INTEGER NOT NULL, started_by TEXT NOT NULL REFERENCES user(id),
      closed_at INTEGER, closed_by TEXT REFERENCES user(id),
      CHECK ((closed_at IS NULL) = (closed_by IS NULL))
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS catalog_one_open_stock_check ON catalog_stock_check((1)) WHERE closed_at IS NULL;
    CREATE TABLE IF NOT EXISTS catalog_stock_item (
      check_id INTEGER NOT NULL REFERENCES catalog_stock_check(id),
      accession TEXT NOT NULL COLLATE NOCASE,
      title TEXT, shelf TEXT, expected INTEGER NOT NULL CHECK (expected IN (0, 1)),
      counted_at INTEGER, counted_by TEXT REFERENCES user(id),
      PRIMARY KEY (check_id, accession),
      CHECK ((counted_at IS NULL) = (counted_by IS NULL))
    ) STRICT;
  `);
}
