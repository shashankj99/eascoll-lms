import Link from "next/link";
import { Suspense } from "react";
import { listDepartments } from "@/lib/catalog/store";
import { currentCollegeDate } from "@/lib/circulation/date";
import { formatFine } from "@/lib/circulation/policy";
import { circulationPath } from "@/lib/circulation/types";
import { reportCell, reportColumns } from "@/lib/reports/columns";
import { reportFilters, reportPageSize, reports, reportsPath, reportSearch, type ReportKind } from "@/lib/reports/filters";
import { readReport, reportTotals } from "@/lib/reports/query";
import { getAuthServices, requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../../shell";

export const metadata = { title: "Library reports" };

const descriptions: Record<ReportKind, string> = {
  circulation: "Checkouts, returns, and approved renewals by activity date.",
  inventory: "Current stock by department. Shared editions count in each department and once in the summary.",
  overdue: "Open loans past their due dates. Accrued fines use each loan’s grace period and daily rate.",
  fines: "Current balances on assessed fines. Payments and waivers reduce the remaining balance.",
};

const metrics: Record<ReportKind, [string, string][]> = {
  circulation: [["checkouts", "Checkouts"], ["returns", "Returns"], ["renewals", "Renewals"]],
  inventory: [["editions", "Distinct editions"], ["copies", "Distinct copies"], ["available", "Available copies"]],
  overdue: [["rows", "Overdue loans"], ["accrued_minor", "Accrued fines"]],
  fines: [["assessed_minor", "Assessed"], ["paid_minor", "Paid"], ["waived_minor", "Waived"], ["remaining_minor", "Outstanding"]],
};

async function ReportsContent({ searchParams }: PageProps<"/workspace/library/reports">) {
  const viewer = await requirePermission("library:manage");
  const today = currentCollegeDate();
  const { filters, error } = reportFilters(await searchParams, today);
  const { report, page } = filters;
  const { database } = getAuthServices();
  const departments = listDepartments();
  const rows = error ? [] : readReport(database, filters, today, reportPageSize + 1, (page - 1) * reportPageSize);
  const totals = error ? null : reportTotals(database, filters, today);
  const columns = reportColumns[report];
  const tabEntries = Object.entries(reports) as [ReportKind, string][];

  function pageUrl(target: number) {
    return reportsPath + "?" + reportSearch(filters, target);
  }

  return (
    <WorkspaceShell viewer={viewer} active="library">
      <header className="catalog-title">
        <Link className="catalog-link" prefetch={false} href={circulationPath}>Back to library operations</Link>
        <h1>Library reports</h1>
      </header>
      <nav className="circulation-modes report-tabs" aria-label="Reports">
        {tabEntries.map(([key, label]) =>
          <Link key={key} href={reportsPath + "?report=" + key} prefetch={false} aria-current={key === report ? "page" : undefined}>{label}</Link>,
        )}
      </nav>
      <div className="catalog-heading">
        <div className="catalog-title"><h2>{reports[report]}</h2><p>{descriptions[report]}</p></div>
        {!error && (
          <form action={reportsPath + "/export"} method="post">
            {[...reportSearch(filters)].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
            <button className="button button-primary">Export CSV</button>
          </form>
        )}
      </div>
      <form action={reportsPath} className="card catalog-surface report-filters" key={pageUrl(1)}>
        <input type="hidden" name="report" value={report} />
        {report === "circulation" && (
          <>
            <label className="field"><span>From date</span><input type="date" name="from" max={today} defaultValue={filters.from} required /></label>
            <label className="field"><span>To date</span><input type="date" name="to" max={today} defaultValue={filters.to} required /></label>
          </>
        )}
        <div className="field">
          <label htmlFor="report-department">Department</label>
          <select id="report-department" name="department" defaultValue={filters.department}>
            <option value="">All departments</option>
            {departments.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            <option value="unassigned">Unassigned</option>
          </select>
        </div>
        {report !== "inventory" && (
          <div className="field">
            <label htmlFor="report-role">Borrower type</label>
            <select id="report-role" name="role" defaultValue={filters.role}>
              <option value="">All borrowers</option><option value="student">Student</option><option value="teacher">Teacher</option>
            </select>
          </div>
        )}
        {report === "fines" && (
          <div className="field">
            <label htmlFor="report-balance">Balance status</label>
            <select id="report-balance" name="balance" defaultValue={filters.balance}>
              <option value="">All assessments</option><option value="outstanding">Outstanding</option><option value="settled">Settled</option>
            </select>
          </div>
        )}
        <button className="button button-secondary">Apply filters</button>
      </form>
      {error && <p className="alert" role="alert">{error}</p>}
      {totals && (
        <section className="card catalog-surface" aria-label="Report totals">
          <dl className="account-details">
            {metrics[report].map(([key, label]) => (
              <div key={key}><dt>{label}</dt><dd>{key.endsWith("_minor") ? formatFine(totals[key]) : totals[key]}</dd></div>
            ))}
          </dl>
        </section>
      )}
      {!error && (rows.length ? (
        <div className="card catalog-surface catalog-results report-table-wrap">
          <table className="report-table">
            <caption className="catalog-visually-hidden">{reports[report]} results</caption>
            <thead><tr>{columns.map(({ key, label }) => <th scope="col" key={key}>{label}</th>)}</tr></thead>
            <tbody>
              {rows.slice(0, reportPageSize).map((row) => (
                <tr key={[row.id, row.event, row.occurred_at].join(":")}>
                  {columns.map((column) => (
                    <td key={column.key} className={column.format === "money" ? "report-money" : undefined}>
                      {reportCell(row, column) ?? "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card catalog-surface">No records match these filters.</p>)}
      {!error && (page > 1 || rows.length > reportPageSize) && (
        <nav className="catalog-pagination" aria-label="Report pages">
          {page > 1 && <Link className="button button-secondary" prefetch={false} href={pageUrl(page - 1)}>Previous</Link>}
          <span>Page {page}</span>
          {rows.length > reportPageSize && page < 9999 &&
            <Link className="button button-secondary" prefetch={false} href={pageUrl(page + 1)}>Next</Link>}
        </nav>
      )}
    </WorkspaceShell>
  );
}

export default function ReportsPage(props: PageProps<"/workspace/library/reports">) {
  return <Suspense fallback={null}><ReportsContent {...props} /></Suspense>;
}
