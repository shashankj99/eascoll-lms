import Link from "next/link";
import { Suspense } from "react";
import { listMembers } from "@/lib/circulation/members";
import { circulationPath } from "@/lib/circulation/types";
import { roleLabels } from "@/lib/permissions";
import { requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../../shell";
import { MemberForm } from "./member-form";

export const metadata = { title: "Borrowers" };

async function Members() {
  const viewer = await requirePermission("library:manage");
  const members = listMembers();
  return (
    <WorkspaceShell viewer={viewer} active="library">
      <header className="catalog-title">
        <Link className="catalog-link" prefetch={false} href={circulationPath}>Back to library operations</Link>
        <h1>Borrowers</h1>
      </header>
      <MemberForm />
      <section className="card catalog-surface" aria-labelledby="registered-borrowers">
        <h2 id="registered-borrowers">Library borrowers</h2>
        {members.length ? (
          <ul className="member-loan-list">
            {members.slice(0, 50).map((member) => (
              <li key={member.id}>
                <strong>{member.name}</strong><span>{member.member_number ?? "Number needed"}</span><span>{roleLabels[member.role]}</span>
              </li>
            ))}
          </ul>
        ) : <p>No library borrowers yet.</p>}
        {members.length > 50 && <p>Showing the first 50 borrowers.</p>}
      </section>
    </WorkspaceShell>
  );
}

export default function MembersPage() {
  return <Suspense fallback={null}><Members /></Suspense>;
}
