import "server-only";
import { getAuthServices } from "../session";
import { currentCollegeDate } from "../circulation/date";
import { normalizeIsbn } from "./isbn";
import type { BookFields, CopyFields, Department } from "./types";
import { assertDepartments, insertCopies, insertEdition, IntakeConflict, toBook, type EditionRow } from "./records";

export { IntakeConflict } from "./records";

type CatalogRow = EditionRow & {
  departments: string;
  available: number;
  total: number;
};

const pageSize = 24;
export const maxCatalogPage = 5000;

export function listDepartments(): Department[] {
  const rows = getAuthServices().database.prepare(
    "SELECT id, name FROM catalog_department ORDER BY name COLLATE NOCASE, id",
  ).all() as Department[];
  return rows.map(({ id, name }) => ({ id, name }));
}

export function listCatalog(query: string, department: number | null, page: number) {
  const { database } = getAuthServices();
  const isbn = normalizeIsbn(query);
  const tokens = query.normalize("NFC").match(/[\p{L}\p{N}\p{M}]+/gu)?.slice(0, 12);
  // Quote tokens before composing a prefix query. User-entered FTS operators remain text.
  const match = tokens?.map((token) => '"' + token + '"*').join(" AND ") ?? "";
  if (query && !isbn && !match) return { books: [], next: false };

  const search = isbn ? "e.isbn = ?" : match
    ? "e.id IN (SELECT rowid FROM catalog_edition_search WHERE catalog_edition_search MATCH ?)"
    : "1";
  const departmentFilter = department === null ? "" :
    " AND EXISTS (SELECT 1 FROM catalog_edition_department d WHERE d.edition_id = e.id AND d.department_id = ?)";
  const parameters = [];
  if (isbn || match) parameters.push(isbn ?? match);
  if (department !== null) parameters.push(department);
  const rows = database.prepare(`
    WITH page AS (
      SELECT e.* FROM catalog_edition e
      WHERE ${search}${departmentFilter}
      ORDER BY e.title COLLATE NOCASE, e.id LIMIT ? OFFSET ?
    )
    SELECT page.*,
      MAX(0,
        (SELECT count(*) FROM catalog_copy WHERE edition_id = page.id AND state = 'available')
        - (SELECT count(*) FROM circulation_hold WHERE edition_id = page.id
          AND (status = 'queued' OR (status = 'ready' AND pickup_until >= ?)))
      ) AS available,
      (SELECT count(*) FROM catalog_copy WHERE edition_id = page.id AND state <> 'withdrawn') AS total,
      (SELECT json_group_array(name) FROM (
        SELECT d.name FROM catalog_edition_department ed JOIN catalog_department d ON d.id = ed.department_id
        WHERE ed.edition_id = page.id ORDER BY d.name COLLATE NOCASE, d.id
      )) AS departments
    FROM page ORDER BY page.title COLLATE NOCASE, page.id
  `).all(...parameters, pageSize + 1, (page - 1) * pageSize, currentCollegeDate()) as CatalogRow[];

  return {
    books: rows.slice(0, pageSize).map((row) => ({
      ...toBook(row),
      available: row.available,
      total: row.total,
      departments: JSON.parse(row.departments) as string[],
    })),
    next: rows.length > pageSize && page < maxCatalogPage,
  };
}

export function findEdition(key: { id: number } | { isbn: string }) {
  const { database } = getAuthServices();
  const row = "id" in key
    ? database.prepare("SELECT * FROM catalog_edition WHERE id = ?").get(key.id)
    : database.prepare("SELECT * FROM catalog_edition WHERE isbn = ?").get(key.isbn);
  return row ? toBook(row as EditionRow) : null;
}

export function insertDepartment(name: string) {
  const { database } = getAuthServices();
  const result = database.prepare(
    "INSERT INTO catalog_department (name, name_key) VALUES (?, ?) ON CONFLICT(name_key) DO NOTHING",
  ).run(name, name.toLowerCase());
  return result.changes !== 0;
}

export function addIntake(
  actorId: string,
  edition: { id: number } | { book: BookFields; departments: number[] },
  copies: CopyFields[],
) {
  const { database } = getAuthServices();
  database.exec("BEGIN IMMEDIATE");

  try {
    const byAccession = database.prepare("SELECT id FROM catalog_copy WHERE accession = ?");
    for (const { accession } of copies) {
      if (byAccession.get(accession)) {
        throw new IntakeConflict("Accession " + accession + " already belongs to a copy.");
      }
    }

    let editionId: number | bigint;
    if ("id" in edition) {
      if (!findEdition(edition)) throw new IntakeConflict("That edition is no longer available.");
      editionId = edition.id;
    } else {
      const { book, departments } = edition;
      if (book.isbn && findEdition({ isbn: book.isbn })) {
        throw new IntakeConflict("This ISBN is already in the catalog. Find the edition and use Add copies.");
      }

      assertDepartments(database, departments);
      editionId = insertEdition(database, book, departments);
    }

    insertCopies(database, actorId, editionId, copies);
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function reserveLookup(userId: string) {
  const { database } = getAuthServices();
  const now = Date.now();
  const cutoff = now - 60_000;
  return database.prepare(`
    INSERT INTO catalog_lookup_limit(user_id, window_start, attempts) VALUES (?, ?, 1)
    ON CONFLICT(user_id) DO UPDATE SET
      window_start = CASE WHEN window_start <= ? THEN excluded.window_start ELSE window_start END,
      attempts = CASE WHEN window_start <= ? THEN 1 ELSE attempts + 1 END
    WHERE window_start <= ? OR attempts < 15
  `).run(userId, now, cutoff, cutoff, cutoff).changes !== 0;
}
