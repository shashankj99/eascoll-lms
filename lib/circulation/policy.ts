import { calendarDaysBetween } from "./date.ts";
import type { MemberRole } from "./types.ts";

export const loanSettingsPath = "/workspace/library/settings";
export const overdueFinesPath = "/workspace/library/fines";
export const maxPolicyDays = 3650;
export const maxDailyFineMinor = 10_000_000;

export type LoanPolicy = {
  id: number;
  role: MemberRole;
  loanDays: number;
  graceDays: number;
  dailyFineMinor: number;
};

export type PolicyInput = Omit<LoanPolicy, "role">;

const currency = new Intl.NumberFormat("en", { style: "currency", currency: "NPR" });

export function formatFine(minor: number) {
  return currency.format(minor / 100);
}

export function parseDailyFine(value: string) {
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return minor <= maxDailyFineMinor ? minor : null;
}

export function calculateFine(dueOn: string, asOf: string, graceDays: number, dailyFineMinor: number) {
  const overdueDays = Math.max(0, calendarDaysBetween(dueOn, asOf));
  const chargeableDays = Math.max(0, overdueDays - graceDays);
  return { overdueDays, chargeableDays, fineMinor: chargeableDays * dailyFineMinor };
}
