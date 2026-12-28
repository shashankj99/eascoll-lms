"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { suggestBook } from "@/lib/catalog/google-books";
import { normalizeIsbn } from "@/lib/catalog/isbn";
import {
  addIntake, findEdition, insertDepartment, IntakeConflict, reserveLookup,
} from "@/lib/catalog/store";
import { catalogPath, copyConditions, maxCopies, maxDepartments, type LookupResult } from "@/lib/catalog/types";
import { requirePermission } from "@/lib/session";

function formText(value: FormDataEntryValue | null) {
  return typeof value === "string" ? value.trim() : "";
}

function positiveId(value: FormDataEntryValue | null) {
  const text = formText(value);
  return /^[1-9]\d{0,15}$/.test(text) && Number.isSafeInteger(Number(text)) ? Number(text) : null;
}

export async function lookupIsbn(value: string): Promise<LookupResult> {
  const viewer = await requirePermission("library:manage");
  const isbn = typeof value === "string" && value.length <= 32 ? normalizeIsbn(value) : null;
  if (!isbn) return { kind: "message", message: "Enter a valid ISBN-10 or ISBN-13." };

  const existing = findEdition({ isbn });
  if (existing) return { kind: "existing", edition: existing };

  const key = process.env.GOOGLE_BOOKS_API_KEY;
  if (!key) {
    return { kind: "message", message: "This ISBN is new to the catalog. Enter the edition details below." };
  }
  if (!reserveLookup(viewer.id)) {
    return { kind: "message", message: "Too many lookups. Try again in a minute or enter the details below." };
  }

  try {
    const book = await suggestBook(isbn, key);
    if (book) return { kind: "suggestion", book };
    return { kind: "message", message: "No matching edition was found. Enter the details below." };
  } catch {
    return { kind: "message", message: "Google Books is unavailable. Enter the edition details below." };
  }
}

export async function createDepartment(data: FormData) {
  await requirePermission("library:manage");
  const name = formText(data.get("name")).normalize("NFC").replace(/\s+/g, " ");
  if (!name || name.length > 100) return "Enter a department name of up to 100 characters.";
  if (!insertDepartment(name)) return "A department with this name already exists.";
  revalidatePath(catalogPath);
  revalidatePath(catalogPath + "/departments");
  revalidatePath(catalogPath + "/intake");
  return "";
}

export async function saveIntake(_previous: string, data: FormData) {
  const viewer = await requirePermission("library:manage");
  const accessions = data.getAll("accession").map(formText);
  const shelves = data.getAll("shelf").map(formText);
  const conditions = data.getAll("condition").map(formText);
  if (!accessions.length || accessions.length > maxCopies ||
    shelves.length !== accessions.length || conditions.length !== accessions.length) {
    return "Add between 1 and 20 copies.";
  }

  const copies = accessions.map((accession, index) => ({
    accession, shelf: shelves[index], condition: conditions[index],
  }));
  if (copies.some(({ accession, shelf, condition }) =>
    !/^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,39}$/.test(accession) || !shelf || shelf.length > 80 ||
    !copyConditions.some((option) => option === condition),
  )) {
    return "Give each copy a valid accession number, shelf and condition.";
  }
  if (new Set(accessions.map((accession) => accession.toUpperCase())).size !== accessions.length) {
    return "Each copy must have a different accession number.";
  }

  const editionId = positiveId(data.get("editionId"));
  const book = {
    isbn: formText(data.get("isbn")),
    title: formText(data.get("title")),
    author: formText(data.get("author")),
    publisher: formText(data.get("publisher")),
    editionLabel: formText(data.get("editionLabel")),
    publicationYear: formText(data.get("publicationYear")),
  };
  const departmentIds = data.getAll("department").map(positiveId);

  if (data.has("editionId") && !editionId) return "Choose an existing edition from the catalog.";
  if (!editionId) {
    if (!book.title || book.title.length > 240 || book.author.length > 200 ||
      book.publisher.length > 160 || book.editionLabel.length > 80) {
      return "Enter a title and keep the edition details within the displayed limits.";
    }
    if (book.isbn) {
      const normalized = book.isbn.length <= 32 ? normalizeIsbn(book.isbn) : null;
      if (!normalized) return "Enter a valid ISBN or leave it blank.";
      book.isbn = normalized;
    }
    if (book.publicationYear && (!/^\d{1,4}$/.test(book.publicationYear) ||
      Number(book.publicationYear) < 1 || Number(book.publicationYear) > new Date().getFullYear() + 1)) {
      return "Enter a valid publication year.";
    }
    if (departmentIds.length > maxDepartments || departmentIds.some((id) => id === null)) {
      return "Select up to 30 departments from the list.";
    }
  }

  try {
    addIntake(
      viewer.id,
      editionId ? { id: editionId } : {
        book,
        departments: [...new Set(departmentIds.filter((id) => id !== null))],
      },
      copies,
    );
  } catch (error) {
    if (error instanceof IntakeConflict) return error.message;
    throw error;
  }

  revalidatePath(catalogPath);
  redirect(catalogPath + "?saved=1");
}
