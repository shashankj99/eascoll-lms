"use client";

import { useActionState, useState } from "react";
import { importCatalog } from "../tools-actions";

export function ImportForm() {
  const [file, setFile] = useState<File | null>(null);
  const [reviewedFile, setReviewedFile] = useState<File | null>(null);
  const [result, submit, pending] = useActionState(async (_previous: Awaited<ReturnType<typeof importCatalog>> | null, data: FormData) => {
    const selected = data.get("file");
    const upload = selected instanceof File && selected.size ? selected : file;
    if (upload) data.set("file", upload);
    const response = await importCatalog(data);
    setReviewedFile(response.preview ? upload : null);
    setFile(response.success ? null : upload);
    return response;
  }, null);
  const preview = file && file === reviewedFile ? result?.preview : null;

  return (
    <form action={submit} className="card catalog-surface editorial-form">
      <h2>Upload CSV</h2>
      <label className="field">
        <span>Catalog CSV</span>
        <input type="file" name="file" accept=".csv,text/csv" disabled={pending} required={!file}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      </label>
      {file && <span>{file.name}</span>}
      {result?.error && <p className="alert" role="alert">{result.error}</p>}
      {result?.success && <p className="catalog-notice" role="status">Imported {result.success} copies.</p>}
      {preview && <section className="form-stack" aria-label="Import preview">
        <p role="status">{preview.copies} {preview.copies === 1 ? "copy" : "copies"} · {preview.newEditions} to create · {preview.existingEditions} to reuse</p>
        <ul className="member-loan-list">
          {preview.sample.map((row) => <li key={row.accession}><strong>{row.title}</strong><span>{row.accession}</span><span>{row.shelf}</span></li>)}
        </ul>
        {preview.copies > preview.sample.length && <p>Showing the first {preview.sample.length} copies.</p>}
      </section>}
      <div className="catalog-actions">
        <input type="hidden" name="intent" value={preview ? "confirm" : "preview"} />
        <button className="button button-primary" disabled={pending}>
          {pending ? "Working…" : preview ? "Import copies" : "Preview import"}
        </button>
      </div>
    </form>
  );
}
