import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { migrateCatalog } from "../lib/catalog/schema.ts";
import { migrateCirculation } from "../lib/circulation/schema.ts";
import { makeCsv } from "../lib/reports/csv.ts";
import { reportFilters } from "../lib/reports/filters.ts";
import { readReport, reportTotals } from "../lib/reports/query.ts";
import { migrateReports } from "../lib/reports/schema.ts";

const today = "2027-01-04";
const midnight = Date.parse("2027-01-03T18:15:00Z");
const day = 86_400_000;

function data() {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE user (id TEXT PRIMARY KEY)");
  migrateCatalog(db);
  migrateCirculation(db);
  migrateReports(db);
  db.exec(`
    INSERT INTO user VALUES ('admin');
    INSERT INTO circulation_member (id, name, role) VALUES ('student', 'Student', 'student'), ('teacher', 'Teacher', 'teacher');
    INSERT INTO catalog_edition (id, title, author, publisher, edition_label) VALUES (1, 'Shared', '', '', ''), (2, 'Other', '', '', '');
    INSERT INTO catalog_department VALUES (1, 'Civil', 'civil'), (2, 'Computer', 'computer'), (3, 'Electrical', 'electrical');
    INSERT INTO catalog_edition_department VALUES (1, 1), (1, 2);
    INSERT INTO catalog_copy (id, edition_id, accession, shelf, condition, state, added_by, added_at)
      VALUES (1, 1, 'A1', 'A', 'good', 'on_loan', 'admin', 1),
        (2, 1, 'A2', 'A', 'good', 'available', 'admin', 1),
        (3, 2, 'B1', 'B', 'good', 'available', 'admin', 1),
        (4, 2, 'B2', 'B', 'good', 'withdrawn', 'admin', 1);
    INSERT INTO circulation_hold (edition_id, borrower_id, requested_at) VALUES (1, 'teacher', 1);
    UPDATE circulation_policy SET grace_days = 1, daily_fine_minor = 250 WHERE role = 'student';
  `);
  const issue = db.prepare(`
    INSERT INTO circulation_loan (id, request_id, copy_id, borrower_id, borrower_role, checked_out_by, checked_out_at,
      due_on, returned_by, returned_at, policy_id, fine_assessed_minor)
    VALUES (?, ?, ?, ?, ?, 'admin', ?, ?, ?, ?, ?, ?)
  `);
  issue.run(1, "a", 1, "student", "student", midnight - 1, "2027-01-01", null, null, 1, null);
  issue.run(2, "b", 2, "teacher", "teacher", midnight, "2027-01-11", "admin", midnight + 3000, 2, 425);
  issue.run(3, "c", 3, "student", "student", midnight + day, "2027-01-10", "admin", midnight + day + 1000, 1, 100);
  db.prepare(`
    INSERT INTO circulation_renewal (loan_id, status, previous_due_on, requested_at, decided_at, decided_by, new_due_on)
    VALUES (2, 'approved', '2027-01-07', ?, ?, 'admin', '2027-01-11')
  `).run(midnight + 1000, midnight + 2000);
  db.exec(`
    INSERT INTO circulation_fine_entry (loan_id, request_id, kind, amount_minor, reason, recorded_by, recorded_at)
    VALUES (2, 'pay2', 'payment', 125, NULL, 'admin', 1), (2, 'waive2', 'waiver', 100, 'Approved', 'admin', 2),
      (3, 'pay3', 'payment', 100, NULL, 'admin', 3);
  `);
  return db;
}

test("includes the Kathmandu date boundaries and preserves activity counts across department and role filters", () => {
  using db = data();
  const { filters } = reportFilters({ report: "circulation", from: today, to: today, department: "1", role: "teacher" }, today);
  assert.deepEqual(readReport(db, filters, today, 25).map((row) => row.event), ["Return", "Renewal", "Checkout"]);
  assert.deepEqual({ ...reportTotals(db, filters, today) }, { rows: 3, checkouts: 1, returns: 1, renewals: 1 });
  assert.equal(readReport(db, filters, today, 1, 1)[0].event, "Renewal");
});

test("includes shared editions in each department with distinct overall totals", () => {
  using db = data();
  const { filters } = reportFilters({ report: "inventory" }, today);
  const rows = readReport(db, filters, today, 25);
  assert.deepEqual(rows.map((row) => [row.department, row.copies, row.available, row.held]), [
    ["Civil", 2, 0, 1], ["Computer", 2, 0, 1], ["Electrical", 0, 0, 0], ["Unassigned", 2, 1, 0],
  ]);
  assert.deepEqual({ ...reportTotals(db, filters, today) }, { rows: 4, editions: 2, copies: 4, available: 1 });
  assert.deepEqual({ ...reportTotals(db, { ...filters, department: "unassigned" }, today) }, {
    rows: 1, editions: 1, copies: 2, available: 1,
  });
});

test("overdues use open loans, grace days and the original daily rate", () => {
  using db = data();
  const { filters } = reportFilters({ report: "overdue" }, today);
  const rows = readReport(db, filters, today, 25);
  assert.deepEqual(rows.map((row) => [row.accession, row.days, row.accrued_minor]), [["A1", 3, 500]]);
  assert.deepEqual({ ...reportTotals(db, filters, today) }, { rows: 1, accrued_minor: 500 });
  assert.deepEqual(readReport(db, { ...filters, role: "teacher" }, today, 25), []);
});

test("fine balances reflect payments and waivers without double-counting shared editions", () => {
  using db = data();
  const { filters } = reportFilters({ report: "fines", balance: "outstanding" }, today);
  assert.deepEqual({ ...reportTotals(db, filters, today) }, {
    rows: 1, assessed_minor: 425, paid_minor: 125, waived_minor: 100, remaining_minor: 200,
  });
  const settled = readReport(db, { ...filters, balance: "settled" }, today, 25);
  assert.deepEqual(settled.map((row) => [row.accession, row.remaining_minor]), [["B1", 0]]);
});

test("CSV quoting keeps embedded commas and line breaks in cells and neutralizes leading spreadsheet formulas", () => {
  assert.equal(makeCsv(["Book", "Count"], [
    ['Title, "edition"\n2027', 4], [" =HYPERLINK()", 0], ["\t@SUM(1,2)", null], ["＝1+1", 1],
  ]), "\"Book\",\"Count\"\r\n\"Title, \"\"edition\"\"\n2027\",4\r\n\"' =HYPERLINK()\",0\r\n\"'\t@SUM(1,2)\",\r\n\"'＝1+1\",1\r\n");
});
