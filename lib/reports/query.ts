import type { DatabaseSync } from "node:sqlite";
import { addCalendarDays } from "../circulation/date.ts";
import type { ReportRow } from "./columns.ts";
import type { Filters } from "./filters.ts";

type Value = number | string;
type Plan = { sql: string; parameters: Value[]; order: string; totals: string };

function departmentScope(edition: string, department: string, values: Value[]) {
  if (!department) return "";
  const assigned = "SELECT 1 FROM catalog_edition_department d WHERE d.edition_id = " + edition;
  if (department === "unassigned") return " AND NOT EXISTS (" + assigned + ")";
  values.push(Number(department));
  return " AND EXISTS (" + assigned + " AND d.department_id = ?)";
}

function borrowerScope(filters: Filters, values: Value[]) {
  const department = departmentScope("c.edition_id", filters.department, values);
  if (!filters.role) return department;
  values.push(filters.role);
  return department + " AND l.borrower_role = ?";
}

const loanIdentity = "e.title, c.accession, m.name AS borrower, m.member_number, l.borrower_role";
const loanJoins = `
  JOIN catalog_copy c ON c.id = l.copy_id JOIN catalog_edition e ON e.id = c.edition_id
  JOIN circulation_member m ON m.id = l.borrower_id
`;

function circulation(filters: Filters): Plan {
  const start = Date.parse(filters.from + "T00:00:00+05:45");
  const end = Date.parse(addCalendarDays(filters.to, 1) + "T00:00:00+05:45");
  const parameters: Value[] = [start, end, start, end, start, end];
  const scope = borrowerScope(filters, parameters);
  return {
    sql: `
      WITH activity AS (
        SELECT id AS loan_id, 'Checkout' AS event, checked_out_at AS occurred_at, NULL AS new_due_on
        FROM circulation_loan WHERE checked_out_at >= ? AND checked_out_at < ?
        UNION ALL
        SELECT id, 'Return', returned_at, NULL
        FROM circulation_loan WHERE returned_at >= ? AND returned_at < ?
        UNION ALL
        SELECT loan_id, 'Renewal', decided_at, new_due_on
        FROM circulation_renewal WHERE status = 'approved' AND decided_at >= ? AND decided_at < ?
      ),
      report_rows AS (
        SELECT l.id, a.event, a.occurred_at, a.new_due_on, ${loanIdentity}
        FROM activity a JOIN circulation_loan l ON l.id = a.loan_id ${loanJoins}
        WHERE 1 = 1 ${scope}
      )
    `,
    parameters, order: "occurred_at DESC, id DESC, event",
    totals: `SELECT COUNT(*) AS rows, COUNT(*) FILTER (WHERE event = 'Checkout') AS checkouts,
      COUNT(*) FILTER (WHERE event = 'Return') AS returns,
      COUNT(*) FILTER (WHERE event = 'Renewal') AS renewals FROM report_rows`,
  };
}

function inventory(filters: Filters, today: string): Plan {
  const parameters: Value[] = [today];
  const editionScope = departmentScope("e.id", filters.department, parameters);
  const groupScope = !filters.department ? "" : filters.department === "unassigned" ? "WHERE g.id IS NULL" : "WHERE g.id = ?";
  if (filters.department && filters.department !== "unassigned") parameters.push(Number(filters.department));

  return {
    sql: `
      WITH stock AS (
        SELECT e.id, COUNT(c.id) AS copies,
          COUNT(*) FILTER (WHERE c.state = 'available') AS physical_available,
          COUNT(*) FILTER (WHERE c.state = 'on_loan') AS on_loan,
          COUNT(*) FILTER (WHERE c.state = 'lost') AS lost,
          COUNT(*) FILTER (WHERE c.state = 'damaged') AS damaged,
          COUNT(*) FILTER (WHERE c.state = 'under_repair') AS under_repair,
          COUNT(*) FILTER (WHERE c.state = 'withdrawn') AS withdrawn,
          (SELECT COUNT(*) FROM circulation_hold h WHERE h.edition_id = e.id
            AND (h.status = 'queued' OR (h.status = 'ready' AND h.pickup_until >= ?))) AS holds
        FROM catalog_edition e LEFT JOIN catalog_copy c ON c.edition_id = e.id
        WHERE 1 = 1 ${editionScope} GROUP BY e.id
      ),
      links AS (
        SELECT edition_id, department_id FROM catalog_edition_department
        UNION ALL
        SELECT s.id, NULL FROM stock s
        WHERE NOT EXISTS (SELECT 1 FROM catalog_edition_department d WHERE d.edition_id = s.id)
      ),
      department_groups AS (
        SELECT id, name FROM catalog_department UNION ALL SELECT NULL, 'Unassigned'
      ),
      report_rows AS (
        SELECT g.id, g.name AS department, COUNT(s.id) AS editions, COALESCE(SUM(s.copies), 0) AS copies,
          COALESCE(SUM(MAX(0, s.physical_available - s.holds)), 0) AS available,
          COALESCE(SUM(MIN(s.physical_available, s.holds)), 0) AS held,
          COALESCE(SUM(s.on_loan), 0) AS on_loan, COALESCE(SUM(s.lost), 0) AS lost,
          COALESCE(SUM(s.damaged), 0) AS damaged, COALESCE(SUM(s.under_repair), 0) AS under_repair,
          COALESCE(SUM(s.withdrawn), 0) AS withdrawn
        FROM department_groups g LEFT JOIN links d ON d.department_id IS g.id
        LEFT JOIN stock s ON s.id = d.edition_id ${groupScope} GROUP BY g.id, g.name
      )
    `,
    parameters, order: "id IS NULL, department COLLATE NOCASE, id",
    totals: `SELECT (SELECT COUNT(*) FROM report_rows) AS rows, COUNT(*) AS editions,
      COALESCE(SUM(copies), 0) AS copies, COALESCE(SUM(MAX(0, physical_available - holds)), 0) AS available
      FROM stock`,
  };
}

function overdue(filters: Filters, today: string): Plan {
  const parameters: Value[] = [today, today];
  const scope = borrowerScope(filters, parameters);
  return {
    sql: `
      WITH overdue_rows AS (
        SELECT l.id, ${loanIdentity}, l.due_on,
          CAST(julianday(?) - julianday(l.due_on) AS INTEGER) AS days,
          COALESCE(p.grace_days, 0) AS grace_days, COALESCE(p.daily_fine_minor, 0) AS daily_fine_minor
        FROM circulation_loan l ${loanJoins} LEFT JOIN circulation_policy p ON p.id = l.policy_id
        WHERE l.returned_at IS NULL AND l.due_on < ? ${scope}
      ), report_rows AS (
        SELECT *, MAX(0, days - grace_days) * daily_fine_minor AS accrued_minor FROM overdue_rows
      )
    `,
    parameters, order: "due_on, id",
    totals: "SELECT COUNT(*) AS rows, COALESCE(SUM(accrued_minor), 0) AS accrued_minor FROM report_rows",
  };
}

function fines(filters: Filters): Plan {
  const parameters: Value[] = [];
  const scope = borrowerScope(filters, parameters);
  const balance = filters.balance === "outstanding" ? " AND b.remaining_minor > 0"
    : filters.balance === "settled" ? " AND b.remaining_minor = 0" : "";
  return {
    sql: `
      WITH report_rows AS (
        SELECT l.id, ${loanIdentity}, l.returned_at,
          b.assessed_minor, b.paid_minor, b.waived_minor, b.remaining_minor
        FROM circulation_fine_balance b JOIN circulation_loan l ON l.id = b.loan_id ${loanJoins}
        WHERE 1 = 1 ${scope}${balance}
      )
    `,
    parameters, order: "returned_at DESC, id DESC",
    totals: `SELECT COUNT(*) AS rows, COALESCE(SUM(assessed_minor), 0) AS assessed_minor,
      COALESCE(SUM(paid_minor), 0) AS paid_minor, COALESCE(SUM(waived_minor), 0) AS waived_minor,
      COALESCE(SUM(remaining_minor), 0) AS remaining_minor FROM report_rows`,
  };
}

function plan(filters: Filters, today: string) {
  switch (filters.report) {
    case "circulation": return circulation(filters);
    case "inventory": return inventory(filters, today);
    case "overdue": return overdue(filters, today);
    case "fines": return fines(filters);
  }
}

export function readReport(db: DatabaseSync, filters: Filters, today: string, limit: number, offset = 0) {
  const query = plan(filters, today);
  return db.prepare(query.sql + "SELECT * FROM report_rows ORDER BY " + query.order + " LIMIT ? OFFSET ?")
    .all(...query.parameters, limit, offset) as ReportRow[];
}

export function reportTotals(db: DatabaseSync, filters: Filters, today: string) {
  const query = plan(filters, today);
  return db.prepare(query.sql + query.totals).get(...query.parameters) as Record<string, number>;
}
