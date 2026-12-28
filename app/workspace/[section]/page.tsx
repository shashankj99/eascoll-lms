import { Suspense } from "react";
import { notFound } from "next/navigation";
import { hasPermission, workspaceSections } from "@/lib/permissions";
import { requireViewer } from "@/lib/session";
import { WorkspaceShell } from "../shell";

type Section = keyof typeof workspaceSections;

const sectionStatus: Record<Section, string> = {
  administration: "Account provisioning and role changes currently run through the server console.",
  library: "Catalog and circulation will be added to this workspace.",
  loans: "You’ll be able to view your own loans once circulation is available.",
};

async function SectionContent({ params }: PageProps<"/workspace/[section]">) {
  const viewer = await requireViewer();
  const { section } = await params;
  if (!Object.hasOwn(workspaceSections, section)) notFound();
  const key = section as Section;
  const area = workspaceSections[key];
  if (!hasPermission(viewer.role, area.permission)) notFound();

  return (
    <WorkspaceShell viewer={viewer} active={key}>
      <h1>{area.label}</h1>
      <div className="card"><p>{sectionStatus[key]}</p></div>
    </WorkspaceShell>
  );
}

export default function SectionPage(props: PageProps<"/workspace/[section]">) {
  return <Suspense fallback={null}><SectionContent {...props} /></Suspense>;
}
