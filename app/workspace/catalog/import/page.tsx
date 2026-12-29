import Link from "next/link";
import { Suspense } from "react";
import { importColumns } from "@/lib/catalog/bulk-import";
import { catalogPath } from "@/lib/catalog/types";
import { requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../../shell";
import { ImportForm } from "./import-form";

export const metadata = { title: "Bulk import books" };

async function Content() {
  const viewer = await requirePermission("library:manage");
  const template = "data:text/csv;charset=utf-8," + encodeURIComponent(importColumns.join(",") + "\r\n");
  return (
    <WorkspaceShell viewer={viewer} active="catalog">
      <header className="catalog-title">
        <Link prefetch={false} className="catalog-link" href={catalogPath}>Back to catalog</Link>
        <h1>Bulk import books</h1>
        <p>Use one row per physical copy. Each row needs a title, accession, and shelf. Separate department names with a vertical bar (|).</p>
      </header>
      <div className="catalog-actions"><a className="button button-secondary" href={template} download="catalog-import.csv">Download CSV template</a></div>
      <ImportForm />
    </WorkspaceShell>
  );
}

export default function ImportPage() {
  return <Suspense fallback={null}><Content /></Suspense>;
}
