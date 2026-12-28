"use client";

import { useActionState, useState } from "react";
import { maxPolicyDays, type LoanPolicy } from "@/lib/circulation/policy";
import type { MemberRole } from "@/lib/circulation/types";
import { saveSettings } from "./actions";

type Settings = Record<MemberRole, LoanPolicy>;

function policyFields(policy: LoanPolicy) {
  return {
    loanDays: String(policy.loanDays),
    graceDays: String(policy.graceDays),
    dailyFine: (policy.dailyFineMinor / 100).toFixed(2),
  };
}

export function SettingsForm({ settings }: { settings: Settings }) {
  const [versions, setVersions] = useState(settings);
  const [draft, setDraft] = useState({ student: policyFields(settings.student), teacher: policyFields(settings.teacher) });
  const [result, submit, pending] = useActionState(async (_previous: string | null, data: FormData) => {
    const response = await saveSettings(data);
    if (!response.settings) return response.error;
    setVersions(response.settings);
    return "";
  }, null);

  function update(role: MemberRole, field: keyof ReturnType<typeof policyFields>, value: string) {
    setDraft((current) => ({ ...current, [role]: { ...current[role], [field]: value } }));
  }

  return (
    <form action={submit} className="card catalog-surface policy-form">
      {(["student", "teacher"] as const).map((role) => (
        <fieldset key={role} className="policy-group">
          <legend>{role === "student" ? "Students" : "Teachers"}</legend>
          <input type="hidden" name={role + "Version"} value={versions[role].id} />
          <label className="field">
            <span>Loan period (days)</span>
            <input name={role + "LoanDays"} type="number" min={1} max={maxPolicyDays} step={1} required
              value={draft[role].loanDays} onChange={(event) => update(role, "loanDays", event.target.value)} />
          </label>
          <label className="field">
            <span>Grace days</span>
            <input name={role + "GraceDays"} type="number" min={0} max={maxPolicyDays} step={1} required
              value={draft[role].graceDays} onChange={(event) => update(role, "graceDays", event.target.value)} />
          </label>
          <label className="field">
            <span>Daily fine (NPR)</span>
            <input name={role + "DailyFine"} type="number" min={0} max={100000} step="0.01" required
              value={draft[role].dailyFine} onChange={(event) => update(role, "dailyFine", event.target.value)} />
          </label>
        </fieldset>
      ))}
      {result && <p className="alert" role="alert">{result}</p>}
      {result === "" && <p className="catalog-notice" role="status">Loan settings saved.</p>}
      <div className="catalog-actions">
        <button className="button button-primary" disabled={pending}>{pending ? "Saving…" : "Save loan settings"}</button>
      </div>
    </form>
  );
}
