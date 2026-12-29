import type { DatabaseSync } from "node:sqlite";

export function migrateNotifications(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS notification_email (
      id INTEGER PRIMARY KEY,
      message_key TEXT NOT NULL DEFAULT (lower(hex(randomblob(16)))) UNIQUE,
      kind TEXT NOT NULL CHECK (kind IN ('due_reminder', 'overdue', 'hold_ready')),
      loan_id INTEGER REFERENCES circulation_loan(id),
      hold_id INTEGER REFERENCES circulation_hold(id),
      event_date TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      available_at INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'skipped')),
      attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
      lease_token TEXT,
      lease_until INTEGER,
      finished_at INTEGER,
      outcome TEXT,
      CHECK (
        (kind = 'hold_ready' AND hold_id IS NOT NULL AND loan_id IS NULL) OR
        (kind <> 'hold_ready' AND loan_id IS NOT NULL AND hold_id IS NULL)
      ),
      CHECK ((status = 'sending') = (lease_token IS NOT NULL AND lease_until IS NOT NULL))
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS notification_one_loan_email
      ON notification_email(loan_id, kind, event_date) WHERE loan_id IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS notification_one_pickup_email
      ON notification_email(hold_id) WHERE hold_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS notification_retry_time ON notification_email(status, available_at, id);
    CREATE INDEX IF NOT EXISTS notification_lease_time ON notification_email(status, lease_until);
    CREATE INDEX IF NOT EXISTS notification_sent_time ON notification_email(finished_at) WHERE status = 'sent';
  `);
}
