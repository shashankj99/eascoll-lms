import type { DatabaseSync } from "node:sqlite";

export function migrateCirculation(db: DatabaseSync) {
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS circulation_loan (
        id INTEGER PRIMARY KEY,
        request_id TEXT NOT NULL UNIQUE,
        copy_id INTEGER NOT NULL REFERENCES catalog_copy(id),
        borrower_id TEXT NOT NULL REFERENCES user(id),
        borrower_role TEXT NOT NULL CHECK (borrower_role IN ('teacher', 'student')),
        checked_out_by TEXT NOT NULL REFERENCES user(id),
        checked_out_at INTEGER NOT NULL,
        due_on TEXT NOT NULL,
        returned_by TEXT REFERENCES user(id),
        returned_at INTEGER,
        CHECK ((returned_at IS NULL) = (returned_by IS NULL)),
        CHECK (returned_at IS NULL OR returned_at >= checked_out_at)
      ) STRICT;
      CREATE UNIQUE INDEX IF NOT EXISTS circulation_one_open_loan
        ON circulation_loan(copy_id) WHERE returned_at IS NULL;
      CREATE INDEX IF NOT EXISTS circulation_borrower_history
        ON circulation_loan(borrower_id, checked_out_at DESC, id DESC);
    `);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
