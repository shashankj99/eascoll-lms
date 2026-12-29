import "server-only";
import { currentCollegeDate } from "../circulation/date";
import { transact } from "../circulation/transaction";
import { getAuthServices } from "../session";
import type { CopyState, EditableCopyState } from "./inventory-types";
import { assertDepartments, bookValues, editionDepartments, insertDepartments, IntakeConflict, toBook, type EditionRow } from "./records";
import type { BookFields } from "./types";

type RevisionedEdition = EditionRow & { revision: number };

export function editionForEdit(id: number) {
  const { database } = getAuthServices();
  const row = database.prepare("SELECT * FROM catalog_edition WHERE id = ?").get(id) as RevisionedEdition | undefined;
  return row ? { ...toBook(row), revision: row.revision, departments: editionDepartments(database, id) } : null;
}

export function editEdition(actorId: string, id: number, revision: number, book: BookFields, departments: number[]) {
  transact((db) => {
    const row = db.prepare("SELECT * FROM catalog_edition WHERE id = ?").get(id) as RevisionedEdition | undefined;
    if (!row || row.revision !== revision) throw new IntakeConflict("This edition changed. Reload it before saving.");
    assertDepartments(db, departments);
    if (book.isbn && db.prepare("SELECT 1 FROM catalog_edition WHERE isbn = ? AND id <> ?").get(book.isbn, id)) {
      throw new IntakeConflict("Another edition already uses that ISBN.");
    }

    const previous = { ...toBook(row), departments: editionDepartments(db, id) };
    db.prepare(`
      UPDATE catalog_edition
      SET isbn = ?, title = ?, author = ?, publisher = ?, edition_label = ?, publication_year = ?, revision = revision + 1
      WHERE id = ?
    `).run(...bookValues(book), id);
    db.prepare("DELETE FROM catalog_edition_department WHERE edition_id = ?").run(id);
    insertDepartments(db, id, departments);
    db.prepare("INSERT INTO catalog_edition_change (edition_id, actor_id, changed_at, previous_record) VALUES (?, ?, ?, ?)")
      .run(id, actorId, Date.now(), JSON.stringify(previous));
  });
}

export function copiesForEdition(id: number, offset: number) {
  const { database } = getAuthServices();
  return database.prepare(`
    SELECT c.id, c.accession, c.shelf, c.condition, c.state,
      EXISTS(SELECT 1 FROM circulation_hold h WHERE h.copy_id = c.id AND h.status = 'ready' AND h.pickup_until >= ?) AS reserved,
      (SELECT reason FROM catalog_copy_change x WHERE x.copy_id = c.id ORDER BY id DESC LIMIT 1) AS last_reason
    FROM catalog_copy c WHERE c.edition_id = ? ORDER BY c.accession LIMIT 26 OFFSET ?
  `).all(currentCollegeDate(), id, offset) as {
    id: number; accession: string; shelf: string; condition: string; state: CopyState; reserved: number; last_reason: string | null;
  }[];
}

export function changeCopyState(actorId: string, editionId: number, copyId: number, expected: string, state: EditableCopyState, reason: string) {
  transact((db) => {
    const copy = db.prepare("SELECT state FROM catalog_copy WHERE id = ? AND edition_id = ?").get(copyId, editionId);
    if (!copy || copy.state !== expected) throw new IntakeConflict("This copy changed. Reload it before updating the status.");
    if (copy.state === state) throw new IntakeConflict("Choose a different status.");
    if (copy.state === "on_loan" || db.prepare("SELECT 1 FROM circulation_loan WHERE copy_id = ? AND returned_at IS NULL").get(copyId)) {
      throw new IntakeConflict("Return this copy before changing its inventory status.");
    }
    if (db.prepare("SELECT 1 FROM circulation_hold WHERE copy_id = ? AND status = 'ready' AND pickup_until >= ?")
      .get(copyId, currentCollegeDate())) {
      throw new IntakeConflict("Cancel or fulfill the ready hold before changing this copy’s status.");
    }
    db.prepare("UPDATE catalog_copy SET state = ? WHERE id = ?").run(state, copyId);
    db.prepare(`
      INSERT INTO catalog_copy_change (copy_id, actor_id, changed_at, previous_state, new_state, reason)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(copyId, actorId, Date.now(), expected, state, reason);
  });
}
