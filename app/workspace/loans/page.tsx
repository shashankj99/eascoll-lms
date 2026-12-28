import { Suspense } from "react";
import { memberLoans } from "@/lib/circulation/store";
import { requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../shell";

export const metadata = { title: "My loans" };

function LoanList({ loans, closed }: { loans: ReturnType<typeof memberLoans>; closed: boolean }) {
  const id = closed ? "returned-loans" : "current-loans";
  return (
    <section className="card catalog-surface" aria-labelledby={id}>
      <h2 id={id}>{closed ? "Recent returns" : "Current loans"}</h2>
      {loans.length === 0 ? <p>{closed ? "No returned books yet." : "No books checked out."}</p> : (
        <ul className="member-loan-list">
          {loans.slice(0, 50).map((loan) => (
            <li key={loan.id}>
              <strong>{loan.title}</strong>
              <span>{loan.accession}</span>
              <span>Due <time dateTime={loan.due_on}>{loan.due_on}</time></span>
            </li>
          ))}
        </ul>
      )}
      {loans.length > 50 && <p>Showing the 50 most recent {closed ? "returns" : "loans"}.</p>}
    </section>
  );
}

async function LoansContent() {
  const viewer = await requirePermission("loans:own");
  return (
    <WorkspaceShell viewer={viewer} active="loans">
      <h1>My loans</h1>
      <LoanList loans={memberLoans(viewer.id, false)} closed={false} />
      <LoanList loans={memberLoans(viewer.id, true)} closed />
    </WorkspaceShell>
  );
}

export default function LoansPage() {
  return <Suspense fallback={null}><LoansContent /></Suspense>;
}
