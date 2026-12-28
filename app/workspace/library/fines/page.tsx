import Link from "next/link";
import { Suspense } from "react";
import { currentCollegeDate } from "@/lib/circulation/date";
import { calculateFine, formatFine, overdueFinesPath } from "@/lib/circulation/policy";
import { fineLoans } from "@/lib/circulation/store";
import { circulationPath } from "@/lib/circulation/types";
import { requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../../shell";

export const metadata = { title: "Overdue fines" };

async function FinesContent({ searchParams }: PageProps<"/workspace/library/fines">) {
  const viewer = await requirePermission("library:manage");
  const { view, page } = await searchParams;
  const assessed = view === "assessed";
  const pageNumber = typeof page === "string" && /^[1-9]\d{0,3}$/.test(page) ? Number(page) : 1;
  const today = currentCollegeDate();
  const rows = fineLoans(today, assessed, (pageNumber - 1) * 25);

  function pageUrl(target: number) {
    const params = new URLSearchParams();
    if (assessed) params.set("view", "assessed");
    if (target > 1) params.set("page", String(target));
    return overdueFinesPath + (params.size ? "?" + params : "");
  }

  return (
    <WorkspaceShell viewer={viewer} active="library">
      <header className="catalog-title">
        <Link prefetch={false} className="catalog-link" href={circulationPath}>Back to library operations</Link>
        <h1>Overdue fines</h1>
      </header>
      <nav className="circulation-modes" aria-label="Fine views">
        <Link href={overdueFinesPath} prefetch={false} aria-current={!assessed ? "page" : undefined}>Open overdues</Link>
        <Link href={overdueFinesPath + "?view=assessed"} prefetch={false} aria-current={assessed ? "page" : undefined}>Assessed fines</Link>
      </nav>
      <section className="card catalog-surface" aria-label={assessed ? "Assessed fines" : "Open overdues"}>
        {rows.length === 0 ? <p>{assessed ? "No assessed fines found." : "No overdue loans found."}</p> : (
          <ul className="member-loan-list fine-loan-list">
            {rows.slice(0, 25).map((row) => {
              const asOf = row.returned_at === null ? today : currentCollegeDate(row.returned_at);
              const fine = calculateFine(row.due_on, asOf, row.grace_days, row.daily_fine_minor);
              return (
                <li key={row.id}>
                  <div><strong>{row.title}</strong><span>{row.accession}</span></div>
                  <div><strong>{row.borrower}</strong>{row.member_number && <span>{row.member_number}</span>}</div>
                  <div><span>Due <time dateTime={row.due_on}>{row.due_on}</time></span>
                    <span>{assessed ? "Returned " + asOf : fine.overdueDays + " day" + (fine.overdueDays === 1 ? "" : "s") + " overdue"}</span></div>
                  <div><strong>{formatFine(assessed ? row.fine_assessed_minor ?? 0 : fine.fineMinor)}</strong>
                    {assessed ? (
                      <>
                        <span>Remaining {formatFine(row.remaining_minor)}</span>
                        <Link className="catalog-link" prefetch={false} href={overdueFinesPath + "/" + row.id}
                          aria-label={"View fine for " + row.accession}>View fine</Link>
                      </>
                    ) : <span>{fine.chargeableDays} chargeable day{fine.chargeableDays === 1 ? "" : "s"}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {(pageNumber > 1 || rows.length > 25) && (
        <nav className="catalog-pagination" aria-label="Fine pages">
          {pageNumber > 1 && <Link prefetch={false} className="button button-secondary" href={pageUrl(pageNumber - 1)}>Previous</Link>}
          <span>Page {pageNumber}</span>
          {rows.length > 25 && pageNumber < 9999 &&
            <Link prefetch={false} className="button button-secondary" href={pageUrl(pageNumber + 1)}>Next</Link>}
        </nav>
      )}
    </WorkspaceShell>
  );
}

export default function FinesPage(props: PageProps<"/workspace/library/fines">) {
  return <Suspense fallback={null}><FinesContent {...props} /></Suspense>;
}
