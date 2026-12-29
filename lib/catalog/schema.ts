import type { DatabaseSync } from "node:sqlite";
import { migrateInventory } from "./inventory-schema.ts";

export function migrateCatalog(db: DatabaseSync) {
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(
      "CREATE TABLE IF NOT EXISTS catalog_department (" +
      "id INTEGER PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE) STRICT;" +
      "CREATE TABLE IF NOT EXISTS catalog_edition (" +
      "id INTEGER PRIMARY KEY, isbn TEXT UNIQUE, title TEXT NOT NULL, author TEXT NOT NULL, " +
      "publisher TEXT NOT NULL, edition_label TEXT NOT NULL, publication_year INTEGER) STRICT;" +
      "CREATE INDEX IF NOT EXISTS catalog_edition_title ON catalog_edition(title COLLATE NOCASE, id);" +
      "CREATE TABLE IF NOT EXISTS catalog_edition_department (" +
      "edition_id INTEGER NOT NULL REFERENCES catalog_edition(id), " +
      "department_id INTEGER NOT NULL REFERENCES catalog_department(id), " +
      "PRIMARY KEY (edition_id, department_id)) STRICT;" +
      "CREATE INDEX IF NOT EXISTS catalog_department_editions ON catalog_edition_department(department_id, edition_id);" +
      "CREATE TABLE IF NOT EXISTS catalog_copy (" +
      "id INTEGER PRIMARY KEY, edition_id INTEGER NOT NULL REFERENCES catalog_edition(id), " +
      "accession TEXT NOT NULL COLLATE NOCASE UNIQUE, shelf TEXT NOT NULL, " +
      "condition TEXT NOT NULL CHECK (condition IN ('good', 'fair', 'poor')), " +
      "state TEXT NOT NULL DEFAULT 'available' CHECK (state IN ('available', 'on_loan', 'lost', 'damaged', 'under_repair', 'withdrawn')), " +
      "added_by TEXT NOT NULL REFERENCES user(id), added_at INTEGER NOT NULL) STRICT;" +
      "CREATE INDEX IF NOT EXISTS catalog_copy_availability ON catalog_copy(edition_id, state);" +
      "CREATE TABLE IF NOT EXISTS catalog_lookup_limit (" +
      "user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE, " +
      "window_start INTEGER NOT NULL, attempts INTEGER NOT NULL) STRICT;",
    );

    const searchExists = db.prepare(
      "SELECT 1 FROM sqlite_schema WHERE name = 'catalog_edition_search'",
    ).get();
    if (!searchExists) {
      db.exec(
        "CREATE VIRTUAL TABLE catalog_edition_search USING fts5(title, author, publisher, " +
        "content='catalog_edition', content_rowid='id', tokenize='unicode61');" +
        "INSERT INTO catalog_edition_search(catalog_edition_search) VALUES ('rebuild');" +
        "CREATE TRIGGER catalog_edition_insert AFTER INSERT ON catalog_edition BEGIN " +
        "INSERT INTO catalog_edition_search(rowid, title, author, publisher) " +
        "VALUES (new.id, new.title, new.author, new.publisher); END;" +
        "CREATE TRIGGER catalog_edition_delete AFTER DELETE ON catalog_edition BEGIN " +
        "INSERT INTO catalog_edition_search(catalog_edition_search, rowid, title, author, publisher) " +
        "VALUES ('delete', old.id, old.title, old.author, old.publisher); END;" +
        "CREATE TRIGGER catalog_edition_update AFTER UPDATE OF title, author, publisher ON catalog_edition BEGIN " +
        "INSERT INTO catalog_edition_search(catalog_edition_search, rowid, title, author, publisher) " +
        "VALUES ('delete', old.id, old.title, old.author, old.publisher); " +
        "INSERT INTO catalog_edition_search(rowid, title, author, publisher) " +
        "VALUES (new.id, new.title, new.author, new.publisher); END;",
      );
    }
    migrateInventory(db);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
