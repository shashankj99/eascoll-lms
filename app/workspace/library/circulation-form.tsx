"use client";

import { useActionState, useState } from "react";
import type { CirculationState, Mode } from "@/lib/circulation/types";
import { circulate } from "./actions";

export function CirculationForm({ mode, today }: { mode: Mode; today: string }) {
  const [accession, setAccession] = useState("");
  const [borrowerEmail, setBorrowerEmail] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [editing, setEditing] = useState(false);
  const [state, submit, pending] = useActionState(async (_previous: CirculationState, data: FormData) => {
    const result = await circulate(mode, data);
    setEditing(false);
    if (result.kind === "saved") {
      setAccession("");
      setBorrowerEmail("");
      setDueOn("");
    }
    return result;
  }, { kind: "idle" });

  const checkout = mode === "checkout";
  const preview = !editing && state.kind === "preview" ? state.preview : null;
  return (
    <form action={submit} className="card circulation-form" aria-label={checkout ? "Checkout" : "Return"}>
      {state.kind === "error" && <p role="alert" className="alert">{state.message}</p>}
      {state.kind === "saved" && <p role="status" className="catalog-notice">{state.message} Accession {state.accession}.</p>}
      {preview ? (
        <>
          <input type="hidden" name="intent" value="confirm" />
          <input type="hidden" name="accession" value={preview.accession} />
          {preview.mode === "checkout" ? (
            <>
              <input type="hidden" name="borrowerEmail" value={preview.borrowerEmail} />
              <input type="hidden" name="borrowerId" value={preview.borrowerId} />
              <input type="hidden" name="dueOn" value={preview.dueOn} />
              <input type="hidden" name="requestId" value={preview.requestId} />
            </>
          ) : <input type="hidden" name="loanId" value={preview.loanId} />}
          <h2>{checkout ? "Review checkout" : "Review return"}</h2>
          <dl className="account-details">
            <div><dt>Book</dt><dd>{preview.title}</dd></div>
            <div><dt>Accession number</dt><dd>{preview.accession}</dd></div>
            <div><dt>Shelf</dt><dd>{preview.shelf}</dd></div>
            <div><dt>Borrower</dt><dd>{preview.borrowerName}</dd></div>
            <div><dt>Due date</dt><dd><time dateTime={preview.dueOn}>{preview.dueOn}</time></dd></div>
          </dl>
          <div className="catalog-actions">
            <button className="button button-primary" disabled={pending}>{pending ? "Saving…" : checkout ? "Confirm checkout" : "Confirm return"}</button>
            <button type="button" className="button button-secondary" disabled={pending} onClick={() => setEditing(true)}>Edit details</button>
          </div>
        </>
      ) : (
        <>
          <h2>{checkout ? "Check out a copy" : "Return a copy"}</h2>
          <label className="field">
            <span>Accession number</span>
            <input name="accession" type="text" value={accession} onChange={(event) => setAccession(event.target.value)}
              maxLength={40} autoComplete="off" autoCapitalize="off" spellCheck={false} required />
          </label>
          {checkout && (
            <>
              <label className="field">
                <span>Borrower email</span>
                <input name="borrowerEmail" type="email" value={borrowerEmail}
                  onChange={(event) => setBorrowerEmail(event.target.value)} maxLength={254} required />
              </label>
              <label className="field">
                <span>Due date</span>
                <input name="dueOn" type="date" min={today} value={dueOn}
                  onChange={(event) => setDueOn(event.target.value)} required />
              </label>
            </>
          )}
          <div className="catalog-actions">
            <button className="button button-primary" disabled={pending}>{pending ? "Looking up…" : checkout ? "Review checkout" : "Review return"}</button>
          </div>
        </>
      )}
    </form>
  );
}
