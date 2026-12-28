"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { fineLoanId, parsePaymentAmount } from "@/lib/circulation/fine-ledger";
import { recordFineEntry } from "@/lib/circulation/fine-store";
import { overdueFinesPath } from "@/lib/circulation/policy";
import { CirculationConflict } from "@/lib/circulation/transaction";
import { myLoansPath } from "@/lib/circulation/types";
import { requirePermission } from "@/lib/session";

function field(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function submitFineEntry(data: FormData) {
  const viewer = await requirePermission("library:manage");
  const loanId = fineLoanId(field(data, "loanId"));
  const kind = field(data, "kind");
  const requestId = field(data, "requestId");
  if (!loanId || (kind !== "payment" && kind !== "waiver") ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestId)) {
    return { error: "Open the fine again before recording an entry." };
  }

  const reason = kind === "waiver" ? field(data, "reason") : null;
  if (reason !== null && (!reason || reason.length > 500)) {
    return { error: "Enter a waiver reason of up to 500 characters." };
  }

  const waiverMinor = field(data, "reviewedBalance");
  const amountMinor = kind === "payment" ? parsePaymentAmount(field(data, "amount"))
    : /^[1-9]\d{0,15}$/.test(waiverMinor) && Number.isSafeInteger(Number(waiverMinor))
      ? Number(waiverMinor) : null;
  if (amountMinor === null) {
    return { error: kind === "payment" ? "Enter a positive payment with up to two decimal places." : "Review the remaining balance before waiving it." };
  }

  const detailPath = overdueFinesPath + "/" + loanId;
  try {
    recordFineEntry(viewer.id, { loanId, requestId, kind, amountMinor, reason });
  } catch (error) {
    if (error instanceof CirculationConflict) {
      revalidatePath(detailPath);
      return { error: error.message };
    }
    throw error;
  }
  revalidatePath(detailPath);
  revalidatePath(overdueFinesPath);
  revalidatePath(myLoansPath);
  return { requestId: randomUUID() };
}
