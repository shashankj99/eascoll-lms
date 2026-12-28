"use server";

import { revalidatePath } from "next/cache";
import { circulationPath } from "@/lib/circulation/types";
import { loanSettingsPath, maxPolicyDays, parseDailyFine, type PolicyInput } from "@/lib/circulation/policy";
import { currentLoanSettings, saveLoanSettings } from "@/lib/circulation/policy-store";
import { CirculationConflict } from "@/lib/circulation/transaction";
import { requirePermission } from "@/lib/session";

function days(value: FormDataEntryValue | null, minimum: number) {
  if (typeof value !== "string" || !/^\d{1,4}$/.test(value)) return null;
  const count = Number(value);
  return count >= minimum && count <= maxPolicyDays ? count : null;
}

function readPolicy(data: FormData, role: "student" | "teacher"): PolicyInput | null {
  const id = Number(data.get(role + "Version"));
  const loanDays = days(data.get(role + "LoanDays"), 1);
  const graceDays = days(data.get(role + "GraceDays"), 0);
  const rate = data.get(role + "DailyFine");
  const dailyFineMinor = typeof rate === "string" ? parseDailyFine(rate.trim()) : null;
  if (!Number.isSafeInteger(id) || id < 1 || loanDays === null || graceDays === null || dailyFineMinor === null) return null;
  return { id, loanDays, graceDays, dailyFineMinor };
}

export async function saveSettings(data: FormData) {
  const viewer = await requirePermission("library:manage");
  const student = readPolicy(data, "student");
  const teacher = readPolicy(data, "teacher");
  if (!student || !teacher) {
    return { error: "Enter whole day counts and daily fines between NPR 0 and NPR 100,000, with up to two decimals." };
  }
  try {
    saveLoanSettings(viewer.id, { student, teacher });
  } catch (error) {
    if (error instanceof CirculationConflict) return { error: error.message };
    throw error;
  }
  revalidatePath(loanSettingsPath);
  revalidatePath(circulationPath);
  return { settings: currentLoanSettings() };
}
