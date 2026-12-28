import { Suspense } from "react";
import { roleLabels } from "@/lib/permissions";
import { requireViewer } from "@/lib/session";
import { WorkspaceShell } from "./shell";

export const metadata = { title: "Overview" };

async function Overview() {
  const viewer = await requireViewer();
  return (
    <WorkspaceShell viewer={viewer}>
      <h1>Overview</h1>
      <section className="card" aria-labelledby="account-heading">
        <h2 id="account-heading">Your library account</h2>
        <dl className="account-details">
          <div><dt>Name</dt><dd>{viewer.name}</dd></div>
          <div><dt>Email</dt><dd>{viewer.email}</dd></div>
          <div><dt>Role</dt><dd>{roleLabels[viewer.role]}</dd></div>
        </dl>
      </section>
    </WorkspaceShell>
  );
}

export default function WorkspacePage() {
  return <Suspense fallback={null}><Overview /></Suspense>;
}
