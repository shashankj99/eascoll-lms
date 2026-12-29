import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { addCalendarDays, currentCollegeDate } from "../circulation/date.ts";

export type EmailKind = "due_reminder" | "overdue" | "hold_ready";
export type EmailJob = {
  id: number;
  message_key: string;
  kind: EmailKind;
  loan_id: number | null;
  hold_id: number | null;
  event_date: string;
  attempts: number;
  lease_token: string;
};

export const maxAttempts = 5;
const leaseMs = 5 * 60_000;
const dayMs = 86_400_000;

export function enqueueHoldReady(db: DatabaseSync, holdId: number, pickupUntil: string, now: number) {
  db.prepare(`
    INSERT INTO notification_email (kind, hold_id, event_date, created_at, available_at)
    VALUES ('hold_ready', ?, ?, ?, ?) ON CONFLICT DO NOTHING
  `).run(holdId, pickupUntil, now, now);
}

export function scheduleEmails(db: DatabaseSync, now: number) {
  const today = currentCollegeDate(now);
  const horizon = addCalendarDays(today, 2);
  for (const kind of ["due_reminder", "overdue"] as const) {
    const window = kind === "due_reminder" ? "l.due_on BETWEEN ? AND ?" : "l.due_on < ?";
    db.prepare(`
      INSERT INTO notification_email (kind, loan_id, event_date, created_at, available_at)
      SELECT ?, l.id, l.due_on, ?, ?
      FROM circulation_loan l JOIN circulation_member m ON m.id = l.borrower_id
      JOIN user u ON u.id = m.user_id
      WHERE l.returned_at IS NULL AND ${window}
        AND COALESCE(u.banned, 0) = 0 AND u.role IN ('student', 'teacher')
        AND NOT EXISTS (SELECT 1 FROM notification_email n
          WHERE n.loan_id = l.id AND n.kind = ? AND n.event_date = l.due_on)
      ORDER BY l.due_on, l.id LIMIT 100
      ON CONFLICT DO NOTHING
    `).run(kind, now, now, ...(kind === "due_reminder" ? [today, horizon] : [today]), kind);
  }
  // Include unexpired pickups that were ready when notifications were installed.
  db.prepare(`
    INSERT INTO notification_email (kind, hold_id, event_date, created_at, available_at)
    SELECT 'hold_ready', h.id, h.pickup_until, ?, ? FROM circulation_hold h
    JOIN circulation_member m ON m.id = h.borrower_id JOIN user u ON u.id = m.user_id
    WHERE h.status = 'ready' AND h.pickup_until >= ?
      AND COALESCE(u.banned, 0) = 0 AND u.role IN ('student', 'teacher')
      AND NOT EXISTS (SELECT 1 FROM notification_email n WHERE n.hold_id = h.id)
    ORDER BY h.pickup_until, h.id LIMIT 100
    ON CONFLICT DO NOTHING
  `).run(now, now, today);
}

export function claimEmail(db: DatabaseSync, now: number, dailyLimit: number) {
  db.prepare(`
    UPDATE notification_email
    SET status = 'failed', lease_token = NULL, lease_until = NULL, finished_at = ?, outcome = 'attempts_exhausted'
    WHERE status = 'sending' AND lease_until <= ? AND attempts >= ?
  `).run(now, now, maxAttempts);
  return db.prepare(`
    UPDATE notification_email
    SET status = 'sending', lease_token = ?, lease_until = ?, attempts = attempts + 1
    WHERE id = (
      SELECT id FROM notification_email
      WHERE attempts < ? AND (
        (status = 'queued' AND available_at <= ?) OR (status = 'sending' AND lease_until <= ?)
      )
      ORDER BY CASE kind WHEN 'hold_ready' THEN 0 ELSE 1 END, available_at, id
      LIMIT 1
    ) AND (
      (SELECT COUNT(*) FROM notification_email WHERE status = 'sent' AND finished_at > ?)
      + (SELECT COUNT(*) FROM notification_email WHERE status = 'sending' AND lease_until > ?)
    ) < ?
    RETURNING id, message_key, kind, loan_id, hold_id, event_date, attempts, lease_token
  `).get(randomUUID(), now + leaseMs, maxAttempts, now, now, now - dayMs, now, dailyLimit) as EmailJob | undefined;
}

type Result = { status: "sent" | "failed" | "skipped" | "queued"; outcome: string; retryAt?: number };

export function finishEmail(db: DatabaseSync, job: EmailJob, now: number, result: Result) {
  return db.prepare(`
    UPDATE notification_email
    SET status = ?, outcome = ?, lease_token = NULL, lease_until = NULL, available_at = ?, finished_at = ?
    WHERE id = ? AND status = 'sending' AND lease_token = ?
  `).run(result.status, result.outcome, result.retryAt ?? now, result.status === "queued" ? null : now,
    job.id, job.lease_token).changes !== 0;
}
