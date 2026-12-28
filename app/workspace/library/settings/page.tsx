import Link from "next/link";
import { Suspense } from "react";
import { currentLoanSettings } from "@/lib/circulation/policy-store";
import { circulationPath } from "@/lib/circulation/types";
import { requirePermission } from "@/lib/session";
import { WorkspaceShell } from "../../shell";
import { SettingsForm } from "./settings-form";

export const metadata = { title: "Loan settings" };

async function SettingsContent() {
  const viewer = await requirePermission("library:manage");

  return (
    <WorkspaceShell viewer={viewer} active="library">
      <header className="catalog-title">
        <Link prefetch={false} className="catalog-link" href={circulationPath}>Back to library operations</Link>
        <h1>Loan settings</h1>
        <p>Changes apply to new checkouts. Fines start after the grace days have passed and use calendar days in Kathmandu.</p>
      </header>
      <SettingsForm settings={currentLoanSettings()} />
    </WorkspaceShell>
  );
}

export default function SettingsPage() {
  return <Suspense fallback={null}><SettingsContent /></Suspense>;
}
