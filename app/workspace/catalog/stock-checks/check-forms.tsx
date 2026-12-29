"use client";

import { useActionState, useRef, useState } from "react";
import type { Department } from "@/lib/catalog/types";
import { beginStockCheck, countStockCopy, finishStockCheck } from "../tools-actions";

export function StartCheckForm({ departments }: { departments: Department[] }) {
  const [error, submit, pending] = useActionState((_previous: string, data: FormData) => beginStockCheck(data), "");
  return (
    <form action={submit} className="card">
      <h2>Start a stock check</h2>
      <div className="field">
        <label htmlFor="stock-department">Department</label>
        <select id="stock-department" name="department">
          <option value="">All departments</option>
          {departments.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="catalog-actions"><button className="button button-primary" disabled={pending}>Start stock check</button></div>
    </form>
  );
}

export function CountForm({ id }: { id: number }) {
  const [accession, setAccession] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const [result, submit, pending] = useActionState(async (_previous: Awaited<ReturnType<typeof countStockCopy>> | null, data: FormData) => {
    const next = await countStockCopy(data);
    if (next.message) setAccession("");
    requestAnimationFrame(() => input.current?.focus());
    return next;
  }, null);
  return (
    <form action={submit} className="card form-stack">
      <h2>Count a copy</h2>
      <input type="hidden" name="checkId" value={id} />
      <label className="field"><span>Accession number</span><input ref={input} name="accession" required maxLength={40}
        value={accession} onChange={(event) => setAccession(event.target.value)} /></label>
      {result?.error && <p className="alert" role="alert">{result.error}</p>}
      {result?.message && <p className="catalog-notice" role="status">{result.message}</p>}
      <div className="catalog-actions"><button className="button button-primary" disabled={pending}>Count copy</button></div>
    </form>
  );
}

export function FinishCheckForm({ id }: { id: number }) {
  const [error, submit, pending] = useActionState((_previous: string, data: FormData) => finishStockCheck(data), "");
  return (
    <details className="card">
      <summary>Finish stock check</summary>
      <form action={submit} className="form-stack">
        <input type="hidden" name="checkId" value={id} />
        <p>Uncounted copies will appear as missing in this check.</p>
        {error && <p className="alert" role="alert">{error}</p>}
        <div className="catalog-actions"><button className="button button-secondary" disabled={pending}>Confirm finish</button></div>
      </form>
    </details>
  );
}
