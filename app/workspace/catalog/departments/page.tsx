import Link from "next/link";
import { Suspense } from "react";
import { listDepartments } from "@/lib/catalog/store";
import { catalogPath } from "@/lib/catalog/types";
import { requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../../shell";
import { DepartmentForm } from "./department-form";

export const metadata = { title: "Departments" };

async function DepartmentContent() {
  const viewer = await requirePermission("library:manage");
  const departments = listDepartments();
  return (
    <WorkspaceShell viewer={viewer} active="catalog">
      <header className="catalog-title">
        <Link className="catalog-link" prefetch={false} href={catalogPath}>Back to catalog</Link>
        <h1>Departments</h1>
      </header>
      <DepartmentForm />
      <section className="card" aria-labelledby="department-list">
        <h2 id="department-list">College departments</h2>
        {departments.length ? (
          <ul className="department-list">{departments.map(({ id, name }) => <li key={id}>{name}</li>)}</ul>
        ) : <p>No departments added yet.</p>}
      </section>
    </WorkspaceShell>
  );
}

export default function DepartmentPage() {
  return <Suspense fallback={null}><DepartmentContent /></Suspense>;
}
