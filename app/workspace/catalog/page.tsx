import Link from "next/link";
import { Suspense } from "react";
import { listCatalog, listDepartments, maxCatalogPage } from "@/lib/catalog/store";
import { catalogPath } from "@/lib/catalog/types";
import { myRequestsPath } from "@/lib/circulation/request-types";
import { hasPermission } from "@/lib/permissions";
import { requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../shell";
import { RequestForm } from "../request-form";

export const metadata = { title: "Catalog" };

async function CatalogContent({ searchParams }: PageProps<"/workspace/catalog">) {
  const viewer = await requirePermission("catalog:read");
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";
  const departments = listDepartments();
  const department = departments.find(({ id }) => String(id) === params.department)?.id ?? null;
  const page = typeof params.page === "string" && /^\d{1,4}$/.test(params.page)
    ? Math.max(1, Math.min(Number(params.page), maxCatalogPage)) : 1;
  const { books, next } = listCatalog(query, department, page);
  const manager = hasPermission(viewer.role, "library:manage");
  const borrower = viewer.role === "student" || viewer.role === "teacher";

  function pageUrl(number: number) {
    const search = new URLSearchParams();
    if (query) search.set("q", query);
    if (department !== null) search.set("department", String(department));
    if (number > 1) search.set("page", String(number));
    return catalogPath + (search.size ? "?" + search : "");
  }

  return (
    <WorkspaceShell viewer={viewer} active="catalog">
      <div className="catalog-heading">
        <h1>Catalog</h1>
        {manager && (
          <div className="catalog-actions">
            <Link className="button button-secondary" prefetch={false} href={catalogPath + "/departments"}>Departments</Link>
            <Link className="button button-secondary" prefetch={false} href={catalogPath + "/import"}>Bulk import</Link>
            <Link className="button button-secondary" prefetch={false} href={catalogPath + "/stock-checks"}>Stock checks</Link>
            <Link className="button button-primary" prefetch={false} href={catalogPath + "/intake"}>Add book</Link>
          </div>
        )}
        {borrower && <Link className="button button-secondary request-link" prefetch={false} href={myRequestsPath}>My requests</Link>}
      </div>
      {manager && params.saved === "1" && <p className="catalog-notice" role="status">Intake saved.</p>}
      <form action={catalogPath} className="card catalog-surface catalog-search" key={pageUrl(1)}>
        <label className="field">
          <span>Search books</span>
          <input type="search" name="q" defaultValue={query} maxLength={120} placeholder="Title, author, publisher or ISBN" />
        </label>
        <div className="field">
          <label htmlFor="catalog-department">Department</label>
          <select id="catalog-department" name="department" defaultValue={String(department ?? "")}>
            <option value="">All departments</option>
            {departments.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
        <button className="button button-secondary">Search</button>
      </form>
      {books.length > 0 ? (
        <div className="card catalog-surface catalog-results">
          <table className="catalog-table">
            <caption className="catalog-visually-hidden">Catalog search results</caption>
            <thead><tr><th scope="col">Book</th><th scope="col">Departments</th><th scope="col">Availability</th>{(manager || borrower) && <th scope="col">Actions</th>}</tr></thead>
            <tbody>{books.map((book) => (
              <tr key={book.id}>
                <td>
                  <strong>{book.title}</strong>
                  <span>{[book.author, book.editionLabel, book.publicationYear].filter(Boolean).join(" · ")}</span>
                  {(book.publisher || book.isbn) && <span>{[book.publisher, book.isbn && "ISBN " + book.isbn].filter(Boolean).join(" · ")}</span>}
                </td>
                <td><span className="catalog-mobile-label">Departments</span>{book.departments.join(", ") || "Unassigned"}</td>
                <td>
                  <span className="catalog-mobile-label">Availability</span>
                  <span className="availability" data-available={book.available > 0}>{book.available} of {book.total} available</span>
                </td>
                {manager && <td><div className="catalog-record-actions">
                  <Link className="catalog-link" prefetch={false} href={catalogPath + "/manage/" + book.id} aria-label={"Manage " + book.title}>Manage</Link>
                  <Link className="catalog-link" prefetch={false} href={catalogPath + "/intake?edition=" + book.id} aria-label={"Add copies of " + book.title}>Add copies</Link>
                </div></td>}
                {borrower && <td>{book.total > 0 && <RequestForm action="hold" id={book.id} label="Request hold" />}</td>}
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <div className="card catalog-surface">
          <h2>{query || department !== null || page > 1 ? "No books found" : "The catalog is empty"}</h2>
          {(query || department !== null) && <Link className="catalog-link" prefetch={false} href={catalogPath}>Clear filters</Link>}
          {manager && !query && department === null && page === 1 &&
            <p>Add a book to record its first physical copy.</p>}
        </div>
      )}
      {(page > 1 || next) && (
        <nav className="catalog-pagination" aria-label="Catalog pages">
          {page > 1 && <Link prefetch={false} className="button button-secondary" href={pageUrl(page - 1)}>Previous</Link>}
          <span>Page {page}</span>
          {next && <Link prefetch={false} className="button button-secondary" href={pageUrl(page + 1)}>Next</Link>}
        </nav>
      )}
    </WorkspaceShell>
  );
}

export default function CatalogPage(props: PageProps<"/workspace/catalog">) {
  return <Suspense fallback={null}><CatalogContent {...props} /></Suspense>;
}
