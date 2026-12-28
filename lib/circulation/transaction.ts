import "server-only";
import type { DatabaseSync } from "node:sqlite";
import { getAuthServices } from "../session";

export class CirculationConflict extends Error {}

export function transact<T>(work: (database: DatabaseSync) => T) {
  const { database } = getAuthServices();
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = work(database);
    database.exec("COMMIT");
    return result;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}
