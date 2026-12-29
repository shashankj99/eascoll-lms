"use client";

import { useActionState, useId, useState } from "react";
import { editableCopyStates, inventoryStates, type CopyState } from "@/lib/catalog/inventory-types";
import { saveCopyState } from "../../tools-actions";

export function CopyStateForm({ editionId, copyId, state, page }: {
  editionId: number; copyId: number; state: CopyState; page: number;
}) {
  const id = useId();
  const [reason, setReason] = useState("");
  const [nextState, setNextState] = useState("");
  const [error, submit, pending] = useActionState((_previous: string, data: FormData) => saveCopyState(data), "");
  return (
    <details className="copy-state-editor">
      <summary>Change status</summary>
      <form action={submit} className="form-stack">
        <input type="hidden" name="editionId" value={editionId} />
        <input type="hidden" name="copyId" value={copyId} />
        <input type="hidden" name="expected" value={state} />
        <input type="hidden" name="page" value={page} />
        <div className="field">
          <label htmlFor={id}>New status</label>
          <select id={id} name="state" required value={nextState} onChange={(event) => setNextState(event.target.value)}>
            <option value="">Choose a status</option>
            {editableCopyStates.filter((option) => option !== state).map((option) =>
              <option key={option} value={option}>{inventoryStates[option]}</option>,
            )}
          </select>
        </div>
        <label className="field"><span>Reason</span><textarea name="reason" rows={2} maxLength={500} required
          value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        {error && <p className="alert" role="alert">{error}</p>}
        <button className="button button-secondary" disabled={pending}>Save copy status</button>
      </form>
    </details>
  );
}
