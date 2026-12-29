import type { DatabaseSync } from "node:sqlite";
import { isDeliveryAddress, libraryEmail, loadDelivery, type LibraryEmail } from "./message.ts";
import { claimEmail, finishEmail, maxAttempts, scheduleEmails } from "./outbox.ts";

type WorkerOptions = {
  origin: string;
  dailyLimit: number;
  send: (email: LibraryEmail) => Promise<void>;
  clock?: () => number;
  signal?: AbortSignal;
};

function smtpFailure(error: unknown) {
  const failure = typeof error === "object" && error
    ? error as { responseCode?: unknown; code?: unknown } : {};
  const response = failure.responseCode;
  if (typeof response === "number" && response >= 400 && response <= 599) {
    return { temporary: response < 500, outcome: "smtp_" + response };
  }
  if (failure.code === "EAUTH" || failure.code === "EENVELOPE" || failure.code === "ETLS") {
    return { temporary: false, outcome: failure.code === "EAUTH" ? "smtp_auth" :
      failure.code === "ETLS" ? "smtp_tls" : "smtp_recipient" };
  }
  return { temporary: true, outcome: "smtp_connection" };
}

export async function runEmailCycle(db: DatabaseSync, options: WorkerOptions) {
  const now = options.clock ?? Date.now;
  const counts = { sent: 0, retry: 0, failed: 0, skipped: 0 };
  if (options.signal?.aborted) return counts;

  scheduleEmails(db, now());
  for (let index = 0; index < 20 && !options.signal?.aborted; index++) {
    const started = now();
    const job = claimEmail(db, started, options.dailyLimit);
    if (!job) break;

    const delivery = loadDelivery(db, job, now());
    if (!delivery || !isDeliveryAddress(delivery.address)) {
      if (finishEmail(db, job, now(), { status: "skipped", outcome: delivery ? "invalid_address" : "no_longer_applicable" })) {
        counts.skipped++;
      }
      continue;
    }

    try {
      await options.send(libraryEmail(job, delivery, options.origin, now()));
    } catch (error) {
      const failure = smtpFailure(error);
      const finished = now();
      if (failure.temporary && job.attempts < maxAttempts) {
        const backoff = Math.min(60 * 60_000, 60_000 * 4 ** (job.attempts - 1));
        const retryAt = finished + backoff + Math.floor(Math.random() * 15_000);
        if (finishEmail(db, job, finished, { status: "queued", outcome: failure.outcome, retryAt })) counts.retry++;
      } else if (finishEmail(db, job, finished, { status: "failed", outcome: failure.outcome })) {
        counts.failed++;
      }
      continue;
    }
    if (finishEmail(db, job, now(), { status: "sent", outcome: "smtp_accepted" })) counts.sent++;
  }
  return counts;
}
