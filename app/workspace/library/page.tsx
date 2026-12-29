import Link from "next/link";
import { Suspense } from "react";
import { catalogPath } from "@/lib/catalog/types";
import { loanSettingsPath, overdueFinesPath } from "@/lib/circulation/policy";
import { staffRequestsPath } from "@/lib/circulation/request-types";
import { circulationPath } from "@/lib/circulation/types";
import { reportsPath } from "@/lib/reports/filters";
import { requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../shell";
import { CirculationForm } from "./circulation-form";

export const metadata = { title: "Library operations" };

async function LibraryContent({ searchParams }: PageProps<"/workspace/library">) {
  const viewer = await requirePermission("library:manage");
  const { mode } = await searchParams;
  const active = mode === "return" ? "return" : "checkout";

  return (
    <WorkspaceShell viewer={viewer} active="library">
      <header className="catalog-heading">
        <h1>Library operations</h1>
        <div className="catalog-actions">
          <Link prefetch={false} href={reportsPath} className="button button-secondary">Reports</Link>
          <Link prefetch={false} href={staffRequestsPath} className="button button-secondary">Requests</Link>
          <Link prefetch={false} href={circulationPath + "/notifications"} className="button button-secondary">Email notifications</Link>
          <Link prefetch={false} href={circulationPath + "/members"} className="button button-secondary">Borrowers</Link>
          <Link prefetch={false} href={loanSettingsPath} className="button button-secondary">Loan settings</Link>
          <Link prefetch={false} href={overdueFinesPath} className="button button-secondary">Overdue fines</Link>
          <Link prefetch={false} href={catalogPath} className="button button-secondary">Open catalog</Link>
        </div>
      </header>
      <nav className="circulation-modes" aria-label="Circulation">
        <Link href={circulationPath} prefetch={false} aria-current={active === "checkout" ? "page" : undefined}>Checkout</Link>
        <Link href={circulationPath + "?mode=return"} prefetch={false} aria-current={active === "return" ? "page" : undefined}>Return</Link>
      </nav>
      <CirculationForm key={active} mode={active} />
    </WorkspaceShell>
  );
}

export default function LibraryPage(props: PageProps<"/workspace/library">) {
  return <Suspense fallback={null}><LibraryContent {...props} /></Suspense>;
}
