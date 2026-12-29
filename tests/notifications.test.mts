import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { migrateCatalog } from "../lib/catalog/schema.ts";
import { migrateCirculation } from "../lib/circulation/schema.ts";
import { gmailOptions } from "../lib/notifications/gmail.ts";
import { claimEmail, enqueueHoldReady, finishEmail, scheduleEmails } from "../lib/notifications/outbox.ts";
import { migrateNotifications } from "../lib/notifications/schema.ts";
import { runEmailCycle } from "../lib/notifications/worker.ts";

const now = Date.parse("2027-01-04T04:00:00Z");
const origin = "https://library.example.test";

function database() {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE user (id TEXT PRIMARY KEY, email TEXT, role TEXT, banned INTEGER)");
  migrateCatalog(db);
  migrateCirculation(db);
  migrateNotifications(db);
  db.exec(`
    INSERT INTO user VALUES ('staff', 'staff@example.test', 'library_admin', 0),
      ('student', 'borrower@example.test', 'student', 0);
    INSERT INTO circulation_member (id, name, role, user_id) VALUES ('borrower', 'Borrower', 'student', 'student');
    INSERT INTO catalog_edition (id, title, author, publisher, edition_label)
      VALUES (1, 'Test Engineering Book', '', '', '');
    INSERT INTO catalog_copy (id, edition_id, accession, shelf, condition, state, added_by, added_at)
      VALUES (1, 1, 'A-1', 'A', 'good', 'on_loan', 'staff', 1),
        (2, 1, 'A-2', 'A', 'good', 'on_loan', 'staff', 1),
        (3, 1, 'A-3', 'A', 'good', 'available', 'staff', 1);
  `);
  return db;
}

function loan(db: DatabaseSync, copy: number, dueOn: string) {
  db.prepare(`
    INSERT INTO circulation_loan (request_id, copy_id, borrower_id, borrower_role, checked_out_by, checked_out_at, due_on)
    VALUES (?, ?, 'borrower', 'student', 'staff', ?, ?)
  `).run("test-" + copy, copy, now - 864000000, dueOn);
}

function readyHold(db: DatabaseSync) {
  db.prepare(`
    INSERT INTO circulation_hold
      (id, edition_id, borrower_id, status, requested_at, copy_id, ready_at, ready_by, pickup_until)
    VALUES (1, 1, 'borrower', 'ready', ?, 3, ?, 'staff', '2027-01-07')
  `).run(now, now);
}

function state(db: DatabaseSync) {
  return db.prepare("SELECT kind, status, attempts, outcome FROM notification_email ORDER BY id")
    .all().map(({ kind, status, attempts, outcome }) => [kind, status, attempts, outcome]);
}

test("schedules each notice once and prioritizes ready pickups", async () => {
  using db = database();
  loan(db, 1, "2027-01-06");
  loan(db, 2, "2027-01-03");
  readyHold(db);
  enqueueHoldReady(db, 1, "2027-01-07", now);
  enqueueHoldReady(db, 1, "2027-01-07", now);
  const subjects: string[] = [];
  const options = { origin, dailyLimit: 100, clock: () => now, send: async (email: { to: string; subject: string; text: string }) => {
    assert.equal(email.to, "borrower@example.test");
    assert.match(email.text, /https:\/\/library\.example\.test\/workspace\/loans/);
    subjects.push(email.subject);
  } };
  assert.deepEqual(await runEmailCycle(db, options), { sent: 3, retry: 0, failed: 0, skipped: 0 });
  assert.equal((await runEmailCycle(db, options)).sent, 0);
  assert.deepEqual(subjects, ["Your library hold is ready for pickup", "Library book due soon", "Library book overdue"]);
});

test("does not send stale notices after return, due date change, or pickup cancellation", async () => {
  using db = database();
  loan(db, 1, "2027-01-05");
  loan(db, 2, "2027-01-03");
  readyHold(db);
  scheduleEmails(db, now);
  db.prepare("UPDATE circulation_loan SET returned_by = 'staff', returned_at = ? WHERE copy_id = 1").run(now);
  db.exec("UPDATE circulation_loan SET due_on = '2027-01-21' WHERE copy_id = 2");
  db.prepare("UPDATE circulation_hold SET status = 'canceled', closed_at = ? WHERE id = 1").run(now);
  const result = await runEmailCycle(db, { origin, dailyLimit: 100, clock: () => now, send: async () => assert.fail("Stale message was sent") });
  assert.equal(result.skipped, 3);
  assert.ok(state(db).every((row) => row[1] === "skipped"));
});

test("retries a transient response after backoff with the same message identifier", async () => {
  using db = database();
  loan(db, 1, "2027-01-05");
  let clock = now;
  const keys: string[] = [];
  const options = { origin, dailyLimit: 100, clock: () => clock, send: async (email: { messageKey: string }) => {
    keys.push(email.messageKey);
    if (keys.length === 1) throw Object.assign(new Error("provider data must not be persisted"), { responseCode: 451 });
  } };
  assert.equal((await runEmailCycle(db, options)).retry, 1);
  assert.deepEqual(state(db), [["due_reminder", "queued", 1, "smtp_451"]]);
  assert.equal((await runEmailCycle(db, options)).sent, 0);
  clock = Number(db.prepare("SELECT available_at FROM notification_email").get()?.available_at);
  assert.ok(clock >= now + 60_000);
  assert.equal((await runEmailCycle(db, options)).sent, 1);
  assert.deepEqual(state(db), [["due_reminder", "sent", 2, "smtp_accepted"]]);
  assert.equal(keys[0], keys[1]);
});

test("permanent failures stop retrying and Gmail budget leaves other jobs queued", async () => {
  using db = database();
  loan(db, 1, "2027-01-05");
  loan(db, 2, "2027-01-03");
  readyHold(db);
  let attempts = 0;
  const counts = await runEmailCycle(db, { origin, dailyLimit: 1, clock: () => now, send: async () => {
    if (++attempts === 1) throw Object.assign(new Error("SMTP rejected recipient"), { responseCode: 550 });
  } });
  assert.deepEqual(counts, { sent: 1, retry: 0, failed: 1, skipped: 0 });
  assert.deepEqual(state(db), [
    ["due_reminder", "sent", 1, "smtp_accepted"],
    ["overdue", "queued", 0, null],
    ["hold_ready", "failed", 1, "smtp_550"],
  ]);
});

test("expired leases can be reclaimed without letting the previous worker update the job", () => {
  using db = database();
  loan(db, 1, "2027-01-05");
  scheduleEmails(db, now);
  const first = claimEmail(db, now, 100);
  assert.ok(first);
  assert.equal(claimEmail(db, now, 100), undefined);
  const later = now + 300_001;
  const second = claimEmail(db, later, 100);
  assert.ok(second);
  assert.equal(second.id, first.id);
  assert.equal(second.attempts, 2);
  assert.equal(finishEmail(db, first, later, { status: "sent", outcome: "smtp_accepted" }), false);
  assert.equal(finishEmail(db, second, later, { status: "sent", outcome: "smtp_accepted" }), true);
});

test("Gmail transport uses TLS and supports OAuth or app passwords", () => {
  const env = { GMAIL_SMTP_USER: "library@example.test", GMAIL_SMTP_APP_PASSWORD: "example pass" };
  const appPassword = gmailOptions(env);
  assert.equal(appPassword.host, "smtp.gmail.com");
  assert.equal(appPassword.port, 465);
  assert.equal(appPassword.secure, true);
  assert.deepEqual(appPassword.auth, { user: env.GMAIL_SMTP_USER, pass: "examplepass" });
  const oauth = gmailOptions({
    ...env, GMAIL_OAUTH_CLIENT_ID: "id", GMAIL_OAUTH_CLIENT_SECRET: "secret", GMAIL_OAUTH_REFRESH_TOKEN: "refresh",
  });
  assert.equal(oauth.auth?.type, "OAuth2");
});
