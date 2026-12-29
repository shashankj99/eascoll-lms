import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { stockCheck, stockResults, type StockView } from "@/lib/catalog/stock-store";
import { catalogPath } from "@/lib/catalog/types";
import { requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../../../shell";
import { CountForm, FinishCheckForm } from "../check-forms";

export const metadata = { title: "Stock check" };

async function Content({ params, searchParams }: PageProps<"/workspace/catalog/stock-checks/[checkId]">) {
  const viewer = await requirePermission("library:manage");
  const { checkId } = await params;
  if (!/^[1-9]\d{0,15}$/.test(checkId) || !Number.isSafeInteger(Number(checkId))) notFound();
  const check = stockCheck(Number(checkId));
  if (!check) notFound();
  const { view, page } = await searchParams;
  const current = typeof page === "string" && /^[1-9]\d{0,3}$/.test(page) ? Number(page) : 1;
  const active: StockView = view === "counted" || view === "unexpected" ? view : "uncounted";
  const open = check.closed_at === null;
  const labels = { uncounted: open ? "Uncounted" : "Missing", counted: "Counted", unexpected: "Unexpected" };
  const { items, totals } = stockResults(check.id, active, (current - 1) * 40);
  const path = catalogPath + "/stock-checks/" + check.id;

  return (
    <WorkspaceShell viewer={viewer} active="catalog">
      <header className="catalog-title">
        <Link prefetch={false} className="catalog-link" href={catalogPath + "/stock-checks"}>Back to stock checks</Link>
        <h1>{check.scope_name}</h1>
        <p>{open ? "Stock check in progress" : "Stock check finished"}</p>
      </header>
      <section aria-label="Stock check totals" className="card catalog-surface">
        <dl className="account-details">
          <div><dt>Expected</dt><dd>{totals.expected}</dd></div>
          {(Object.keys(labels) as StockView[]).map((key) => <div key={key}><dt>{labels[key]}</dt><dd>{totals[key]}</dd></div>)}
        </dl>
      </section>
      {open && <CountForm id={check.id} />}
      <nav className="circulation-modes report-tabs" aria-label="Stock results">
        {(Object.keys(labels) as StockView[]).map((key) =>
          <Link key={key} prefetch={false} href={path + "?view=" + key} aria-current={key === active ? "page" : undefined}>{labels[key]}</Link>,
        )}
      </nav>
      <section className="card catalog-surface" aria-label={labels[active] + " copies"}>
        {items.length ? <ul className="member-loan-list">
          {items.slice(0, 40).map((item) =>
            <li key={item.accession}><strong>{item.title ?? "Unknown copy"}</strong><span>{item.accession}</span><span>{item.shelf}</span></li>,
          )}
        </ul> : <p>No copies on this page.</p>}
      </section>
      {(current > 1 || items.length > 40) && <nav className="catalog-pagination" aria-label="Stock result pages">
        {current > 1 && <Link prefetch={false} className="button button-secondary" href={path + "?view=" + active + "&page=" + (current - 1)}>Previous</Link>}
        <span>Page {current}</span>
        {items.length > 40 && current < 9999 &&
          <Link prefetch={false} className="button button-secondary" href={path + "?view=" + active + "&page=" + (current + 1)}>Next</Link>}
      </nav>}
      {open && <FinishCheckForm id={check.id} />}
    </WorkspaceShell>
  );
}

export default function StockCheckPage(props: PageProps<"/workspace/catalog/stock-checks/[checkId]">) {
  return <Suspense fallback={null}><Content {...props} /></Suspense>;
}
