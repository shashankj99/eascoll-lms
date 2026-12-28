import "server-only";
import type { DatabaseSync } from "node:sqlite";
import { getAuthServices } from "../session";
import { addCalendarDays, currentCollegeDate } from "./date";
import { currentLoanPolicy } from "./policy-store";
import { requireEligibleRequestMember, requestMember } from "./request-member";
import { CirculationConflict, transact } from "./transaction";
import type { MemberRole } from "./types";

type RenewLoan = {
  borrower_id: string;
  borrower_role: MemberRole;
  edition_id: number;
  due_on: string;
  returned_at: number | null;
  loan_days: number | null;
};

function loanById(db: DatabaseSync, id: number) {
  return db.prepare(`
    SELECT l.borrower_id, l.borrower_role, c.edition_id, l.due_on, l.returned_at, p.loan_days
    FROM circulation_loan l JOIN catalog_copy c ON c.id = l.copy_id
    LEFT JOIN circulation_policy p ON p.id = l.policy_id WHERE l.id = ?
  `).get(id) as RenewLoan | undefined;
}

function checkRenewal(db: DatabaseSync, loan: RenewLoan, loanId: number, today: string) {
  if (loan.returned_at !== null) throw new CirculationConflict("This loan has already been returned.");
  if (loan.due_on < today) throw new CirculationConflict("Overdue loans cannot be renewed.");
  if (db.prepare("SELECT 1 FROM circulation_renewal WHERE loan_id = ? AND status = 'approved'").get(loanId)) {
    throw new CirculationConflict("This loan has already been renewed.");
  }
  if (db.prepare(`
    SELECT 1 FROM circulation_hold WHERE edition_id = ? AND borrower_id <> ?
      AND (status = 'queued' OR (status = 'ready' AND pickup_until >= ?)) LIMIT 1
  `).get(loan.edition_id, loan.borrower_id, today)) {
    throw new CirculationConflict("Another borrower has a hold on this edition.");
  }
}

export function requestRenewal(userId: string, loanId: number) {
  transact((db) => {
    const borrower = requestMember(db, userId);
    const loan = loanById(db, loanId);
    if (!loan || loan.borrower_id !== borrower) throw new CirculationConflict("This loan could not be found.");

    const now = Date.now();
    checkRenewal(db, loan, loanId, currentCollegeDate(now));
    if (db.prepare(`
      INSERT INTO circulation_renewal (loan_id, previous_due_on, requested_at) VALUES (?, ?, ?)
      ON CONFLICT(loan_id) WHERE status = 'pending' DO NOTHING
    `).run(loanId, loan.due_on, now).changes === 0) {
      throw new CirculationConflict("A renewal request is already pending for this loan.");
    }
  });
}

export function resolveRenewal(actorId: string, id: number, decision: "approved" | "declined" | "canceled", reason?: string) {
  transact((db) => {
    const request = db.prepare("SELECT loan_id, status, previous_due_on FROM circulation_renewal WHERE id = ?")
      .get(id) as { loan_id: number; status: string; previous_due_on: string } | undefined;
    const loan = request ? loanById(db, request.loan_id) : undefined;
    if (!request || !loan || (decision === "canceled" && loan.borrower_id !== requestMember(db, actorId))) {
      throw new CirculationConflict("This renewal request could not be found.");
    }
    if (request.status !== "pending") throw new CirculationConflict("This request is no longer pending.");

    const now = Date.now();
    let newDueOn: string | null = null;
    if (decision === "approved") {
      requireEligibleRequestMember(db, loan.borrower_id);
      checkRenewal(db, loan, request.loan_id, currentCollegeDate(now));
      if (loan.due_on !== request.previous_due_on) {
        throw new CirculationConflict("The loan’s due date changed. Decline this request and ask the borrower to submit another.");
      }
      const days = loan.loan_days ?? currentLoanPolicy(db, loan.borrower_role).loanDays;
      newDueOn = addCalendarDays(loan.due_on, days);
      db.prepare("UPDATE circulation_loan SET due_on = ? WHERE id = ?").run(newDueOn, request.loan_id);
    }

    db.prepare(`
      UPDATE circulation_renewal SET status = ?, decided_at = ?, decided_by = ?, new_due_on = ?, reason = ?
      WHERE id = ?
    `).run(decision, now, actorId, newDueOn, reason ?? (decision === "canceled" ? "Canceled by borrower." : null), id);
  });
}

export function closeRenewalForReturn(db: DatabaseSync, loanId: number, actorId: string, returnedAt: number) {
  db.prepare(`
    UPDATE circulation_renewal SET status = 'canceled', decided_at = ?, decided_by = ?, reason = 'Loan returned.'
    WHERE loan_id = ? AND status = 'pending'
  `).run(returnedAt, actorId, loanId);
}

type RenewalListRow = {
  id: number; title: string; accession: string; borrower: string; member_number: string | null;
  status: string; previous_due_on: string; new_due_on: string | null; reason: string | null;
};

export function listRenewals(scope: { userId: string; offset: number } | { closed: boolean; offset: number }) {
  const memberView = "userId" in scope;
  const filter = memberView ? "m.user_id = ?" : scope.closed ? "r.status <> 'pending'" : "r.status = 'pending'";
  const order = memberView || scope.closed ? "r.id DESC" : "r.id";
  return getAuthServices().database.prepare(`
    SELECT r.id, r.status, r.previous_due_on, r.new_due_on, r.reason,
      e.title, c.accession, m.name AS borrower, m.member_number
    FROM circulation_renewal r JOIN circulation_loan l ON l.id = r.loan_id
    JOIN circulation_member m ON m.id = l.borrower_id
    JOIN catalog_copy c ON c.id = l.copy_id JOIN catalog_edition e ON e.id = c.edition_id
    WHERE ${filter} ORDER BY ${order} LIMIT 26 OFFSET ?
  `).all(...(memberView ? [scope.userId, scope.offset] : [scope.offset])) as RenewalListRow[];
}
