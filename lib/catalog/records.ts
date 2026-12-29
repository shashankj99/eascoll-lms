import type { DatabaseSync } from "node:sqlite";
import type { BookFields, CopyFields, IntakeEdition } from "./types.ts";

export type EditionRow = {
  id: number;
  isbn: string | null;
  title: string;
  author: string;
  publisher: string;
  edition_label: string;
  publication_year: number | null;
};

export function toBook(row: EditionRow): IntakeEdition {
  return {
    id: row.id,
    isbn: row.isbn ?? "",
    title: row.title,
    author: row.author,
    publisher: row.publisher,
    editionLabel: row.edition_label,
    publicationYear: String(row.publication_year ?? ""),
  };
}

export class IntakeConflict extends Error {}

export function assertDepartments(db: DatabaseSync, departments: number[]) {
  const find = db.prepare("SELECT 1 FROM catalog_department WHERE id = ?");
  if (departments.some((id) => !find.get(id))) {
    throw new IntakeConflict("One of the selected departments is no longer available.");
  }
}

export function editionDepartments(db: DatabaseSync, editionId: number) {
  return db.prepare("SELECT department_id FROM catalog_edition_department WHERE edition_id = ? ORDER BY department_id")
    .all(editionId).map((row) => Number(row.department_id));
}

export function bookValues(book: BookFields) {
  return [book.isbn || null, book.title, book.author, book.publisher, book.editionLabel,
    book.publicationYear ? Number(book.publicationYear) : null];
}

export function insertDepartments(db: DatabaseSync, editionId: number | bigint, departments: number[]) {
  const insert = db.prepare("INSERT INTO catalog_edition_department (edition_id, department_id) VALUES (?, ?)");
  for (const id of departments) insert.run(editionId, id);
}

export function insertEdition(db: DatabaseSync, book: BookFields, departments: number[]) {
  const editionId = db.prepare(`
    INSERT INTO catalog_edition (isbn, title, author, publisher, edition_label, publication_year)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(...bookValues(book)).lastInsertRowid;
  insertDepartments(db, editionId, departments);
  return editionId;
}

export function insertCopies(db: DatabaseSync, actorId: string, editionId: number | bigint, copies: CopyFields[]) {
  const insert = db.prepare(`
    INSERT INTO catalog_copy (edition_id, accession, shelf, condition, added_by, added_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const now = Date.now();
  for (const copy of copies) insert.run(editionId, copy.accession, copy.shelf, copy.condition, actorId, now);
}
