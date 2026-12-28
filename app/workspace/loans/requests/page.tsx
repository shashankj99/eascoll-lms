import Link from "next/link";
import { Suspense } from "react";
import { myLoansPath } from "@/lib/circulation/types";
import { requirePermission } from "@/lib/session";
import { RequestList } from "../../request-list";
import { WorkspaceShell } from "../../shell";

export const metadata = { title: "My requests" };

async function RequestsContent({ searchParams }: PageProps<"/workspace/loans/requests">) {
  const viewer = await requirePermission("loans:own");
  return (
    <WorkspaceShell viewer={viewer} active="loans">
      <header className="catalog-title">
        <Link prefetch={false} className="catalog-link" href={myLoansPath}>Back to my loans</Link>
        <h1>My requests</h1>
      </header>
      <RequestList params={await searchParams} userId={viewer.id} />
    </WorkspaceShell>
  );
}

export default function RequestsPage(props: PageProps<"/workspace/loans/requests">) {
  return <Suspense fallback={null}><RequestsContent {...props} /></Suspense>;
}
