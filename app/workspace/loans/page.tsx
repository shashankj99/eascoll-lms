import { Suspense } from "react";
import { currentCollegeDate } from "@/lib/circulation/date";
import { borrowerFineBalance } from "@/lib/circulation/fine-store";
import { calculateFine, formatFine } from "@/lib/circulation/policy";
import { memberLoans } from "@/lib/circulation/store";
import { requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../shell";

export const metadata = { title: "My loans" };

function LoanList({ loans, closed, today }: { loans: ReturnType<typeof memberLoans>; closed: boolean; today: string }) {
  const id = closed ? "returned-loans" : "current-loans";
  return (
    <section className="card catalog-surface" aria-labelledby={id}>
      <h2 id={id}>{closed ? "Recent returns" : "Current loans"}</h2>
      {loans.length === 0 ? <p>{closed ? "No returned books yet." : "No books checked out."}</p> : (
        <ul className="member-loan-list">
          {loans.slice(0, 50).map((loan) => {
            const fine = closed ? loan.fine_assessed_minor ?? 0
              : calculateFine(loan.due_on, today, loan.grace_days, loan.daily_fine_minor).fineMinor;
            return (
              <li key={loan.id}>
                <strong>{loan.title}</strong>
                <span>{loan.accession}</span>
                <div className="member-loan-terms">
                  <span>Due <time dateTime={loan.due_on}>{loan.due_on}</time></span>
                  {fine > 0 && <span className="member-fine">{closed ? "Assessed fine " : "Accrued fine "}{formatFine(fine)}</span>}
                  {closed && fine > 0 && <span>Remaining {formatFine(loan.remaining_minor)}</span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {loans.length > 50 && <p>Showing the 50 most recent {closed ? "returns" : "loans"}.</p>}
    </section>
  );
}

async function LoansContent() {
  const viewer = await requirePermission("loans:own");
  const today = currentCollegeDate();
  return (
    <WorkspaceShell viewer={viewer} active="loans">
      <h1>My loans</h1>
      <section className="card" aria-labelledby="fine-balance-heading">
        <h2 id="fine-balance-heading">Remaining fine balance</h2>
        <p className="member-fine">{formatFine(borrowerFineBalance(viewer.id))}</p>
      </section>
      <LoanList loans={memberLoans(viewer.id, false)} closed={false} today={today} />
      <LoanList loans={memberLoans(viewer.id, true)} closed today={today} />
    </WorkspaceShell>
  );
}

export default function LoansPage() {
  return <Suspense fallback={null}><LoansContent /></Suspense>;
}
