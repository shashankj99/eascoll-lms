import "server-only";
import { randomUUID } from "node:crypto";
import { getAuthServices } from "../session";
import { CirculationConflict, transact } from "./transaction";
import type { MemberRole } from "./types";

type Member = { id: string; member_number: string | null; name: string; role: MemberRole };

export function listMembers() {
  return getAuthServices().database.prepare(`
    SELECT id, member_number, name, role FROM circulation_member
    ORDER BY member_number IS NOT NULL, name COLLATE NOCASE, id LIMIT 51
  `).all() as Member[];
}

export function saveMember(input: { number: string; name: string; role: MemberRole; accountEmail: string }) {
  return transact((db) => {
    const byNumber = db.prepare(
      "SELECT id, name, role, user_id FROM circulation_member WHERE member_number = ?",
    ).get(input.number);
    if (!input.accountEmail) {
      if (byNumber) throw new CirculationConflict("That registration or staff number already belongs to a borrower.");
      db.prepare("INSERT INTO circulation_member (id, member_number, name, role) VALUES (?, ?, ?, ?)")
        .run(randomUUID(), input.number, input.name, input.role);
      return;
    }

    const account = db.prepare(
      "SELECT id FROM user WHERE email = ? AND role = ? AND COALESCE(banned, 0) = 0",
    ).get(input.accountEmail, input.role);
    if (typeof account?.id !== "string") {
      throw new CirculationConflict("No active account matches that email and borrower type.");
    }
    const byAccount = db.prepare(
      "SELECT id, member_number FROM circulation_member WHERE user_id = ?",
    ).get(account.id);
    if (byAccount && byAccount.id !== byNumber?.id) {
      if (byAccount.member_number !== null || byNumber) {
        throw new CirculationConflict("This account or number is already assigned to another borrower.");
      }
      db.prepare("UPDATE circulation_member SET member_number = ?, name = ?, role = ? WHERE id = ?")
        .run(input.number, input.name, input.role, byAccount.id!);
      return;
    }
    if (byNumber) {
      if ((byNumber.user_id !== null && byNumber.user_id !== account.id) || byNumber.role !== input.role) {
        throw new CirculationConflict("This number is already assigned to another borrower.");
      }
      if (typeof byNumber.name !== "string" || byNumber.name.normalize("NFC").toLowerCase() !== input.name.normalize("NFC").toLowerCase()) {
        throw new CirculationConflict("Enter the borrower’s name as it appears in the library record to link this account.");
      }
      db.prepare("UPDATE circulation_member SET user_id = ? WHERE id = ?").run(account.id, byNumber.id!);
      return;
    }
    db.prepare("INSERT INTO circulation_member (id, member_number, name, role, user_id) VALUES (?, ?, ?, ?, ?)")
      .run(randomUUID(), input.number, input.name, input.role, account.id);
  });
}
