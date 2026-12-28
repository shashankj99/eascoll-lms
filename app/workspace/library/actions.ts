"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { catalogPath, isAccessionNumber } from "@/lib/catalog/types";
import { isCalendarDate } from "@/lib/circulation/date";
import { saveMember } from "@/lib/circulation/members";
import { formatFine, overdueFinesPath } from "@/lib/circulation/policy";
import { checkout, checkoutPreview, returnCopy, returnPreview } from "@/lib/circulation/store";
import { CirculationConflict } from "@/lib/circulation/transaction";
import { myRequestsPath, staffRequestsPath } from "@/lib/circulation/request-types";
import { circulationPath, isMemberNumber, myLoansPath, type CirculationState, type Mode } from "@/lib/circulation/types";
import { requirePermission } from "@/lib/session";

function field(data: FormData, key: string) {
  const value = data.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function positiveId(value: string) {
  const id = Number(value);
  return /^[1-9]\d{0,15}$/.test(value) && Number.isSafeInteger(id) ? id : null;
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
  const memberNumber = field(data, "memberNumber");
  try {
    let receipt;
    let fineMinor = 0;
    if (mode === "checkout") {
      if (!isMemberNumber(memberNumber)) {
        return { kind: "error", message: "Enter the borrower’s PU registration or staff number." };
      }
      if (!confirm) {
        return { kind: "preview", preview: checkoutPreview(accession, memberNumber, randomUUID()) };
      }

      const requestId = field(data, "requestId");
      const borrowerId = field(data, "borrowerId");
      const dueOn = field(data, "dueOn");
      const policyId = positiveId(field(data, "policyId"));
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestId) ||
        !borrowerId || borrowerId.length > 128 || !policyId || !isCalendarDate(dueOn)) {
        return { kind: "error", message: "Review this checkout again before confirming." };
      }
      receipt = checkout(viewer.id, { accession, memberNumber, borrowerId, dueOn, policyId, requestId });
    } else {
      if (!confirm) {
        if (memberNumber && !isMemberNumber(memberNumber)) {
          return { kind: "error", message: "Enter the full borrower number or clear the filter." };
        }
        return { kind: "preview", preview: returnPreview(accession, memberNumber) };
      }

      const loanId = positiveId(field(data, "loanId"));
      const fine = field(data, "fineMinor");
      if (!loanId || !/^\d{1,16}$/.test(fine) || !Number.isSafeInteger(Number(fine))) {
        return { kind: "error", message: "Review this return again before confirming." };
      }
      const returned = returnCopy(viewer.id, accession, loanId, Number(fine));
      fineMinor = returned.fineMinor;
      receipt = returned;
    }

    revalidatePath(circulationPath);
    revalidatePath(catalogPath);
    revalidatePath(myLoansPath);
    revalidatePath(overdueFinesPath);
    revalidatePath(myRequestsPath);
    revalidatePath(staffRequestsPath);
    const operation = mode === "checkout" ? "Checkout" : "Return";
    return {
      kind: "saved",
      accession: receipt.accession,
      message: operation + (receipt.alreadyRecorded ? " already recorded for " : " recorded for ") + receipt.title +
        "." + (fineMinor > 0 ? " Assessed fine " + formatFine(fineMinor) + "." : ""),
    };
  } catch (error) {
    if (error instanceof CirculationConflict) return { kind: "error", message: error.message };
    throw error;
  }
}

export async function registerBorrower(data: FormData) {
  await requirePermission("library:manage");
  const number = field(data, "memberNumber");
  const name = field(data, "name");
  const role = field(data, "role");
  const accountEmail = field(data, "accountEmail").toLowerCase();
  if (!isMemberNumber(number) || !name || name.length > 100 || (role !== "student" && role !== "teacher")) {
    return "Enter a name, borrower type, and valid PU registration or staff number.";
  }
  if (accountEmail && (accountEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(accountEmail))) {
    return "Enter a valid account email or leave it blank.";
  }
  try {
    saveMember({ number, name, role, accountEmail });
  } catch (error) {
    if (error instanceof CirculationConflict) return error.message;
    throw error;
  }
  revalidatePath(circulationPath + "/members");
  revalidatePath(myLoansPath);
  return "";
}
