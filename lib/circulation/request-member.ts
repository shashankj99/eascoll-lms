import "server-only";
import type { DatabaseSync } from "node:sqlite";
import { CirculationConflict } from "./transaction";

export function requestMember(database: DatabaseSync, userId: string) {
  const member = database.prepare(`
    SELECT m.id FROM circulation_member m JOIN user u ON u.id = m.user_id
    WHERE u.id = ? AND COALESCE(u.banned, 0) = 0 AND u.role IN ('student', 'teacher')
  `).get(userId);
  if (typeof member?.id !== "string") {
    throw new CirculationConflict("Ask the library to link your borrower record to your sign-in account.");
  }
  return member.id;
}

export function requireEligibleRequestMember(database: DatabaseSync, borrowerId: string) {
  const member = database.prepare(`
    SELECT 1 FROM circulation_member m JOIN user u ON u.id = m.user_id
    WHERE m.id = ? AND COALESCE(u.banned, 0) = 0 AND u.role IN ('student', 'teacher')
  `).get(borrowerId);
  if (!member) throw new CirculationConflict("This borrower’s linked account is no longer eligible.");
}
