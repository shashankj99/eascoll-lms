"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { catalogPath, isAccessionNumber } from "@/lib/catalog/types";
import { currentCollegeDate, isCalendarDate } from "@/lib/circulation/date";
import { checkout, checkoutPreview, CirculationConflict, returnCopy, returnPreview } from "@/lib/circulation/store";
import { circulationPath, myLoansPath, type CirculationState, type Mode } from "@/lib/circulation/types";
import { requirePermission } from "@/lib/session";

function field(data: FormData, key: string) {
  const value = data.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function circulate(mode: Mode, data: FormData): Promise<CirculationState> {
  const viewer = await requirePermission("library:manage");
  if (mode !== "checkout" && mode !== "return") {
    return { kind: "error", message: "Choose checkout or return." };
  }

  const accession = field(data, "accession");
  if (!isAccessionNumber(accession)) {
    return { kind: "error", message: "Enter a valid copy accession number." };
  }

  const confirm = data.get("intent") === "confirm";
  try {
    let receipt;
    if (mode === "checkout") {
      const borrowerEmail = field(data, "borrowerEmail").toLowerCase();
      const dueOn = field(data, "dueOn");
      if (borrowerEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(borrowerEmail)) {
        return { kind: "error", message: "Enter the email of an active teacher or student." };
      }
      if (!isCalendarDate(dueOn) || (!confirm && dueOn < currentCollegeDate())) {
        return { kind: "error", message: "Choose a valid due date of today or later." };
      }
      if (!confirm) {
        return { kind: "preview", preview: checkoutPreview(accession, borrowerEmail, dueOn, randomUUID()) };
      }

      const requestId = field(data, "requestId");
      const borrowerId = field(data, "borrowerId");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestId) ||
        !borrowerId || borrowerId.length > 128) {
        return { kind: "error", message: "Review this checkout again before confirming." };
      }
      receipt = checkout(viewer.id, { accession, borrowerEmail, borrowerId, dueOn, requestId });
    } else {
      if (!confirm) return { kind: "preview", preview: returnPreview(accession) };

      const suppliedId = field(data, "loanId");
      const loanId = Number(suppliedId);
      if (!/^[1-9]\d{0,15}$/.test(suppliedId) || !Number.isSafeInteger(loanId)) {
        return { kind: "error", message: "Review this return again before confirming." };
      }
      receipt = returnCopy(viewer.id, accession, loanId);
    }

    revalidatePath(circulationPath);
    revalidatePath(catalogPath);
    revalidatePath(myLoansPath);
    const operation = mode === "checkout" ? "Checkout" : "Return";
    return {
      kind: "saved",
      accession: receipt.accession,
      message: operation + (receipt.alreadyRecorded ? " already recorded for " : " recorded for ") + receipt.title + ".",
    };
  } catch (error) {
    if (error instanceof CirculationConflict) return { kind: "error", message: error.message };
    throw error;
  }
}
