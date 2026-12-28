import "server-only";
import type { DatabaseSync } from "node:sqlite";
import { getAuthServices } from "../session";
import type { LoanPolicy, PolicyInput } from "./policy";
import { CirculationConflict, transact } from "./transaction";
import type { MemberRole } from "./types";

export function currentLoanPolicy(db: DatabaseSync, role: MemberRole): LoanPolicy {
  const policy = db.prepare(`
    SELECT id, role, loan_days AS loanDays, grace_days AS graceDays, daily_fine_minor AS dailyFineMinor
    FROM circulation_policy WHERE role = ? ORDER BY id DESC LIMIT 1
  `).get(role) as LoanPolicy | undefined;
  if (!policy) throw new Error("Loan policy is missing. Run the database migration.");
  return { ...policy };
}

export function currentLoanSettings() {
  const { database } = getAuthServices();
  return {
    student: currentLoanPolicy(database, "student"),
    teacher: currentLoanPolicy(database, "teacher"),
  };
}

export function saveLoanSettings(actorId: string, changes: Record<MemberRole, PolicyInput>) {
  transact((db) => {
    const roles = ["student", "teacher"] as const;
    const policies = roles.map((role) => currentLoanPolicy(db, role));
    if (policies.some(({ id, role }) => changes[role].id !== id)) {
      throw new CirculationConflict("Loan settings changed. Refresh this page before saving again.");
    }

    const now = Date.now();
    const insert = db.prepare(`
      INSERT INTO circulation_policy (role, loan_days, grace_days, daily_fine_minor, changed_by, changed_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const policy of policies) {
      const { loanDays, graceDays, dailyFineMinor } = changes[policy.role];
      if (loanDays !== policy.loanDays || graceDays !== policy.graceDays || dailyFineMinor !== policy.dailyFineMinor) {
        insert.run(policy.role, loanDays, graceDays, dailyFineMinor, actorId, now);
      }
    }
  });
}
