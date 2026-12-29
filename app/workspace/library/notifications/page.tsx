import Link from "next/link";
import { Suspense } from "react";
import { circulationPath } from "@/lib/circulation/types";
import type { EmailKind } from "@/lib/notifications/outbox";
import { getAuthServices, requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../../shell";

export const metadata = { title: "Email notifications" };

const labels = {
  queued: "Queued",
  sending: "Sending",
  sent: "Accepted by SMTP",
  failed: "Failed",
  skipped: "Skipped",
} as const;
const kindLabels: Record<EmailKind, string> = {
  due_reminder: "Due date reminder",
  overdue: "Overdue notice",
  hold_ready: "Hold ready for pickup",
};

type Status = keyof typeof labels;
type DeliveryRow = {
  id: number; kind: EmailKind; status: Status; event_date: string; attempts: number;
  available_at: number; finished_at: number | null; outcome: string | null;
};

const localTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kathmandu", dateStyle: "medium", timeStyle: "short",
});

const notificationsPath = circulationPath + "/notifications";

function outcomeLabel(code: string | null) {
  if (!code) return null;
  const meanings: Record<string, string> = {
    invalid_address: "Email address is invalid",
    no_longer_applicable: "Loan, pickup, or recipient changed",
    attempts_exhausted: "Retry limit reached",
    smtp_auth: "SMTP authentication failed",
    smtp_tls: "TLS negotiation failed",
    smtp_recipient: "Recipient rejected",
    smtp_connection: "SMTP connection failed",
  };
  return meanings[code] ?? (/^smtp_[45]\d{2}$/.test(code) ? "SMTP " + code.slice(5) : null);
}

async function NotificationContent({ searchParams }: PageProps<"/workspace/library/notifications">) {
  const viewer = await requirePermission("library:manage");
  const { view, page } = await searchParams;
  const failed = view === "failed";
  const pageNumber = typeof page === "string" && /^[1-9]\d{0,3}$/.test(page) ? Number(page) : 1;
  const { database } = getAuthServices();
  const counts = database.prepare("SELECT status, COUNT(*) AS total FROM notification_email GROUP BY status")
    .all() as { status: Status; total: number }[];
  const rows = database.prepare(`
    SELECT id, kind, status, event_date, attempts, available_at, finished_at, outcome
    FROM notification_email ${failed ? "WHERE status = 'failed'" : ""}
    ORDER BY id DESC LIMIT 26 OFFSET ?
  `).all((pageNumber - 1) * 25) as DeliveryRow[];

  function pageUrl(number: number) {
    const params = new URLSearchParams();
    if (failed) params.set("view", "failed");
    if (number > 1) params.set("page", String(number));
    return notificationsPath + (params.size ? "?" + params : "");
  }

  return (
    <WorkspaceShell viewer={viewer} active="library">
      <header className="catalog-title">
        <Link prefetch={false} className="catalog-link" href={circulationPath}>Back to library operations</Link>
        <h1>Email notifications</h1>
      </header>
      <section className="card catalog-surface" aria-label="Email status totals">
        <dl className="account-details">
          {(Object.entries(labels) as [Status, string][]).map(([status, label]) => (
            <div key={status}><dt>{label}</dt><dd>{counts.find((row) => row.status === status)?.total ?? 0}</dd></div>
          ))}
        </dl>
      </section>
      <nav className="circulation-modes" aria-label="Email status">
        <Link prefetch={false} href={notificationsPath} aria-current={!failed ? "page" : undefined}>All emails</Link>
        <Link prefetch={false} href={notificationsPath + "?view=failed"} aria-current={failed ? "page" : undefined}>Failed</Link>
      </nav>
      <section className="card catalog-surface" aria-label="Email delivery history">
        {rows.length ? (
          <ul className="member-loan-list fine-loan-list">
            {rows.slice(0, 25).map((row) => {
              const retry = row.status === "queued" && row.attempts > 0;
              const detail = outcomeLabel(row.outcome);
              return (
                <li key={row.id}>
                  <div><strong>{kindLabels[row.kind]}</strong><span>{row.kind === "hold_ready" ? "Pickup by " : "Due "}{row.event_date}</span></div>
                  <div><strong>{retry ? "Retry scheduled" : labels[row.status]}</strong>{detail && <span>{detail}</span>}</div>
                  <span>{row.attempts} attempt{row.attempts === 1 ? "" : "s"}</span>
                  {row.finished_at !== null || retry
                    ? <time dateTime={new Date(row.finished_at ?? row.available_at).toISOString()}>
                        {localTime.format(row.finished_at ?? row.available_at)}
                      </time> : <span>Awaiting worker</span>}
                </li>
              );
            })}
          </ul>
        ) : <p>{failed ? "No failed emails." : "No emails queued yet."}</p>}
      </section>
      {(pageNumber > 1 || rows.length > 25) && (
        <nav className="catalog-pagination" aria-label="Email pages">
          {pageNumber > 1 && <Link prefetch={false} className="button button-secondary" href={pageUrl(pageNumber - 1)}>Previous</Link>}
          <span>Page {pageNumber}</span>
          {rows.length > 25 && pageNumber < 9999 &&
            <Link prefetch={false} className="button button-secondary" href={pageUrl(pageNumber + 1)}>Next</Link>}
        </nav>
      )}
    </WorkspaceShell>
  );
}

export default function NotificationsPage(props: PageProps<"/workspace/library/notifications">) {
  return <Suspense fallback={null}><NotificationContent {...props} /></Suspense>;
}
