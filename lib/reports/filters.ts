import { addCalendarDays, calendarDaysBetween, isCalendarDate } from "../circulation/date.ts";

export const reportsPath = "/workspace/library/reports";
export const reportPageSize = 25;
export const exportLimit = 5000;

export const reports = {
  circulation: "Circulation",
  inventory: "Inventory by department",
  overdue: "Overdue loans",
  fines: "Fine balances",
} as const;

export type ReportKind = keyof typeof reports;

export type Filters = {
  report: ReportKind;
  department: string;
  role: string;
  from: string;
  to: string;
  balance: string;
  page: number;
};

export function reportFilters(params: Record<string, unknown>, today: string) {
  const selected = params.report ?? "circulation";
  const validReport = typeof selected === "string" && Object.hasOwn(reports, selected);
  const report: ReportKind = validReport ? selected as ReportKind : "circulation";
  const filters: Filters = {
    report,
    department: typeof params.department === "string" ? params.department : "",
    role: report !== "inventory" && typeof params.role === "string" ? params.role : "",
    from: report === "circulation" && typeof params.from === "string" ? params.from : addCalendarDays(today, -29),
    to: report === "circulation" && typeof params.to === "string" ? params.to : today,
    balance: report === "fines" && typeof params.balance === "string" ? params.balance : "",
    page: typeof params.page === "string" && /^[1-9]\d{0,3}$/.test(params.page) ? Number(params.page) : 1,
  };
  let error = "";
  const { department, role, from, to, balance } = filters;
  if (!validReport) error = "Choose a valid report.";
  else if (department && department !== "unassigned" &&
    (!/^[1-9]\d{0,15}$/.test(department) || !Number.isSafeInteger(Number(department)))) error = "Choose a valid department.";
  else if (role && role !== "student" && role !== "teacher") error = "Choose a valid borrower type.";
  else if (balance && balance !== "outstanding" && balance !== "settled") error = "Choose a valid balance status.";
  else if (report === "circulation" &&
    (!isCalendarDate(from) || !isCalendarDate(to) || from > to || to > today || calendarDaysBetween(from, to) >= 366)) {
    error = "Choose a date range of up to 366 days ending today or earlier.";
  }
  return { filters, error };
}

export function reportSearch(filters: Filters, page = 1) {
  const params = new URLSearchParams({ report: filters.report });
  if (filters.department) params.set("department", filters.department);
  if (filters.role) params.set("role", filters.role);
  if (filters.report === "circulation") {
    params.set("from", filters.from);
    params.set("to", filters.to);
  }
  if (filters.balance) params.set("balance", filters.balance);
  if (page > 1) params.set("page", String(page));
  return params;
}
