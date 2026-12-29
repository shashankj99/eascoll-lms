import "server-only";
import type { DatabaseSync } from "node:sqlite";
import { getAuthServices } from "../session";
import { enqueueHoldReady } from "../notifications/outbox";
import { addCalendarDays, currentCollegeDate } from "./date";
import { requireEligibleRequestMember, requestMember } from "./request-member";
import { CirculationConflict, transact } from "./transaction";

const pickupDays = 3;

export function expireHolds(db: DatabaseSync, today: string, now: number, editionId: number) {
  db.prepare(`
    UPDATE circulation_hold SET status = 'expired', closed_at = ?, close_reason = 'Pickup window expired.'
    WHERE edition_id = ? AND status = 'ready' AND pickup_until < ?
  `).run(now, editionId, today);
}

export function requestHold(userId: string, editionId: number) {
  transact((db) => {
    const borrowerId = requestMember(db, userId);
    const now = Date.now();
    if (!db.prepare(
      "SELECT 1 FROM catalog_copy WHERE edition_id = ? AND state IN ('available', 'on_loan')",
    ).get(editionId)) {
      throw new CirculationConflict("This edition has no copies eligible for holds.");
    }
    expireHolds(db, currentCollegeDate(now), now, editionId);
    if (db.prepare(`
      SELECT 1 FROM circulation_loan l JOIN catalog_copy c ON c.id = l.copy_id
      WHERE l.borrower_id = ? AND c.edition_id = ? AND l.returned_at IS NULL
    `).get(borrowerId, editionId)) {
      throw new CirculationConflict("You already have a copy of this edition on loan.");
    }
    if (db.prepare(`
      INSERT INTO circulation_hold (edition_id, borrower_id, requested_at) VALUES (?, ?, ?)
      ON CONFLICT(edition_id, borrower_id) WHERE status IN ('queued', 'ready') DO NOTHING
    `).run(editionId, borrowerId, now).changes === 0) {
      throw new CirculationConflict("You already have a hold for this edition.");
    }
  });
}

type Hold = { edition_id: number; borrower_id: string; status: string; pickup_until: string | null };

function holdById(db: DatabaseSync, id: number) {
  const hold = db.prepare("SELECT edition_id, borrower_id, status, pickup_until FROM circulation_hold WHERE id = ?")
    .get(id) as Hold | undefined;
  if (!hold) throw new CirculationConflict("This hold could not be found.");
  return hold;
}

export function readyHold(actorId: string, id: number) {
  transact((db) => {
    const hold = holdById(db, id);
    if (hold.status !== "queued") throw new CirculationConflict("Only queued holds can be marked ready.");
    requireEligibleRequestMember(db, hold.borrower_id);
    const first = db.prepare(`
      SELECT id FROM circulation_hold WHERE edition_id = ? AND status = 'queued' ORDER BY id LIMIT 1
    `).get(hold.edition_id);
    if (first?.id !== id) throw new CirculationConflict("Prepare the oldest queued hold for this edition first.");

    const now = Date.now();
    const today = currentCollegeDate(now);
    expireHolds(db, today, now, hold.edition_id);
    const copy = db.prepare(`
      SELECT c.id FROM catalog_copy c
      WHERE c.edition_id = ? AND c.state = 'available'
        AND NOT EXISTS (SELECT 1 FROM circulation_hold h WHERE h.copy_id = c.id AND h.status = 'ready')
      ORDER BY c.accession LIMIT 1
    `).get(hold.edition_id);
    if (typeof copy?.id !== "number") throw new CirculationConflict("No copy is available to prepare for pickup.");

    const pickupUntil = addCalendarDays(today, pickupDays);
    db.prepare(`
      UPDATE circulation_hold SET status = 'ready', copy_id = ?, ready_at = ?, ready_by = ?, pickup_until = ?
      WHERE id = ?
    `).run(copy.id, now, actorId, pickupUntil, id);
    enqueueHoldReady(db, id, pickupUntil, now);
  });
}

export function cancelHold(actorId: string, id: number, reason?: string) {
  transact((db) => {
    const hold = holdById(db, id);
    if (reason === undefined && hold.borrower_id !== requestMember(db, actorId)) {
      throw new CirculationConflict("This hold could not be found.");
    }
    const now = Date.now();
    if (hold.status !== "queued" && (hold.status !== "ready" || !hold.pickup_until ||
      hold.pickup_until < currentCollegeDate(now))) {
      throw new CirculationConflict("This hold is no longer active.");
    }
    db.prepare(`
      UPDATE circulation_hold SET status = 'canceled', closed_at = ?, closed_by = ?, close_reason = ?
      WHERE id = ?
    `).run(now, actorId, reason ?? "Canceled by borrower.", id);
  });
}

export function holdForCheckout(db: DatabaseSync, editionId: number, copyId: number, borrowerId: string, today: string) {
  const hold = db.prepare(`
    SELECT id, borrower_id FROM circulation_hold
    WHERE copy_id = ? AND status = 'ready' AND pickup_until >= ?
  `).get(copyId, today);
  if (hold) {
    if (hold.borrower_id !== borrowerId || typeof hold.id !== "number") {
      throw new CirculationConflict("This copy is reserved for a different borrower.");
    }
    return hold.id;
  }
  if (db.prepare(`
    SELECT 1 FROM circulation_hold WHERE edition_id = ? AND borrower_id = ?
      AND (status = 'queued' OR (status = 'ready' AND pickup_until >= ?))
  `).get(editionId, borrowerId, today)) {
    throw new CirculationConflict("Use the copy assigned to this borrower’s hold once it is ready for pickup.");
  }

  const capacity = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM catalog_copy WHERE edition_id = ? AND state = 'available') AS available,
      (SELECT COUNT(*) FROM circulation_hold WHERE edition_id = ?
        AND (status = 'queued' OR (status = 'ready' AND pickup_until >= ?))) AS holds
  `).get(editionId, editionId, today) as { available: number; holds: number };
  if (capacity.available <= capacity.holds) {
    throw new CirculationConflict("Available copies are reserved for the hold queue. Prepare the next hold before checkout.");
  }
  return null;
}

export function fulfillHold(db: DatabaseSync, id: number, actorId: string, now: number) {
  db.prepare(`
    UPDATE circulation_hold SET status = 'fulfilled', closed_at = ?, closed_by = ? WHERE id = ?
  `).run(now, actorId, id);
}

type HoldListRow = {
  id: number; title: string; borrower: string; member_number: string | null; status: string;
  accession: string | null; shelf: string | null; pickup_until: string | null; close_reason: string | null;
  first_in_queue: number;
};

export function listHolds(today: string, scope: { userId: string; offset: number } | { closed: boolean; offset: number }) {
  const db = getAuthServices().database;
  const memberView = "userId" in scope;
  const active = "(h.status = 'queued' OR (h.status = 'ready' AND h.pickup_until >= ?))";
  const filter = memberView ? "m.user_id = ?" : scope.closed ? "NOT " + active : active;
  const order = memberView || scope.closed ? "h.id DESC" : "h.id";
  return db.prepare(`
    SELECT h.id, e.title, m.name AS borrower, m.member_number,
      CASE WHEN h.status = 'ready' AND h.pickup_until < ? THEN 'expired' ELSE h.status END AS status,
      c.accession, c.shelf, h.pickup_until, h.close_reason,
      h.id = (SELECT next.id FROM circulation_hold next WHERE next.edition_id = h.edition_id
        AND next.status = 'queued' ORDER BY next.id LIMIT 1) AS first_in_queue
    FROM circulation_hold h JOIN circulation_member m ON m.id = h.borrower_id
    JOIN catalog_edition e ON e.id = h.edition_id LEFT JOIN catalog_copy c ON c.id = h.copy_id
    WHERE ${filter} ORDER BY ${order} LIMIT 26 OFFSET ?
  `).all(today, memberView ? scope.userId : today, scope.offset) as HoldListRow[];
}
