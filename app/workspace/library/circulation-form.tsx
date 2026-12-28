"use client";

import { useActionState, useRef, useState } from "react";
import { formatFine } from "@/lib/circulation/policy";
import type { CirculationState, Mode } from "@/lib/circulation/types";
import { circulate } from "./actions";
import { SuggestionField } from "./suggestion-field";

export function CirculationForm({ mode }: { mode: Mode }) {
  const [accession, setAccession] = useState("");
  const [memberNumber, setMemberNumber] = useState("");
  const [matchingMember, setMatchingMember] = useState("");
  const accessionInput = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const [state, submit, pending] = useActionState(async (_previous: CirculationState, data: FormData) => {
    const result = await circulate(mode, data);
    setEditing(false);
    if (result.kind === "saved") {
      setAccession("");
      setMemberNumber("");
      setMatchingMember("");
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
              <input type="hidden" name="memberNumber" value={preview.memberNumber} />
              <input type="hidden" name="borrowerId" value={preview.borrowerId} />
              <input type="hidden" name="dueOn" value={preview.dueOn} />
              <input type="hidden" name="policyId" value={preview.policy.id} />
              <input type="hidden" name="requestId" value={preview.requestId} />
            </>
          ) : (
            <>
              <input type="hidden" name="loanId" value={preview.loanId} />
              <input type="hidden" name="fineMinor" value={preview.fine.fineMinor} />
            </>
          )}
          <h2>{checkout ? "Review checkout" : "Review return"}</h2>
          <dl className="account-details">
            <div><dt>Book</dt><dd>{preview.title}</dd></div>
            <div><dt>Accession number</dt><dd>{preview.accession}</dd></div>
            <div><dt>Shelf</dt><dd>{preview.shelf}</dd></div>
            <div><dt>Borrower</dt><dd>{preview.borrowerName}</dd></div>
            {preview.memberNumber && <div><dt>Borrower number</dt><dd>{preview.memberNumber}</dd></div>}
            <div><dt>Due date</dt><dd><time dateTime={preview.dueOn}>{preview.dueOn}</time></dd></div>
            {preview.mode === "checkout" ? (
              <>
                <div><dt>Grace days</dt><dd>{preview.policy.graceDays}</dd></div>
                <div><dt>Daily fine</dt><dd>{formatFine(preview.policy.dailyFineMinor)}</dd></div>
              </>
            ) : (
              <>
                <div><dt>Chargeable days</dt><dd>{preview.fine.chargeableDays}</dd></div>
                <div><dt>Overdue fine</dt><dd>{formatFine(preview.fine.fineMinor)}</dd></div>
              </>
            )}
          </dl>
          <div className="catalog-actions">
            <button className="button button-primary" disabled={pending}>{pending ? "Saving…" : checkout ? "Confirm checkout" : "Confirm return"}</button>
            <button type="button" className="button button-secondary" disabled={pending} onClick={() => setEditing(true)}>Edit details</button>
          </div>
        </>
      ) : (
        <>
          <h2>{checkout ? "Check out a copy" : "Return a copy"}</h2>
          <SuggestionField name="accession" label="Accession number" kind="accession" value={accession}
            mode={mode} maxLength={40} required inputRef={accessionInput} memberNumber={matchingMember}
            onChange={setAccession} onSelect={setAccession} />
          <SuggestionField name="memberNumber" label={checkout ? "PU registration or staff number" : "PU registration or staff number (optional)"}
            kind="borrower" value={memberNumber} mode={mode} maxLength={60} required={checkout}
            onChange={(value) => { setMemberNumber(value); setMatchingMember(""); }}
            onSelect={(value) => {
              setMemberNumber(value);
              if (!checkout) {
                setMatchingMember(value);
                accessionInput.current?.focus();
              }
            }} />
          <div className="catalog-actions">
            <button className="button button-primary" disabled={pending}
              onMouseDown={(event) => {
                // Keep inline suggestions from collapsing and moving the button during the click.
                if (document.activeElement?.getAttribute("role") === "combobox") event.preventDefault();
              }}>{pending ? "Looking up…" : checkout ? "Review checkout" : "Review return"}</button>
          </div>
        </>
      )}
    </form>
  );
}
