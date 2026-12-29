import { formatFine } from "../circulation/policy.ts";
import type { CsvCell } from "./csv.ts";
import type { ReportKind } from "./filters.ts";

type Column = { key: string; label: string; format?: "money" | "timestamp" | "role" };
export type ReportRow = Record<string, CsvCell>;

const copy: Column[] = [
  { key: "title", label: "Book" }, { key: "accession", label: "Accession" },
  { key: "borrower", label: "Borrower" }, { key: "member_number", label: "Borrower number" },
  { key: "borrower_role", label: "Borrower type", format: "role" },
];

export const reportColumns: Record<ReportKind, Column[]> = {
  circulation: [
    { key: "event", label: "Activity" }, { key: "occurred_at", label: "Activity time (Kathmandu)", format: "timestamp" },
    ...copy, { key: "new_due_on", label: "Renewed due date" },
  ],
  inventory: [
    { key: "department", label: "Department" }, { key: "editions", label: "Editions" }, { key: "copies", label: "Copies" },
    { key: "available", label: "Available" }, { key: "held", label: "Reserved for holds" }, { key: "on_loan", label: "On loan" },
    { key: "lost", label: "Lost" }, { key: "damaged", label: "Damaged" }, { key: "under_repair", label: "Under repair" },
    { key: "withdrawn", label: "Withdrawn" },
  ],
  overdue: [
    ...copy, { key: "due_on", label: "Due date" }, { key: "days", label: "Days overdue" },
    { key: "grace_days", label: "Grace days" }, { key: "accrued_minor", label: "Accrued fine (NPR)", format: "money" },
  ],
  fines: [
    ...copy, { key: "returned_at", label: "Assessed time (Kathmandu)", format: "timestamp" },
    { key: "assessed_minor", label: "Assessed (NPR)", format: "money" }, { key: "paid_minor", label: "Paid (NPR)", format: "money" },
    { key: "waived_minor", label: "Waived (NPR)", format: "money" }, { key: "remaining_minor", label: "Remaining (NPR)", format: "money" },
  ],
};

const localTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kathmandu", dateStyle: "medium", timeStyle: "short",
});

export function reportCell(row: ReportRow, column: Column, csv = false): CsvCell {
  const value = row[column.key] ?? null;
  if (column.format === "money" && typeof value === "number") {
    return csv ? (value / 100).toFixed(2) : formatFine(value);
  }
  if (column.format === "timestamp" && typeof value === "number") return localTime.format(value);
  if (column.format === "role" && typeof value === "string") return value === "teacher" ? "Teacher" : "Student";
  return value;
}
