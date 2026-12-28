"use server";

import { revalidatePath } from "next/cache";
import { catalogPath } from "@/lib/catalog/types";
import { cancelHold, readyHold, requestHold } from "@/lib/circulation/holds";
import { requestRenewal, resolveRenewal } from "@/lib/circulation/renewals";
import { myRequestsPath, staffRequestsPath, type RequestAction, type RequestState } from "@/lib/circulation/request-types";
import { CirculationConflict } from "@/lib/circulation/transaction";
import { myLoansPath } from "@/lib/circulation/types";
import { requirePermission } from "@/lib/session";

export async function updateRequest(action: RequestAction, data: FormData): Promise<RequestState> {
  const staff = action === "ready" || action === "close-hold" || action === "approve" || action === "decline";
  const viewer = await requirePermission(staff ? "library:manage" : "loans:own");
  const value = data.get("id");
  const id = Number(value);
  if (typeof value !== "string" || !/^[1-9]\d{0,15}$/.test(value) || !Number.isSafeInteger(id)) {
    return { message: "Select a valid loan or edition.", success: false };
  }
  const input = data.get("reason");
  const reason = typeof input === "string" ? input.trim() : "";
  if ((action === "decline" || action === "close-hold") && (!reason || reason.length > 500)) {
    return { message: "Enter a reason of up to 500 characters.", success: false };
  }

  let message: string;
  try {
    switch (action) {
      case "hold":
        requestHold(viewer.id, id);
        message = "Hold requested.";
        break;
      case "renew":
        requestRenewal(viewer.id, id);
        message = "Renewal requested.";
        break;
      case "cancel-hold":
      case "close-hold":
        cancelHold(viewer.id, id, action === "close-hold" ? reason : undefined);
        message = "Hold canceled.";
        break;
      case "cancel-renewal":
        resolveRenewal(viewer.id, id, "canceled");
        message = "Renewal request canceled.";
        break;
      case "ready":
        readyHold(viewer.id, id);
        message = "Hold ready for pickup.";
        break;
      case "approve":
        resolveRenewal(viewer.id, id, "approved");
        message = "Renewal approved.";
        break;
      case "decline":
        resolveRenewal(viewer.id, id, "declined", reason);
        message = "Renewal declined.";
        break;
      default:
        return { message: "Choose a valid request action.", success: false };
    }
  } catch (error) {
    if (error instanceof CirculationConflict) return { message: error.message, success: false };
    throw error;
  }

  revalidatePath(catalogPath);
  revalidatePath(myLoansPath);
  revalidatePath(myRequestsPath);
  revalidatePath(staffRequestsPath);
  return { message, success: true };
}
