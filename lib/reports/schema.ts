import type { DatabaseSync } from "node:sqlite";

export function migrateReports(db: DatabaseSync) {
  db.exec(`
    CREATE INDEX IF NOT EXISTS reports_checkout_time ON circulation_loan(checked_out_at, id);
    CREATE INDEX IF NOT EXISTS reports_return_time ON circulation_loan(returned_at, id) WHERE returned_at IS NOT NULL;
    CREATE INDEX IF NOT EXISTS reports_renewal_time ON circulation_renewal(decided_at, id) WHERE status = 'approved';
    CREATE TABLE IF NOT EXISTS report_export_audit (
      id INTEGER PRIMARY KEY,
      report TEXT NOT NULL CHECK (report IN ('circulation', 'inventory', 'overdue', 'fines')),
      actor_id TEXT NOT NULL REFERENCES user(id),
      filter_query TEXT NOT NULL,
      row_count INTEGER NOT NULL,
      exported_at INTEGER NOT NULL
    ) STRICT;
  `);
}
