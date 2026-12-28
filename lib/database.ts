import { existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

export function openDatabase({ create = false } = {}) {
  const path = resolve(/* turbopackIgnore: true */ process.env.SQLITE_PATH || ".data/library.sqlite");
  if (create) mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  else if (!existsSync(path)) throw new Error("Initialize the database with npm run db:migrate.");
  const database = new DatabaseSync(path, { enableForeignKeyConstraints: true });
  try {
    const engine = database.prepare("SELECT sqlite_version() AS version").get();
    const [major, minor, patch] = String(engine?.version).split(".").map(Number);
    if (major < 3 || (major === 3 && (minor < 51 || (minor === 51 && patch < 3)))) {
      throw new Error("This app requires SQLite 3.51.3 or newer for WAL.");
    }
    database.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;");
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}
