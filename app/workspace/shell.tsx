import Link from "next/link";
import type { ReactNode } from "react";
import { hasPermission, roleLabels, workspaceSections } from "@/lib/permissions";
import type { requireViewer } from "@/lib/session";
import { SignOut } from "./sign-out";

type Viewer = Awaited<ReturnType<typeof requireViewer>>;

export function WorkspaceShell({ viewer, active, children }: {
  viewer: Viewer;
  active?: keyof typeof workspaceSections;
  children: ReactNode;
}) {
  const links = Object.entries(workspaceSections).filter(([, section]) =>
    hasPermission(viewer.role, section.permission),
  );

  return (
    <div className="workspace">
      <a className="skip-link" href="#content">Skip to content</a>
      <aside className="sidebar">
        <Link href="/workspace" prefetch={false} className="workspace-brand">
          <span className="college-mark" aria-hidden="true">EC</span>
          <span>Eastern College <small>Library</small></span>
        </Link>
        <nav aria-label="Workspace">
          <Link href="/workspace" prefetch={false} aria-current={active ? undefined : "page"}>Overview</Link>
          {links.map(([key, section]) => (
            <Link key={key} href={"/workspace/" + key} prefetch={false} aria-current={key === active ? "page" : undefined}>{section.label}</Link>
          ))}
        </nav>
      </aside>
      <div className="workspace-body">
        <header className="topbar">
          <div className="account">
            <strong>{viewer.name}</strong>
            <span>{roleLabels[viewer.role]}</span>
          </div>
          <SignOut />
        </header>
        <main id="content" className="workspace-content">{children}</main>
      </div>
    </div>
  );
}
