import { parse } from "csv-parse/sync";
import type { DatabaseSync } from "node:sqlite";
import { editionDepartments, IntakeConflict, toBook, type EditionRow } from "./records.ts";
import { maxDepartments, type BookFields, type CopyFields } from "./types.ts";
import { normalizeBook, validCopy } from "./validation.ts";

export const importColumns = ["title", "author", "publisher", "edition", "year", "isbn", "departments", "accession", "shelf", "condition"] as const;
export const importLimit = 500;
export const importBytes = 256 * 1024;

type ImportRow = { row: number; book: BookFields; copy: CopyFields; departments: string[] };
type ImportGroup = { book: BookFields; departmentIds: number[]; copies: CopyFields[]; existingId: number | null };

function key(value: string) {
  return value.normalize("NFC").trim().toLowerCase();
}

function departmentKey(value: string) {
  return key(value).replace(/\s+/g, " ");
}

function identity(book: BookFields) {
  return [book.title, book.author, book.publisher, book.editionLabel, book.publicationYear].map(key);
}

export function parseCatalogCsv(csv: string): ImportRow[] {
  let records: string[][];
  try {
    records = parse(csv, { bom: true, skip_empty_lines: true, trim: true, max_record_size: 8192 }) as string[][];
  } catch {
    throw new IntakeConflict("Upload a valid CSV with the same number of fields on every row.");
  }
  const header = records.shift()?.map(key);
  if (!header || header.length !== importColumns.length || !importColumns.every((column) => header.includes(column))) {
    throw new IntakeConflict("Use all the columns from the CSV template.");
  }
  if (!records.length || records.length > importLimit) throw new IntakeConflict("Upload between 1 and 500 copy rows.");

  const seen = new Set<string>();
  return records.map((record, index) => {
    const row = index + 2;
    const field = (column: typeof importColumns[number]) => record[header.indexOf(column)].trim();
    try {
      const book = normalizeBook({
        title: field("title"), author: field("author"), publisher: field("publisher"), isbn: field("isbn"),
        editionLabel: field("edition"), publicationYear: field("year"),
      });
      const copy = {
        accession: field("accession"), shelf: field("shelf"), condition: field("condition").toLowerCase() || "good",
      };
      if (!validCopy(copy)) throw new Error("Provide a valid accession, shelf, and copy condition.");
      if (seen.has(key(copy.accession))) throw new Error("Duplicate accession in this CSV.");
      seen.add(key(copy.accession));
      const departments = [...new Set(field("departments").split("|").map(departmentKey).filter(Boolean))].sort();
      if (departments.length > maxDepartments) throw new Error("Use up to 30 departments per edition.");
      return { row, book, copy, departments };
    } catch (error) {
      throw new IntakeConflict("Row " + row + ": " + (error instanceof Error ? error.message : "Invalid data."));
    }
  });
}

export function planCatalogImport(db: DatabaseSync, rows: ImportRow[]) {
  const groups = new Map<string, ImportGroup>();
  const accessionLookup = db.prepare("SELECT 1 FROM catalog_copy WHERE accession = ?");
  const departmentLookup = db.prepare("SELECT id FROM catalog_department WHERE name_key = ?");
  const isbnLookup = db.prepare("SELECT * FROM catalog_edition WHERE isbn = ?");
  const noIsbnLookup = db.prepare(`
    SELECT * FROM catalog_edition WHERE isbn IS NULL AND title = ? COLLATE NOCASE
      AND author = ? COLLATE NOCASE AND publisher = ? COLLATE NOCASE
      AND edition_label = ? COLLATE NOCASE AND publication_year IS ? LIMIT 2
  `);

  for (const { row, book, copy, departments } of rows) {
    const fail = (message: string): never => { throw new IntakeConflict("Row " + row + ": " + message); };
    if (accessionLookup.get(copy.accession)) fail("Accession " + copy.accession + " already exists.");
    const departmentIds = departments.map((name) => {
      const department = departmentLookup.get(name);
      if (typeof department?.id !== "number") return fail("Unknown department " + name + ".");
      return department.id;
    }).sort((a, b) => a - b);
    const groupKey = book.isbn || JSON.stringify(identity(book));
    const group = groups.get(groupKey);
    if (group) {
      if (JSON.stringify(identity(group.book)) !== JSON.stringify(identity(book)) ||
        group.departmentIds.join(",") !== departmentIds.join(",")) fail("Rows for the same edition must use matching metadata and departments.");
      group.copies.push(copy);
      continue;
    }

    const matches = (book.isbn ? isbnLookup.all(book.isbn) : noIsbnLookup.all(
      book.title, book.author, book.publisher, book.editionLabel, book.publicationYear ? Number(book.publicationYear) : null,
    )) as EditionRow[];
    if (matches.length > 1) fail("Multiple catalog editions match. Add copies through the catalog.");
    const existing = matches[0];
    if (existing && JSON.stringify(identity(toBook(existing))) !== JSON.stringify(identity(book))) {
      fail("Metadata differs from the existing ISBN. Edit the edition in the catalog before importing.");
    }
    if (existing && departmentIds.length && editionDepartments(db, existing.id).join(",") !== departmentIds.join(",")) {
      fail("Departments differ from the existing edition. Edit the edition in the catalog before importing.");
    }
    groups.set(groupKey, { book, departmentIds, copies: [copy], existingId: existing?.id ?? null });
  }
  return [...groups.values()];
}
