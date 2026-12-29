"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { importBytes, parseCatalogCsv, planCatalogImport } from "@/lib/catalog/bulk-import";
import { changeCopyState, editEdition } from "@/lib/catalog/inventory-store";
import { editableCopyStates, type EditableCopyState } from "@/lib/catalog/inventory-types";
import { insertCopies, insertEdition, IntakeConflict } from "@/lib/catalog/records";
import { closeStockCheck, recordStockCopy, startStockCheck } from "@/lib/catalog/stock-store";
import { catalogPath, isAccessionNumber, maxDepartments } from "@/lib/catalog/types";
import { normalizeBook } from "@/lib/catalog/validation";
import { staffRequestsPath } from "@/lib/circulation/request-types";
import { transact } from "@/lib/circulation/transaction";
import { reportsPath } from "@/lib/reports/filters";
import { getAuthServices, requirePermission } from "@/lib/session";

function field(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function idOf(value: FormDataEntryValue | null) {
  return typeof value === "string" && /^[1-9]\d{0,15}$/.test(value) && Number.isSafeInteger(Number(value))
    ? Number(value) : null;
}

function refreshCatalog() {
  revalidatePath(catalogPath);
  revalidatePath(reportsPath);
}

export async function saveEdition(data: FormData) {
  const viewer = await requirePermission("library:manage");
  const id = idOf(data.get("editionId"));
  const rawRevision = field(data, "revision");
  const revision = Number(rawRevision);
  const departments = data.getAll("department").map(idOf);
  if (!id || !/^\d{1,16}$/.test(rawRevision) || !Number.isSafeInteger(revision) ||
    departments.length > maxDepartments || departments.some((value) => value === null)) {
    return "Choose a valid edition and up to 30 departments.";
  }
  let book;
  try {
    book = normalizeBook({
      title: field(data, "title"), isbn: field(data, "isbn"), author: field(data, "author"),
      publisher: field(data, "publisher"), editionLabel: field(data, "editionLabel"), publicationYear: field(data, "publicationYear"),
    });
  } catch (error) {
    if (error instanceof Error) return error.message;
    throw error;
  }
  try {
    editEdition(viewer.id, id, revision, book, [...new Set(departments.filter((value) => value !== null))]);
  } catch (error) {
    if (error instanceof IntakeConflict) return error.message;
    throw error;
  }
  refreshCatalog();
  redirect(catalogPath + "/manage/" + id + "?saved=1");
}

export async function saveCopyState(data: FormData) {
  const viewer = await requirePermission("library:manage");
  const editionId = idOf(data.get("editionId"));
  const copyId = idOf(data.get("copyId"));
  const page = idOf(data.get("page")) ?? 1;
  const expected = field(data, "expected");
  const state = field(data, "state") as EditableCopyState;
  const reason = field(data, "reason");
  if (!editionId || !copyId || !editableCopyStates.includes(state) || !reason || reason.length > 500) {
    return "Choose a status and enter a reason of up to 500 characters.";
  }
  try {
    changeCopyState(viewer.id, editionId, copyId, expected, state, reason);
  } catch (error) {
    if (error instanceof IntakeConflict) return error.message;
    throw error;
  }
  refreshCatalog();
  revalidatePath(staffRequestsPath);
  redirect(catalogPath + "/manage/" + editionId + "?copySaved=1&page=" + page);
}

export async function importCatalog(data: FormData) {
  const viewer = await requirePermission("library:manage");
  const file = data.get("file");
  if (!(file instanceof File) || !file.size || file.size > importBytes) {
    return { error: "Choose a CSV file of up to 256 KB." };
  }
  try {
    let text;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    } catch {
      return { error: "Save the file as UTF-8 CSV and upload it again." };
    }
    const rows = parseCatalogCsv(text);
    if (data.get("intent") !== "confirm") {
      const groups = planCatalogImport(getAuthServices().database, rows);
      return { preview: {
        copies: rows.length,
        newEditions: groups.filter((group) => group.existingId === null).length,
        existingEditions: groups.filter((group) => group.existingId !== null).length,
        sample: rows.slice(0, 10).map(({ book, copy }) => ({ title: book.title, accession: copy.accession, shelf: copy.shelf })),
      } };
    }
    const copies = transact((db) => {
      const groups = planCatalogImport(db, rows);
      let newEditions = 0;
      for (const group of groups) {
        const id = group.existingId ?? insertEdition(db, group.book, group.departmentIds);
        if (group.existingId === null) newEditions++;
        insertCopies(db, viewer.id, id, group.copies);
      }
      db.prepare("INSERT INTO catalog_import_audit (actor_id, imported_at, copy_count, edition_count) VALUES (?, ?, ?, ?)")
        .run(viewer.id, Date.now(), rows.length, newEditions);
      return rows.length;
    });
    refreshCatalog();
    return { success: copies };
  } catch (error) {
    if (error instanceof IntakeConflict) return { error: error.message };
    throw error;
  }
}

export async function beginStockCheck(data: FormData) {
  const viewer = await requirePermission("library:manage");
  const raw = field(data, "department");
  const department = raw ? idOf(raw) : null;
  if (raw && department === null) return "Choose a valid department.";
  let id;
  try {
    id = startStockCheck(viewer.id, department);
  } catch (error) {
    if (error instanceof IntakeConflict) return error.message;
    throw error;
  }
  revalidatePath(catalogPath + "/stock-checks");
  redirect(catalogPath + "/stock-checks/" + id);
}

export async function countStockCopy(data: FormData) {
  const viewer = await requirePermission("library:manage");
  const id = idOf(data.get("checkId"));
  const accession = field(data, "accession");
  if (!id || !isAccessionNumber(accession)) return { error: "Enter a valid accession number." };
  try {
    const message = recordStockCopy(viewer.id, id, accession);
    revalidatePath(catalogPath + "/stock-checks/" + id);
    return { message };
  } catch (error) {
    if (error instanceof IntakeConflict) return { error: error.message };
    throw error;
  }
}

export async function finishStockCheck(data: FormData) {
  const viewer = await requirePermission("library:manage");
  const id = idOf(data.get("checkId"));
  if (!id) return "Choose a valid stock check.";
  try {
    closeStockCheck(viewer.id, id);
  } catch (error) {
    if (error instanceof IntakeConflict) return error.message;
    throw error;
  }
  revalidatePath(catalogPath + "/stock-checks");
  redirect(catalogPath + "/stock-checks/" + id);
}
