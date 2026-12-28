"use client";

import { useActionState, useState } from "react";
import type { FineEntryKind } from "@/lib/circulation/fine-ledger";
import { formatFine } from "@/lib/circulation/policy";
import { submitFineEntry } from "./actions";

export function FineEntryForm({ kind, loanId, remainingMinor, initialRequestId }: {
  kind: FineEntryKind;
  loanId: number;
  remainingMinor: number;
  initialRequestId: string;
}) {
  const [requestId, setRequestId] = useState(initialRequestId);
  const [amount, setAmount] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [error, submit, pending] = useActionState(async (_previous: string | null, data: FormData) => {
    const result = await submitFineEntry(data);
    if (!result.requestId) return result.error;
    setRequestId(result.requestId);
    setAmount(null);
    setReason("");
    return "";
  }, null);
  const payment = kind === "payment";
  const heading = payment ? "Record payment" : "Waive fine";

  return (
    <form action={submit} className="card catalog-surface" aria-label={heading}>
      <h2>{heading}</h2>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="loanId" value={loanId} />
      <input type="hidden" name="requestId" value={requestId} />
      {payment ? (
        <label className="field">
          <span>Payment amount (NPR)</span>
          <input name="amount" value={amount ?? (remainingMinor / 100).toFixed(2)}
            onChange={(event) => setAmount(event.target.value)} inputMode="decimal" maxLength={17} required />
        </label>
      ) : (
        <>
          <p>Waive the remaining {formatFine(remainingMinor)}.</p>
          <input type="hidden" name="reviewedBalance" value={remainingMinor} />
          <label className="field">
            <span>Waiver reason</span>
            <textarea name="reason" value={reason} onChange={(event) => setReason(event.target.value)}
              rows={3} maxLength={500} required />
          </label>
        </>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
      {error === "" && <p className="catalog-notice" role="status">{payment ? "Payment recorded." : "Waiver recorded."}</p>}
      <div className="catalog-actions">
        <button className={"button " + (payment ? "button-primary" : "button-secondary")} disabled={pending}>
          {pending ? "Saving…" : payment ? "Record payment" : "Waive remaining fine"}
        </button>
      </div>
    </form>
  );
}
