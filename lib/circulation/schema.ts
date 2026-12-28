import { maxDailyFineMinor, maxPolicyDays } from "./policy.ts";

import type { DatabaseSync } from "node:sqlite";

function createLoanTable(db: DatabaseSync, migrating: boolean) {
  const table = migrating ? "circulation_loan_next" : "circulation_loan";
  db.exec(`
    CREATE TABLE IF NOT EXISTS ${table} (
      id INTEGER PRIMARY KEY,
      request_id TEXT NOT NULL UNIQUE,
      copy_id INTEGER NOT NULL REFERENCES catalog_copy(id),
      borrower_id TEXT NOT NULL REFERENCES circulation_member(id),
      borrower_role TEXT NOT NULL CHECK (borrower_role IN ('teacher', 'student')),
      checked_out_by TEXT NOT NULL REFERENCES user(id),
      checked_out_at INTEGER NOT NULL,
      due_on TEXT NOT NULL,
      returned_by TEXT REFERENCES user(id),
      returned_at INTEGER,
      CHECK ((returned_at IS NULL) = (returned_by IS NULL)),
      CHECK (returned_at IS NULL OR returned_at >= checked_out_at)
    ) STRICT;
  `);
}

export function migrateCirculation(db: DatabaseSync) {
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS circulation_member (
        id TEXT PRIMARY KEY,
        member_number TEXT COLLATE NOCASE UNIQUE,
        name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('teacher', 'student')),
        user_id TEXT UNIQUE REFERENCES user(id)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS circulation_policy (
        id INTEGER PRIMARY KEY,
        role TEXT NOT NULL CHECK (role IN ('teacher', 'student')),
        loan_days INTEGER NOT NULL CHECK (loan_days BETWEEN 1 AND ${maxPolicyDays}),
        grace_days INTEGER NOT NULL CHECK (grace_days BETWEEN 0 AND ${maxPolicyDays}),
        daily_fine_minor INTEGER NOT NULL CHECK (daily_fine_minor BETWEEN 0 AND ${maxDailyFineMinor}),
        changed_by TEXT REFERENCES user(id),
        changed_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS circulation_policy_role_version ON circulation_policy(role, id DESC);
    `);
    const legacy = db.prepare("PRAGMA foreign_key_list(circulation_loan)").all()
      .some((key) => key.from === "borrower_id" && key.table === "user");
    createLoanTable(db, legacy);
    if (legacy) {
      // Preserve borrower IDs and account links so existing members keep their loan history.
      db.exec(`
        INSERT INTO circulation_member (id, name, role, user_id)
        SELECT borrower_id, name, member_role, borrower_id
        FROM (
          SELECT l.borrower_id, u.name,
            CASE WHEN u.role IN ('teacher', 'student') THEN u.role ELSE l.borrower_role END AS member_role,
            row_number() OVER (PARTITION BY l.borrower_id ORDER BY l.checked_out_at DESC, l.id DESC) AS rank
          FROM circulation_loan l JOIN user u ON u.id = l.borrower_id
        )
        WHERE rank = 1;
        INSERT INTO circulation_loan_next
        SELECT id, request_id, copy_id, borrower_id, borrower_role,
          checked_out_by, checked_out_at, due_on, returned_by, returned_at
        FROM circulation_loan;
        DROP TABLE circulation_loan;
        ALTER TABLE circulation_loan_next RENAME TO circulation_loan;
      `);
    }
    const loanColumns = db.prepare("PRAGMA table_info(circulation_loan)").all();
    if (!loanColumns.some((column) => column.name === "policy_id")) {
      db.exec("ALTER TABLE circulation_loan ADD COLUMN policy_id INTEGER REFERENCES circulation_policy(id)");
    }
    if (!loanColumns.some((column) => column.name === "fine_assessed_minor")) {
      db.exec("ALTER TABLE circulation_loan ADD COLUMN fine_assessed_minor INTEGER CHECK (fine_assessed_minor >= 0)");
    }
    const seedPolicy = db.prepare(`
      INSERT INTO circulation_policy (role, loan_days, grace_days, daily_fine_minor, changed_at)
      SELECT ?, 14, 0, 0, ? WHERE NOT EXISTS (SELECT 1 FROM circulation_policy WHERE role = ?)
    `);
    const now = Date.now();
    seedPolicy.run("student", now, "student");
    seedPolicy.run("teacher", now, "teacher");
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS circulation_one_open_loan
        ON circulation_loan(copy_id) WHERE returned_at IS NULL;
      CREATE INDEX IF NOT EXISTS circulation_borrower_history
        ON circulation_loan(borrower_id, checked_out_at DESC, id DESC);
      CREATE INDEX IF NOT EXISTS circulation_open_loans_by_borrower
        ON circulation_loan(borrower_id, copy_id) WHERE returned_at IS NULL;
      CREATE INDEX IF NOT EXISTS catalog_copy_state_accession
        ON catalog_copy(state, accession);
      CREATE INDEX IF NOT EXISTS circulation_open_due
        ON circulation_loan(due_on, id) WHERE returned_at IS NULL;
      CREATE INDEX IF NOT EXISTS circulation_assessed_fines
        ON circulation_loan(returned_at DESC, id DESC) WHERE fine_assessed_minor > 0;
      CREATE TABLE IF NOT EXISTS circulation_fine_entry (
        id INTEGER PRIMARY KEY,
        loan_id INTEGER NOT NULL REFERENCES circulation_loan(id),
        request_id TEXT NOT NULL UNIQUE,
        kind TEXT NOT NULL CHECK (kind IN ('payment', 'waiver')),
        amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
        reason TEXT,
        recorded_by TEXT NOT NULL REFERENCES user(id),
        recorded_at INTEGER NOT NULL,
        CHECK (
          (kind = 'payment' AND reason IS NULL) OR
          (kind = 'waiver' AND reason IS NOT NULL AND length(trim(reason)) BETWEEN 1 AND 500)
        )
      ) STRICT;
      CREATE INDEX IF NOT EXISTS circulation_fine_entry_loan
        ON circulation_fine_entry(loan_id, id DESC);
      CREATE TABLE IF NOT EXISTS circulation_hold (
        id INTEGER PRIMARY KEY,
        edition_id INTEGER NOT NULL REFERENCES catalog_edition(id),
        borrower_id TEXT NOT NULL REFERENCES circulation_member(id),
        status TEXT NOT NULL DEFAULT 'queued'
          CHECK (status IN ('queued', 'ready', 'fulfilled', 'canceled', 'expired')),
        requested_at INTEGER NOT NULL,
        copy_id INTEGER REFERENCES catalog_copy(id),
        ready_at INTEGER,
        ready_by TEXT REFERENCES user(id),
        pickup_until TEXT,
        closed_at INTEGER,
        closed_by TEXT REFERENCES user(id),
        close_reason TEXT,
        CHECK (status NOT IN ('ready', 'fulfilled') OR
          (copy_id IS NOT NULL AND ready_at IS NOT NULL AND ready_by IS NOT NULL AND pickup_until IS NOT NULL)),
        CHECK ((closed_at IS NULL) = (status IN ('queued', 'ready')))
      ) STRICT;
      CREATE UNIQUE INDEX IF NOT EXISTS circulation_one_active_hold
        ON circulation_hold(edition_id, borrower_id) WHERE status IN ('queued', 'ready');
      CREATE UNIQUE INDEX IF NOT EXISTS circulation_one_ready_hold_per_copy
        ON circulation_hold(copy_id) WHERE status = 'ready';
      CREATE INDEX IF NOT EXISTS circulation_hold_queue ON circulation_hold(edition_id, status, id);
      CREATE INDEX IF NOT EXISTS circulation_hold_borrower ON circulation_hold(borrower_id, id DESC);
      CREATE INDEX IF NOT EXISTS circulation_hold_pickup ON circulation_hold(status, pickup_until);
      CREATE TABLE IF NOT EXISTS circulation_renewal (
        id INTEGER PRIMARY KEY,
        loan_id INTEGER NOT NULL REFERENCES circulation_loan(id),
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined', 'canceled')),
        previous_due_on TEXT NOT NULL,
        requested_at INTEGER NOT NULL,
        decided_at INTEGER,
        decided_by TEXT REFERENCES user(id),
        new_due_on TEXT,
        reason TEXT,
        CHECK ((status = 'approved') = (new_due_on IS NOT NULL)),
        CHECK ((status = 'pending') = (decided_at IS NULL)),
        CHECK (status <> 'declined' OR (reason IS NOT NULL AND length(trim(reason)) > 0))
      ) STRICT;
      CREATE UNIQUE INDEX IF NOT EXISTS circulation_one_open_renewal
        ON circulation_renewal(loan_id) WHERE status = 'pending';
      CREATE UNIQUE INDEX IF NOT EXISTS circulation_one_approved_renewal
        ON circulation_renewal(loan_id) WHERE status = 'approved';
      CREATE INDEX IF NOT EXISTS circulation_renewal_queue ON circulation_renewal(status, id);
      CREATE INDEX IF NOT EXISTS circulation_renewal_history ON circulation_renewal(loan_id, id DESC);
      CREATE VIEW IF NOT EXISTS circulation_fine_balance AS
        SELECT loan_id, borrower_id, assessed_minor, paid_minor, waived_minor,
          assessed_minor - paid_minor - waived_minor AS remaining_minor
        FROM (
          SELECT l.id AS loan_id, l.borrower_id, l.fine_assessed_minor AS assessed_minor,
            COALESCE((SELECT SUM(amount_minor) FROM circulation_fine_entry
              WHERE loan_id = l.id AND kind = 'payment'), 0) AS paid_minor,
            COALESCE((SELECT SUM(amount_minor) FROM circulation_fine_entry
              WHERE loan_id = l.id AND kind = 'waiver'), 0) AS waived_minor
          FROM circulation_loan l
          WHERE l.returned_at IS NOT NULL AND l.fine_assessed_minor > 0
        );
    `);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
