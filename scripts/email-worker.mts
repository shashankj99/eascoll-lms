import { setTimeout as delay } from "node:timers/promises";
import { authOrigin } from "../lib/auth-config.ts";
import { openDatabase } from "../lib/database.ts";
import { gmailOptions, smtpSender } from "../lib/notifications/gmail.ts";
import { runEmailCycle } from "../lib/notifications/worker.ts";

async function main() {
  const transportOptions = gmailOptions(process.env);
  const sender = process.env.GMAIL_SMTP_USER!.trim();
  const origin = authOrigin();
  const limit = process.env.GMAIL_DAILY_LIMIT ?? "100";
  if (!/^[1-9]\d{0,3}$/.test(limit) || Number(limit) > 1000) {
    throw new Error("GMAIL_DAILY_LIMIT must be between 1 and 1000.");
  }
  const once = process.argv.slice(2).includes("--once");
  const stopped = new AbortController();
  const stop = () => stopped.abort();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  const db = openDatabase();
  const smtp = smtpSender(transportOptions, sender);
  try {
    console.log("Library email worker started.");
    do {
      const counts = await runEmailCycle(db, {
        origin, dailyLimit: Number(limit), send: smtp.send, signal: stopped.signal,
      });
      if (Object.values(counts).some((count) => count > 0)) console.log("Email cycle", counts);
      if (!once && !stopped.signal.aborted) {
        await delay(30_000, undefined, { signal: stopped.signal }).catch((error: Error) => {
          if (error.name !== "AbortError") throw error;
        });
      }
    } while (!once && !stopped.signal.aborted);
  } finally {
    smtp.close();
    db.close();
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}

main().catch((error: unknown) => {
  const configuration = error instanceof Error && /^(Set |GMAIL_DAILY_LIMIT)/.test(error.message);
  console.error(configuration ? error.message : "Email worker stopped. Check the database, migration, and worker configuration.");
  process.exitCode = 1;
});
