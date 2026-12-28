import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../shell";

async function SectionContent({ params }: PageProps<"/workspace/[section]">) {
  const { section } = await params;
  if (section !== "administration") notFound();
  const viewer = await requirePermission("admin:access");

  return (
    <WorkspaceShell viewer={viewer} active="administration">
      <h1>Administration</h1>
      <div className="card"><p>Account provisioning and role changes currently run through the server console.</p></div>
    </WorkspaceShell>
  );
}

export default function SectionPage(props: PageProps<"/workspace/[section]">) {
  return <Suspense fallback={null}><SectionContent {...props} /></Suspense>;
}
