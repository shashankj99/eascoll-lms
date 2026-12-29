import "server-only";
import { transact } from "../circulation/transaction";
import { getAuthServices } from "../session";
import { IntakeConflict } from "./records";

type StockCheck = { id: number; scope_name: string; started_at: number; closed_at: number | null };

export function startStockCheck(actorId: string, departmentId: number | null) {
  return transact((db) => {
    if (db.prepare("SELECT 1 FROM catalog_stock_check WHERE closed_at IS NULL").get()) {
      throw new IntakeConflict("Finish the current stock check first.");
    }
    const department = departmentId === null ? null :
      db.prepare("SELECT name FROM catalog_department WHERE id = ?").get(departmentId);
    if (departmentId !== null && typeof department?.name !== "string") throw new IntakeConflict("Choose a valid department.");
    const id = db.prepare("INSERT INTO catalog_stock_check (department_id, scope_name, started_at, started_by) VALUES (?, ?, ?, ?)")
      .run(departmentId, department?.name ?? "All departments", Date.now(), actorId).lastInsertRowid;
    const scope = departmentId === null ? "" :
      " AND EXISTS (SELECT 1 FROM catalog_edition_department d WHERE d.edition_id = c.edition_id AND d.department_id = ?)";
    db.prepare(`
      INSERT INTO catalog_stock_item (check_id, accession, title, shelf, expected)
      SELECT ?, c.accession, e.title, c.shelf, 1
      FROM catalog_copy c JOIN catalog_edition e ON e.id = c.edition_id
      WHERE c.state IN ('available', 'damaged', 'under_repair') ${scope}
    `).run(id, ...(departmentId === null ? [] : [departmentId]));
    return Number(id);
  });
}

export function recordStockCopy(actorId: string, checkId: number, accession: string) {
  return transact((db) => {
    if (!db.prepare("SELECT 1 FROM catalog_stock_check WHERE id = ? AND closed_at IS NULL").get(checkId)) {
      throw new IntakeConflict("This stock check is closed.");
    }
    const now = Date.now();
    const previous = db.prepare("SELECT expected, counted_at FROM catalog_stock_item WHERE check_id = ? AND accession = ?")
      .get(checkId, accession);
    if (previous) {
      if (previous.counted_at !== null) return "This accession was already counted.";
      db.prepare("UPDATE catalog_stock_item SET counted_at = ?, counted_by = ? WHERE check_id = ? AND accession = ?")
        .run(now, actorId, checkId, accession);
      return "Copy counted.";
    }
    const catalog = db.prepare(`
      SELECT c.accession, e.title, c.shelf FROM catalog_copy c JOIN catalog_edition e ON e.id = c.edition_id
      WHERE c.accession = ?
    `).get(accession);
    db.prepare(`
      INSERT INTO catalog_stock_item (check_id, accession, title, shelf, expected, counted_at, counted_by)
      VALUES (?, ?, ?, ?, 0, ?, ?)
    `).run(checkId, catalog?.accession ?? accession, catalog?.title ?? null, catalog?.shelf ?? null, now, actorId);
    return "Unexpected accession recorded for review.";
  });
}

export function closeStockCheck(actorId: string, checkId: number) {
  transact((db) => {
    const result = db.prepare(`
      UPDATE catalog_stock_check SET closed_at = ?, closed_by = ? WHERE id = ? AND closed_at IS NULL
    `).run(Date.now(), actorId, checkId);
    if (result.changes === 0) throw new IntakeConflict("This stock check is already closed.");
  });
}

export function stockChecks(offset: number) {
  return getAuthServices().database.prepare("SELECT * FROM catalog_stock_check ORDER BY closed_at IS NULL DESC, id DESC LIMIT 26 OFFSET ?")
    .all(offset) as StockCheck[];
}

export function stockCheck(id: number) {
  return getAuthServices().database.prepare("SELECT * FROM catalog_stock_check WHERE id = ?").get(id) as StockCheck | undefined;
}

export type StockView = "uncounted" | "counted" | "unexpected";

export function stockResults(id: number, view: StockView, offset: number) {
  const { database } = getAuthServices();
  const filter = {
    uncounted: "expected = 1 AND counted_at IS NULL",
    counted: "expected = 1 AND counted_at IS NOT NULL",
    unexpected: "expected = 0",
  }[view];
  const items = database.prepare("SELECT accession, title, shelf FROM catalog_stock_item WHERE check_id = ? AND " +
    filter + " ORDER BY accession LIMIT 41 OFFSET ?").all(id, offset) as { accession: string; title: string | null; shelf: string | null }[];
  const totals = database.prepare(`
    SELECT COUNT(*) FILTER (WHERE expected = 1) AS expected,
      COUNT(*) FILTER (WHERE expected = 1 AND counted_at IS NOT NULL) AS counted,
      COUNT(*) FILTER (WHERE expected = 1 AND counted_at IS NULL) AS uncounted,
      COUNT(*) FILTER (WHERE expected = 0) AS unexpected
    FROM catalog_stock_item WHERE check_id = ?
  `).get(id) as { expected: number; counted: number; uncounted: number; unexpected: number };
  return { items, totals };
}
