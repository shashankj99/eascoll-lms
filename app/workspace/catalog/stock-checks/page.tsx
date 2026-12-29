import Link from "next/link";
import { Suspense } from "react";
import { listDepartments } from "@/lib/catalog/store";
import { stockChecks } from "@/lib/catalog/stock-store";
import { catalogPath } from "@/lib/catalog/types";
import { currentCollegeDate } from "@/lib/circulation/date";
import { requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../../shell";
import { StartCheckForm } from "./check-forms";

export const metadata = { title: "Stock checks" };

async function Content({ searchParams }: PageProps<"/workspace/catalog/stock-checks">) {
  const viewer = await requirePermission("library:manage");
  const { page } = await searchParams;
  const current = typeof page === "string" && /^[1-9]\d{0,3}$/.test(page) ? Number(page) : 1;
  const checks = stockChecks((current - 1) * 25);
  const path = catalogPath + "/stock-checks";
  return (
    <WorkspaceShell viewer={viewer} active="catalog">
      <header className="catalog-title">
        <Link prefetch={false} className="catalog-link" href={catalogPath}>Back to catalog</Link>
        <h1>Stock checks</h1>
        <p>Count copies by accession against the shelf inventory saved when the check starts.</p>
      </header>
      {!checks.some((check) => check.closed_at === null) && current === 1 && <StartCheckForm departments={listDepartments()} />}
      <section className="card catalog-surface" aria-label="Stock check history">
        {checks.length ? <ul className="member-loan-list">
          {checks.slice(0, 25).map((check) => (
            <li key={check.id}>
              <Link prefetch={false} className="catalog-link" href={path + "/" + check.id}>{check.scope_name}</Link>
              <span>{currentCollegeDate(check.started_at)}</span><span>{check.closed_at === null ? "In progress" : "Finished"}</span>
            </li>
          ))}
        </ul> : <p>No stock checks on this page.</p>}
      </section>
      {(current > 1 || checks.length > 25) && <nav className="catalog-pagination" aria-label="Stock check pages">
        {current > 1 && <Link prefetch={false} className="button button-secondary" href={path + "?page=" + (current - 1)}>Previous</Link>}
        <span>Page {current}</span>
        {checks.length > 25 && current < 9999 &&
          <Link prefetch={false} className="button button-secondary" href={path + "?page=" + (current + 1)}>Next</Link>}
      </nav>}
    </WorkspaceShell>
  );
}

export default function StockChecksPage(props: PageProps<"/workspace/catalog/stock-checks">) {
  return <Suspense fallback={null}><Content {...props} /></Suspense>;
}
