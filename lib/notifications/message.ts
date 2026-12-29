import type { DatabaseSync } from "node:sqlite";
import { currentCollegeDate } from "../circulation/date.ts";
import type { EmailJob } from "./outbox.ts";

type Delivery = { address: string; title: string; date: string };

export function isDeliveryAddress(value: string) {
  return value.length <= 254 && /^[A-Z0-9.!#$%&'*+/=?^_{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+$/i.test(value);
}

export function loadDelivery(db: DatabaseSync, job: EmailJob, now: number): Delivery | null {
  const today = currentCollegeDate(now);
  if (job.kind === "hold_ready") {
    return db.prepare(`
      SELECT u.email AS address, e.title, h.pickup_until AS date
      FROM circulation_hold h JOIN catalog_edition e ON e.id = h.edition_id
      JOIN catalog_copy c ON c.id = h.copy_id JOIN circulation_member m ON m.id = h.borrower_id
      JOIN user u ON u.id = m.user_id
      WHERE h.id = ? AND h.status = 'ready' AND h.pickup_until = ? AND h.pickup_until >= ?
        AND c.state = 'available' AND COALESCE(u.banned, 0) = 0 AND u.role IN ('student', 'teacher')
    `).get(job.hold_id, job.event_date, today) as Delivery | undefined ?? null;
  }
  const inWindow = job.kind === "due_reminder" ? job.event_date >= today : job.event_date < today;
  if (!inWindow) return null;
  return db.prepare(`
    SELECT u.email AS address, e.title, l.due_on AS date
    FROM circulation_loan l JOIN catalog_copy c ON c.id = l.copy_id
    JOIN catalog_edition e ON e.id = c.edition_id JOIN circulation_member m ON m.id = l.borrower_id
    JOIN user u ON u.id = m.user_id
    WHERE l.id = ? AND l.returned_at IS NULL AND l.due_on = ?
      AND COALESCE(u.banned, 0) = 0 AND u.role IN ('student', 'teacher')
  `).get(job.loan_id, job.event_date) as Delivery | undefined ?? null;
}

export type LibraryEmail = { to: string; subject: string; text: string; messageKey: string };

export function libraryEmail(job: EmailJob, delivery: Delivery, origin: string, now: number): LibraryEmail {
  const book = delivery.title.replace(/[\r\n]+/g, " ");
  const pickup = job.kind === "hold_ready";
  const url = new URL(pickup ? "/workspace/loans/requests" : "/workspace/loans", origin).href;
  const subject = pickup ? "Your library hold is ready for pickup" :
    job.kind === "overdue" ? "Library book overdue" : "Library book due soon";
  const instruction = pickup ? '“' + book + '” is ready for pickup. Collect it by ' + delivery.date + "." :
    '“' + book + '” ' + (job.kind === "overdue" ? "was due on " : delivery.date === currentCollegeDate(now) ? "is due today, " : "is due on ") +
    delivery.date + ". Please return it to the library.";
  return {
    to: delivery.address, subject, messageKey: job.message_key,
    text: instruction + "\n\nView your " + (pickup ? "requests" : "loans") + ": " + url +
      "\n\nEastern College of Engineering Library",
  };
}
