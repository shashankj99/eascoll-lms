"use client";

import { useActionState, useState } from "react";
import type { RequestAction } from "@/lib/circulation/request-types";
import { updateRequest } from "./request-actions";

export function RequestForm({ action, id, label, reason = false, primary = false }: {
  action: RequestAction; id: number; label: string; reason?: boolean; primary?: boolean;
}) {
  const [note, setNote] = useState("");
  const [result, submit, pending] = useActionState(
    (_previous: { message: string; success: boolean }, data: FormData) => updateRequest(action, data),
    { message: "", success: false },
  );

  return (
    <form action={submit} className="request-form">
      <input type="hidden" name="id" value={id} />
      {reason && <label className="field">
        <span>Reason</span>
        <textarea name="reason" rows={2} maxLength={500} value={note}
          onChange={(event) => setNote(event.target.value)} required />
      </label>}
      <button className={"button " + (primary ? "button-primary" : "button-secondary")}
        disabled={pending || result.success}>
        {pending ? "Saving…" : label}
      </button>
      {result.message && (
        <p role={result.success ? "status" : "alert"} className={result.success ? "catalog-notice" : "alert"}>
          {result.message}
        </p>
      )}
    </form>
  );
}
