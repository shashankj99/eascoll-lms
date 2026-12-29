import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { copiesForEdition, editionForEdit } from "@/lib/catalog/inventory-store";
import { inventoryStates } from "@/lib/catalog/inventory-types";
import { listDepartments } from "@/lib/catalog/store";
import { catalogPath } from "@/lib/catalog/types";
import { requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../../../shell";
import { CopyStateForm } from "./copy-state-form";
import { EditForm } from "./edit-form";

export const metadata = { title: "Manage book" };

async function Content({ params, searchParams }: PageProps<"/workspace/catalog/manage/[editionId]">) {
  const viewer = await requirePermission("library:manage");
  const { editionId } = await params;
  if (!/^[1-9]\d{0,15}$/.test(editionId) || !Number.isSafeInteger(Number(editionId))) notFound();
  const edition = editionForEdit(Number(editionId));
  if (!edition) notFound();
  const query = await searchParams;
  const page = typeof query.page === "string" && /^[1-9]\d{0,3}$/.test(query.page) ? Number(query.page) : 1;
  const copies = copiesForEdition(edition.id, (page - 1) * 25);
  const path = catalogPath + "/manage/" + edition.id;

  return (
    <WorkspaceShell viewer={viewer} active="catalog">
      <header className="catalog-title">
        <Link className="catalog-link" prefetch={false} href={catalogPath}>Back to catalog</Link>
        <h1>{edition.title}</h1>
      </header>
      {query.saved === "1" && <p className="catalog-notice" role="status">Edition saved.</p>}
      {query.copySaved === "1" && <p className="catalog-notice" role="status">Copy status saved.</p>}
      <EditForm key={edition.revision} edition={edition} departments={listDepartments()} />
      <section className="card catalog-surface" aria-labelledby="manage-copies">
        <div className="catalog-heading">
          <h2 id="manage-copies">Physical copies</h2>
          <div className="catalog-actions"><Link className="button button-secondary" prefetch={false}
            href={catalogPath + "/intake?edition=" + edition.id}>Add copies</Link></div>
        </div>
        {copies.length === 0 && <p>No copies on this page.</p>}
        <ul className="member-loan-list inventory-copy-list">
          {copies.slice(0, 25).map((copy) => (
            <li key={copy.id}>
              <div><strong>{copy.accession}</strong><span>Shelf {copy.shelf} · {copy.condition}</span></div>
              <div><span>{copy.reserved ? "Reserved for pickup" : inventoryStates[copy.state]}</span>
                {copy.last_reason && <span>Last status change · {copy.last_reason}</span>}</div>
              {!copy.reserved && copy.state !== "on_loan" &&
                <CopyStateForm key={copy.state} editionId={edition.id} copyId={copy.id} state={copy.state} page={page} />}
            </li>
          ))}
        </ul>
        {(page > 1 || copies.length > 25) && (
          <nav className="catalog-pagination" aria-label="Copy pages">
            {page > 1 && <Link className="button button-secondary" prefetch={false} href={path + "?page=" + (page - 1)}>Previous</Link>}
            <span>Page {page}</span>
            {copies.length > 25 && page < 9999 &&
              <Link className="button button-secondary" prefetch={false} href={path + "?page=" + (page + 1)}>Next</Link>}
          </nav>
        )}
      </section>
    </WorkspaceShell>
  );
}

export default function ManageEdition(props: PageProps<"/workspace/catalog/manage/[editionId]">) {
  return <Suspense fallback={null}><Content {...props} /></Suspense>;
}
