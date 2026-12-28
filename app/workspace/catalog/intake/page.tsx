import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { findEdition, listDepartments } from "@/lib/catalog/store";
import { catalogPath } from "@/lib/catalog/types";
import { requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../../shell";
import { IntakeForm } from "./intake-form";

export const metadata = { title: "Book intake" };

async function IntakeContent({ searchParams }: PageProps<"/workspace/catalog/intake">) {
  const viewer = await requirePermission("library:manage");
  const { edition } = await searchParams;
  const number = typeof edition === "string" && /^[1-9]\d{0,15}$/.test(edition) ? Number(edition) : 0;
  const existing = Number.isSafeInteger(number) && number > 0 ? findEdition({ id: number }) : null;
  if (edition !== undefined && !existing) notFound();

  return (
    <WorkspaceShell viewer={viewer} active="catalog">
      <header className="catalog-title">
        <Link prefetch={false} className="catalog-link" href={catalogPath}>Back to catalog</Link>
        <h1>{existing ? "Add copies" : "Add book"}</h1>
      </header>
      <IntakeForm key={existing?.id ?? "new"} departments={existing ? [] : listDepartments()} initialEdition={existing} />
    </WorkspaceShell>
  );
}

export default function IntakePage(props: PageProps<"/workspace/catalog/intake">) {
  return <Suspense fallback={null}><IntakeContent {...props} /></Suspense>;
}
