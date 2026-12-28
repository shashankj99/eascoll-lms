import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { fineLoanId } from "@/lib/circulation/fine-ledger";
import { findFine, fineEntries } from "@/lib/circulation/fine-store";
import { formatFine, overdueFinesPath } from "@/lib/circulation/policy";
import { requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../../../shell";
import { FineEntryForm } from "./fine-entry-form";

export const metadata = { title: "Fine details" };

const enteredAt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kathmandu", dateStyle: "medium", timeStyle: "short",
});

async function FineContent({ params, searchParams }: PageProps<"/workspace/library/fines/[loanId]">) {
  const viewer = await requirePermission("library:manage");
  const loanId = fineLoanId((await params).loanId);
  if (!loanId) notFound();
  const fine = findFine(loanId);
  if (!fine) notFound();

  const { page } = await searchParams;
  const pageNumber = typeof page === "string" && /^[1-9]\d{0,3}$/.test(page) ? Number(page) : 1;
  const entries = fineEntries(loanId, (pageNumber - 1) * 25);
  const detailPath = overdueFinesPath + "/" + loanId;
  return (
    <WorkspaceShell viewer={viewer} active="library">
      <header className="catalog-title">
        <Link className="catalog-link" prefetch={false} href={overdueFinesPath + "?view=assessed"}>Back to assessed fines</Link>
        <h1>Fine details</h1>
        <p>{fine.title} · {fine.accession}</p>
        <p>{fine.borrower}{fine.member_number ? " · " + fine.member_number : ""}</p>
      </header>

      <section className="card catalog-surface" aria-label="Fine balance">
        <dl className="account-details">
          <div><dt>Assessed</dt><dd>{formatFine(fine.assessed_minor)}</dd></div>
          <div><dt>Paid</dt><dd>{formatFine(fine.paid_minor)}</dd></div>
          <div><dt>Waived</dt><dd>{formatFine(fine.waived_minor)}</dd></div>
          <div><dt>Remaining</dt><dd>{formatFine(fine.remaining_minor)}</dd></div>
        </dl>
      </section>

      {fine.remaining_minor > 0 ? (
        <div className="fine-entry-grid">
          <FineEntryForm kind="payment" loanId={loanId} remainingMinor={fine.remaining_minor} initialRequestId={randomUUID()} />
          <FineEntryForm kind="waiver" loanId={loanId} remainingMinor={fine.remaining_minor} initialRequestId={randomUUID()} />
        </div>
      ) : <p className="catalog-notice" role="status">Fine settled.</p>}

      <section className="card catalog-surface" aria-labelledby="fine-entries">
        <h2 id="fine-entries">Payment and waiver history</h2>
        {entries.length ? (
          <ul className="member-loan-list fine-history-list">
            {entries.slice(0, 25).map((entry) => (
              <li key={entry.id}>
                <div><strong>{entry.kind === "payment" ? "Payment" : "Waiver"}</strong><span>{formatFine(entry.amount_minor)}</span></div>
                <div><strong>{entry.recorded_by_name}</strong>
                  <time dateTime={new Date(entry.recorded_at).toISOString()}>{enteredAt.format(entry.recorded_at)}</time></div>
                {entry.reason && <p>{entry.reason}</p>}
              </li>
            ))}
          </ul>
        ) : <p>{pageNumber === 1 ? "No payments or waivers recorded." : "No entries on this page."}</p>}
      </section>
      {(pageNumber > 1 || entries.length > 25) && (
        <nav className="catalog-pagination" aria-label="Fine history pages">
          {pageNumber > 1 && <Link prefetch={false} className="button button-secondary" href={detailPath + "?page=" + (pageNumber - 1)}>Previous</Link>}
          <span>Page {pageNumber}</span>
          {entries.length > 25 && pageNumber < 9999 &&
            <Link prefetch={false} className="button button-secondary" href={detailPath + "?page=" + (pageNumber + 1)}>Next</Link>}
        </nav>
      )}
    </WorkspaceShell>
  );
}

export default function FinePage(props: PageProps<"/workspace/library/fines/[loanId]">) {
  return <Suspense fallback={null}><FineContent {...props} /></Suspense>;
}
