import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { importColumns, parseCatalogCsv, planCatalogImport } from "../lib/catalog/bulk-import.ts";
import { insertCopies, insertEdition } from "../lib/catalog/records.ts";
import { migrateCatalog } from "../lib/catalog/schema.ts";

const header = importColumns.join(",") + "\n";
const row = (accession: string, title = '"Digital, ""Lab"""', isbn = "0-13-235088-2", department = "Computer Engineering") =>
  [title, "A. Writer", "", "", "2020", isbn, department, accession, "B-1", "good"].join(",");

function database() {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE user (id TEXT PRIMARY KEY); INSERT INTO user VALUES ('staff')");
  migrateCatalog(db);
  db.exec("INSERT INTO catalog_department VALUES (1, 'Computer Engineering', 'computer engineering')");
  return db;
}

test("handles quoted cells, canonical ISBNs and case-insensitive accession duplicates", () => {
  const [record] = parseCatalogCsv("\uFEFF" + header + row("A-001"));
  assert.equal(record.book.title, 'Digital, "Lab"');
  assert.equal(record.book.isbn, "9780132350884");
  assert.throws(() => parseCatalogCsv(header + row("A-001") + "\n" + row("a-001")), /Duplicate accession/);
  assert.throws(() => parseCatalogCsv("title,author\nTest,Maker"), /CSV template/);
});

test("plans one edition for multiple rows and reuses an existing edition without changing it", () => {
  using db = database();
  const rows = parseCatalogCsv(header + row("A-001") + "\n" + row("A-002"));
  const [newGroup] = planCatalogImport(db, rows);
  assert.equal(newGroup.existingId, null);
  assert.equal(newGroup.copies.length, 2);
  assert.deepEqual(newGroup.departmentIds, [1]);
  const editionId = insertEdition(db, newGroup.book, newGroup.departmentIds);
  insertCopies(db, "staff", editionId, [newGroup.copies[0]]);
  const [existingGroup] = planCatalogImport(db, rows.slice(1));
  assert.equal(existingGroup.existingId, editionId);
  assert.throws(() => planCatalogImport(db, rows), /already exists/);
  assert.throws(() => planCatalogImport(db, parseCatalogCsv(header + row("A-003", "Different"))), /Metadata differs/);
});

test("identifies ISBN-free editions and rejects unknown departments and conflicting rows", () => {
  using db = database();
  const rows = parseCatalogCsv(header + row("B-001", "Local edition", ""));
  const [group] = planCatalogImport(db, rows);
  const editionId = insertEdition(db, group.book, group.departmentIds);
  assert.equal(planCatalogImport(db, rows)[0].existingId, editionId);
  assert.throws(() => planCatalogImport(db, parseCatalogCsv(header + row("B-002", "Another", "", "Unknown"))), /Unknown department/);
  assert.throws(() => planCatalogImport(db, parseCatalogCsv(header + row("B-003") + "\n" + row("B-004", "Different"))), /matching metadata/);
});
