import { authOrigin } from "@/lib/auth-config";
import { currentCollegeDate } from "@/lib/circulation/date";
import { hasPermission } from "@/lib/permissions";
import { reportCell, reportColumns } from "@/lib/reports/columns";
import { makeCsv } from "@/lib/reports/csv";
import { exportLimit, reportFilters, reportSearch } from "@/lib/reports/filters";
import { readReport } from "@/lib/reports/query";
import { getAuthServices, readViewer } from "@/lib/session";

const privateHeaders = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (request.headers.get("origin") !== authOrigin()) {
    return new Response("Forbidden", { status: 403, headers: privateHeaders });
  }
  const viewer = await readViewer(request.headers);
  if (!viewer || viewer.mfaRequired || !hasPermission(viewer.role, "library:manage")) {
    return new Response("Forbidden", { status: 403, headers: privateHeaders });
  }
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) {
    return new Response("Invalid export request.", { status: 415, headers: privateHeaders });
  }
  if (Number(request.headers.get("content-length")) > 2048) {
    return new Response("Invalid export request.", { status: 413, headers: privateHeaders });
  }
  const form = await request.formData().catch(() => null);
  if (!form) return new Response("Invalid export request.", { status: 400, headers: privateHeaders });

  const today = currentCollegeDate();
  const { filters, error } = reportFilters(Object.fromEntries(form), today);
  if (error) return new Response(error, { status: 400, headers: privateHeaders });

  const { database } = getAuthServices();
  const records = readReport(database, filters, today, exportLimit + 1);
  if (records.length > exportLimit) {
    return new Response("This export exceeds 5,000 rows. Narrow the filters and try again.", { status: 422, headers: privateHeaders });
  }
  const columns = reportColumns[filters.report];
  const csv = makeCsv(columns.map(({ label }) => label), records.map((row) => columns.map((column) => reportCell(row, column, true))));

  database.prepare(`
    INSERT INTO report_export_audit (report, actor_id, filter_query, row_count, exported_at) VALUES (?, ?, ?, ?, ?)
  `).run(filters.report, viewer.id, reportSearch(filters).toString(), records.length, Date.now());

  return new Response(csv, {
    headers: {
      ...privateHeaders,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="library-' + filters.report + "-" + today + '.csv"',
      "X-Content-Type-Options": "nosniff",
    },
  });
}
