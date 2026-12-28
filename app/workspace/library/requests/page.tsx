import Link from "next/link";
import { Suspense } from "react";
import { circulationPath } from "@/lib/circulation/types";
import { requirePermission } from "@/lib/session";
import { RequestList } from "../../request-list";
import { WorkspaceShell } from "../../shell";

export const metadata = { title: "Library requests" };

async function RequestsContent({ searchParams }: PageProps<"/workspace/library/requests">) {
  const viewer = await requirePermission("library:manage");
  return (
    <WorkspaceShell viewer={viewer} active="library">
      <header className="catalog-title">
        <Link prefetch={false} className="catalog-link" href={circulationPath}>Back to library operations</Link>
        <h1>Library requests</h1>
      </header>
      <RequestList params={await searchParams} />
    </WorkspaceShell>
  );
}

export default function RequestsPage(props: PageProps<"/workspace/library/requests">) {
  return <Suspense fallback={null}><RequestsContent {...props} /></Suspense>;
}
