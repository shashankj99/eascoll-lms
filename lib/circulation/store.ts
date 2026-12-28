import "server-only";
import { getAuthServices } from "../session";
import { addCalendarDays, currentCollegeDate } from "./date";
import { expireHolds, fulfillHold, holdForCheckout } from "./holds";
import { calculateFine } from "./policy";
import { currentLoanPolicy } from "./policy-store";
import { closeRenewalForReturn } from "./renewals";
import { CirculationConflict, transact } from "./transaction";
import type { Mode, LookupOption, Preview, MemberRole } from "./types";

type CopyRow = { id: number; edition_id: number; accession: string; title: string; shelf: string; state: string };
type BorrowerRow = { id: string; member_number: string; name: string; role: MemberRole };
type LoanRow = {
  id: number;
  copy_id: number;
  borrower_id: string;
  checked_out_by: string;
  due_on: string;
  policy_id: number | null;
};

function findCopy(accession: string) {
  const copy = getAuthServices().database.prepare(`
    SELECT c.id, c.edition_id, c.accession, c.shelf, c.state, e.title
    FROM catalog_copy c JOIN catalog_edition e ON e.id = c.edition_id
    WHERE c.accession = ?
  `).get(accession) as CopyRow | undefined;
  if (!copy) throw new CirculationConflict("No copy has that accession number.");
  return copy;
}

function eligibleBorrower(number: string) {
  const borrower = getAuthServices().database.prepare(`
    SELECT m.id, m.member_number, m.name, m.role
    FROM circulation_member m LEFT JOIN user u ON u.id = m.user_id
    WHERE m.member_number = ?
      AND (m.user_id IS NULL OR (COALESCE(u.banned, 0) = 0 AND u.role IN ('teacher', 'student')))
  `).get(number) as BorrowerRow | undefined;
  if (!borrower) throw new CirculationConflict("No eligible borrower has that registration or staff number.");
  return borrower;
}

function checkAvailable(copy: CopyRow) {
  if (copy.state === "on_loan") throw new CirculationConflict("This copy is already on loan.");
  if (copy.state !== "available") throw new CirculationConflict("This copy is marked unavailable.");
}

export function checkoutPreview(accession: string, memberNumber: string, requestId: string): Preview {
  const copy = findCopy(accession);
  checkAvailable(copy);
  const borrower = eligibleBorrower(memberNumber);
  const { database } = getAuthServices();
  const today = currentCollegeDate();
  holdForCheckout(database, copy.edition_id, copy.id, borrower.id, today);
  const policy = currentLoanPolicy(database, borrower.role);
  return {
    mode: "checkout",
    accession: copy.accession,
    title: copy.title,
    shelf: copy.shelf,
    borrowerId: borrower.id,
    memberNumber: borrower.member_number,
    borrowerName: borrower.name,
    dueOn: addCalendarDays(today, policy.loanDays),
    policy,
    requestId,
  };
}

export function returnPreview(accession: string, memberNumber: string): Preview {
  const copy = findCopy(accession);
  const loan = getAuthServices().database.prepare(`
    SELECT l.id, l.due_on, m.name, m.member_number,
      COALESCE(p.grace_days, 0) AS grace_days, COALESCE(p.daily_fine_minor, 0) AS daily_fine_minor
    FROM circulation_loan l JOIN circulation_member m ON m.id = l.borrower_id
    LEFT JOIN circulation_policy p ON p.id = l.policy_id
    WHERE l.copy_id = ? AND l.returned_at IS NULL
  `).get(copy.id) as {
    id: number; due_on: string; name: string; member_number: string | null;
    grace_days: number; daily_fine_minor: number;
  } | undefined;
  if (!loan || copy.state !== "on_loan") {
    throw new CirculationConflict("This copy has no active loan to return.");
  }
  if (memberNumber && loan.member_number?.toUpperCase() !== memberNumber.toUpperCase()) {
    throw new CirculationConflict("The open loan for this copy belongs to a different borrower.");
  }

  return {
    mode: "return",
    accession: copy.accession,
    title: copy.title,
    shelf: copy.shelf,
    borrowerName: loan.name,
    memberNumber: loan.member_number,
    dueOn: loan.due_on,
    fine: calculateFine(loan.due_on, currentCollegeDate(), loan.grace_days, loan.daily_fine_minor),
    loanId: loan.id,
  };
}

type CheckoutInput = {
  accession: string; memberNumber: string; borrowerId: string; dueOn: string; requestId: string;
  policyId: number;
};

export function checkout(actorId: string, input: CheckoutInput) {
  return transact((db) => {
    const copy = findCopy(input.accession);
    const prior = db.prepare(`
      SELECT id, copy_id, borrower_id, checked_out_by, due_on, policy_id
      FROM circulation_loan WHERE request_id = ?
    `).get(input.requestId) as LoanRow | undefined;
    if (prior) {
      if (prior.copy_id !== copy.id || prior.borrower_id !== input.borrowerId ||
        prior.checked_out_by !== actorId || prior.due_on !== input.dueOn || prior.policy_id !== input.policyId) {
        throw new CirculationConflict("Review this checkout again before confirming.");
      }
      return { accession: copy.accession, title: copy.title, alreadyRecorded: true };
    }

    checkAvailable(copy);
    const borrower = eligibleBorrower(input.memberNumber);
    if (borrower.id !== input.borrowerId) {
      throw new CirculationConflict("The borrower changed. Review the checkout again.");
    }
    const checkedOutAt = Date.now();
    const today = currentCollegeDate(checkedOutAt);
    expireHolds(db, today, checkedOutAt, copy.edition_id);
    const hold = holdForCheckout(db, copy.edition_id, copy.id, borrower.id, today);
    const policy = currentLoanPolicy(db, borrower.role);
    const dueOn = addCalendarDays(today, policy.loanDays);
    if (policy.id !== input.policyId || dueOn !== input.dueOn) {
      throw new CirculationConflict("The loan terms changed. Review this checkout again.");
    }
    db.prepare(`
      INSERT INTO circulation_loan (
        request_id, copy_id, borrower_id, borrower_role, checked_out_by, checked_out_at, due_on, policy_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(input.requestId, copy.id, borrower.id, borrower.role, actorId, checkedOutAt, dueOn, policy.id);
    db.prepare("UPDATE catalog_copy SET state = 'on_loan' WHERE id = ?").run(copy.id);
    if (hold !== null) fulfillHold(db, hold, actorId, checkedOutAt);
    return { accession: copy.accession, title: copy.title, alreadyRecorded: false };
  });
}

export function returnCopy(actorId: string, accession: string, loanId: number, reviewedFineMinor: number) {
  return transact((db) => {
    const copy = findCopy(accession);
    const loan = db.prepare(`
      SELECT l.returned_at, l.checked_out_at, l.due_on, l.fine_assessed_minor,
        COALESCE(p.grace_days, 0) AS grace_days, COALESCE(p.daily_fine_minor, 0) AS daily_fine_minor
      FROM circulation_loan l LEFT JOIN circulation_policy p ON p.id = l.policy_id
      WHERE l.id = ? AND l.copy_id = ?
    `).get(loanId, copy.id) as {
      returned_at: number | null; checked_out_at: number; due_on: string; fine_assessed_minor: number | null;
      grace_days: number; daily_fine_minor: number;
    } | undefined;
    if (!loan) throw new CirculationConflict("Review this return again before confirming.");
    if (loan.returned_at !== null) {
      return { accession: copy.accession, title: copy.title, alreadyRecorded: true, fineMinor: loan.fine_assessed_minor ?? 0 };
    }
    if (copy.state !== "on_loan") {
      throw new CirculationConflict("This copy is no longer marked as on loan.");
    }
    const returnedAt = Math.max(Date.now(), loan.checked_out_at);
    const { fineMinor } = calculateFine(loan.due_on, currentCollegeDate(returnedAt), loan.grace_days, loan.daily_fine_minor);
    if (fineMinor !== reviewedFineMinor) {
      throw new CirculationConflict("The fine changed since review. Review this return again.");
    }
    db.prepare("UPDATE circulation_loan SET returned_at = ?, returned_by = ?, fine_assessed_minor = ? WHERE id = ?")
      .run(returnedAt, actorId, fineMinor, loanId);
    db.prepare("UPDATE catalog_copy SET state = 'available' WHERE id = ?").run(copy.id);
    closeRenewalForReturn(db, loanId, actorId, returnedAt);
    return { accession: copy.accession, title: copy.title, alreadyRecorded: false, fineMinor };
  });
}

type MemberLoan = {
  id: number; title: string; accession: string; due_on: string; returned_at: number | null;
  fine_assessed_minor: number | null; grace_days: number; daily_fine_minor: number;
  remaining_minor: number;
  renewal_status: "pending" | "approved" | null;
};

export function memberLoans(memberId: string, closed: boolean) {
  const { database } = getAuthServices();
  return database.prepare(`
    SELECT l.id, e.title, c.accession, l.due_on, l.returned_at, l.fine_assessed_minor,
      COALESCE(p.grace_days, 0) AS grace_days, COALESCE(p.daily_fine_minor, 0) AS daily_fine_minor,
      COALESCE(b.remaining_minor, 0) AS remaining_minor,
      (SELECT status FROM circulation_renewal WHERE loan_id = l.id AND status IN ('pending', 'approved')) AS renewal_status
    FROM circulation_member m JOIN circulation_loan l ON l.borrower_id = m.id
    JOIN catalog_copy c ON c.id = l.copy_id
    JOIN catalog_edition e ON e.id = c.edition_id
    LEFT JOIN circulation_policy p ON p.id = l.policy_id
    LEFT JOIN circulation_fine_balance b ON b.loan_id = l.id
    WHERE m.user_id = ? AND (l.returned_at IS NOT NULL) = ?
    ORDER BY l.checked_out_at DESC, l.id DESC
    LIMIT 51
  `).all(memberId, Number(closed)) as MemberLoan[];
}

type FineLoan = Omit<MemberLoan, "renewal_status"> & { borrower: string; member_number: string | null };

export function fineLoans(today: string, assessed: boolean, offset: number) {
  const { database } = getAuthServices();
  const filter = assessed ? "l.fine_assessed_minor > 0" : "l.returned_at IS NULL AND l.due_on < ?";
  const order = assessed ? "l.returned_at DESC, l.id DESC" : "l.due_on, l.id";
  return database.prepare(`
    SELECT l.id, e.title, c.accession, m.name AS borrower, m.member_number, l.due_on, l.returned_at,
      l.fine_assessed_minor, COALESCE(p.grace_days, 0) AS grace_days,
      COALESCE(p.daily_fine_minor, 0) AS daily_fine_minor, COALESCE(b.remaining_minor, 0) AS remaining_minor
    FROM circulation_loan l JOIN circulation_member m ON m.id = l.borrower_id
    JOIN catalog_copy c ON c.id = l.copy_id JOIN catalog_edition e ON e.id = c.edition_id
    LEFT JOIN circulation_policy p ON p.id = l.policy_id
    LEFT JOIN circulation_fine_balance b ON b.loan_id = l.id
    WHERE ${filter} ORDER BY ${order} LIMIT 26 OFFSET ?
  `).all(...(assessed ? [] : [today]), offset) as FineLoan[];
}

function prefixPattern(value: string) {
  return value.replace(/[!%_]/g, "!$&") + "%";
}

export function findBorrowers(mode: Mode, query: string): LookupOption[] {
  const { database } = getAuthServices();
  const eligible = mode === "checkout"
    ? "(m.user_id IS NULL OR (COALESCE(u.banned, 0) = 0 AND u.role IN ('teacher', 'student')))"
    : "EXISTS (SELECT 1 FROM circulation_loan l WHERE l.borrower_id = m.id AND l.returned_at IS NULL)";
  const join = mode === "checkout" ? "LEFT JOIN user u ON u.id = m.user_id" : "";
  const rows = database.prepare(`
    SELECT m.member_number AS value, m.name AS label, m.role AS detail
    FROM circulation_member m ${join}
    WHERE m.member_number LIKE ? ESCAPE '!' AND ${eligible}
    ORDER BY m.member_number LIMIT 8
  `).all(prefixPattern(query)) as LookupOption[];
  return rows.map(({ value, label, detail }) => ({ value, label, detail }));
}

export function findAccessions(mode: Mode, query: string, memberNumber: string): LookupOption[] {
  const { database } = getAuthServices();
  const pattern = prefixPattern(query);
  const columns = "SELECT c.accession AS value, e.title AS label, c.shelf AS detail";
  const rows = memberNumber
    ? database.prepare(`
        ${columns}
        FROM circulation_member m
        JOIN circulation_loan l ON l.borrower_id = m.id AND l.returned_at IS NULL
        JOIN catalog_copy c ON c.id = l.copy_id
        JOIN catalog_edition e ON e.id = c.edition_id
        WHERE m.member_number = ? AND c.state = 'on_loan' AND c.accession LIKE ? ESCAPE '!'
        ORDER BY c.accession LIMIT 8
      `).all(memberNumber, pattern)
    : database.prepare(`
        ${columns}
        FROM catalog_copy c JOIN catalog_edition e ON e.id = c.edition_id
        WHERE c.state = ? AND c.accession LIKE ? ESCAPE '!'
        ORDER BY c.accession LIMIT 8
      `).all(mode === "checkout" ? "available" : "on_loan", pattern);
  return (rows as LookupOption[]).map(({ value, label, detail }) => ({ value, label, detail }));
}
