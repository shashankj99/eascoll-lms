import "server-only";
import { getAuthServices } from "../session";
import { canApplyFineEntry, type FineEntryKind } from "./fine-ledger";
import { CirculationConflict, transact } from "./transaction";

type FineBalance = {
  assessed_minor: number;
  paid_minor: number;
  waived_minor: number;
  remaining_minor: number;
};

type FineDetails = FineBalance & {
  loan_id: number;
  title: string;
  accession: string;
  borrower: string;
  member_number: string | null;
};

type FineEntry = {
  id: number;
  kind: FineEntryKind;
  amount_minor: number;
  reason: string | null;
  recorded_at: number;
  recorded_by_name: string;
};

export function findFine(loanId: number) {
  return getAuthServices().database.prepare(`
    SELECT b.loan_id, b.assessed_minor, b.paid_minor, b.waived_minor, b.remaining_minor,
      e.title, c.accession, m.name AS borrower, m.member_number
    FROM circulation_fine_balance b JOIN circulation_loan l ON l.id = b.loan_id
    JOIN catalog_copy c ON c.id = l.copy_id JOIN catalog_edition e ON e.id = c.edition_id
    JOIN circulation_member m ON m.id = b.borrower_id
    WHERE b.loan_id = ?
  `).get(loanId) as FineDetails | undefined;
}

export function fineEntries(loanId: number, offset: number) {
  return getAuthServices().database.prepare(`
    SELECT f.id, f.kind, f.amount_minor, f.reason, f.recorded_at, u.name AS recorded_by_name
    FROM circulation_fine_entry f JOIN user u ON u.id = f.recorded_by
    WHERE f.loan_id = ? ORDER BY f.id DESC LIMIT 26 OFFSET ?
  `).all(loanId, offset) as FineEntry[];
}

export function borrowerFineBalance(userId: string) {
  const row = getAuthServices().database.prepare(`
    SELECT COALESCE(SUM(b.remaining_minor), 0) AS remaining_minor
    FROM circulation_member m JOIN circulation_fine_balance b ON b.borrower_id = m.id
    WHERE m.user_id = ?
  `).get(userId) as { remaining_minor: number };
  return row.remaining_minor;
}

type EntryInput = {
  loanId: number;
  requestId: string;
  kind: FineEntryKind;
  amountMinor: number;
  reason: string | null;
};

export function recordFineEntry(actorId: string, input: EntryInput) {
  return transact((db) => {
    const prior = db.prepare(`
      SELECT loan_id, kind, amount_minor, reason, recorded_by
      FROM circulation_fine_entry WHERE request_id = ?
    `).get(input.requestId);
    if (prior) {
      if (prior.loan_id !== input.loanId || prior.kind !== input.kind || prior.amount_minor !== input.amountMinor ||
        prior.reason !== input.reason || prior.recorded_by !== actorId) {
        throw new CirculationConflict("Review the fine and submit your entry again.");
      }
      return;
    }

    const balance = db.prepare(
      "SELECT remaining_minor FROM circulation_fine_balance WHERE loan_id = ?",
    ).get(input.loanId);
    if (typeof balance?.remaining_minor !== "number") {
      throw new CirculationConflict("Only assessed fines can be settled.");
    }
    if (balance.remaining_minor === 0) {
      throw new CirculationConflict("This fine is already settled.");
    }
    if (!canApplyFineEntry(input.kind, input.amountMinor, balance.remaining_minor)) {
      throw new CirculationConflict(input.kind === "waiver"
        ? "The balance changed. Review the current balance before waiving it."
        : "The payment exceeds the remaining balance. Enter a lower amount.");
    }

    db.prepare(`
      INSERT INTO circulation_fine_entry (loan_id, request_id, kind, amount_minor, reason, recorded_by, recorded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(input.loanId, input.requestId, input.kind, input.amountMinor, input.reason, actorId, Date.now());
  });
}
