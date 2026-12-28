"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { normalizeIsbn } from "@/lib/catalog/isbn";
import {
  catalogPath, copyConditions, maxCopies, maxDepartments,
  type BookFields, type CopyFields, type Department, type IntakeEdition,
} from "@/lib/catalog/types";
import { lookupIsbn, saveIntake } from "../actions";
import { Scanner } from "./scanner";

const emptyBook: BookFields = {
  isbn: "", title: "", author: "", publisher: "", editionLabel: "", publicationYear: "",
};
const bookInputs = [
  { name: "title", label: "Title", limit: 240 },
  { name: "author", label: "Author", limit: 200 },
  { name: "publisher", label: "Publisher", limit: 160 },
  { name: "editionLabel", label: "Edition", limit: 80 },
  { name: "publicationYear", label: "Publication year", limit: 4 },
] as const;

function newCopy(key: number) {
  return { key, accession: "", shelf: "", condition: "good" };
}

export function IntakeForm({ departments, initialEdition }: {
  departments: Department[];
  initialEdition: IntakeEdition | null;
}) {
  const [error, submit, saving] = useActionState(saveIntake, "");
  const [book, setBook] = useState(emptyBook);
  const [existing, setExisting] = useState(initialEdition);
  const [selected, setSelected] = useState<number[]>([]);
  const [copies, setCopies] = useState([newCopy(1)]);
  const [scanning, setScanning] = useState(false);
  const [looking, setLooking] = useState(false);
  const [lookupStatus, setLookupStatus] = useState("");
  const nextKey = useRef(2);
  const scanButton = useRef<HTMLButtonElement>(null);

  function setBookField(name: keyof BookFields, value: string) {
    setBook((current) => ({ ...current, [name]: value }));
  }

  async function lookup(value: string) {
    if (looking) return;
    const isbn = normalizeIsbn(value);
    if (!isbn) {
      setLookupStatus("Enter a valid ISBN-10 or ISBN-13.");
      return;
    }
    setLooking(true);
    setBookField("isbn", isbn);
    setLookupStatus("Looking up ISBN " + isbn + "…");
    try {
      const result = await lookupIsbn(isbn);
      if (result.kind === "existing") {
        setExisting(result.edition);
        setLookupStatus("This edition is already in the catalog. Add its new copies below.");
      } else if (result.kind === "suggestion") {
        setBook((current) => ({
          ...current,
          title: current.title || result.book.title,
          author: current.author || result.book.author,
          publisher: current.publisher || result.book.publisher,
          publicationYear: current.publicationYear || result.book.publicationYear,
        }));
        setLookupStatus("Review the suggested Google Books details before saving.");
      } else {
        setLookupStatus(result.message);
      }
    } catch {
      setLookupStatus("The lookup could not finish. Enter the edition details below.");
    } finally {
      setLooking(false);
    }
  }

  function updateCopy(key: number, name: keyof CopyFields, value: string) {
    setCopies((current) => current.map((copy) => copy.key === key ? { ...copy, [name]: value } : copy));
  }

  return (
    <form action={submit} className="intake-form">
      <section className="card intake-card" aria-labelledby="edition-heading">
        <h2 id="edition-heading">Book edition</h2>
        {existing ? (
          <>
            <input type="hidden" name="editionId" value={existing.id} />
            <dl className="intake-edition-details">
              <div><dt>Title</dt><dd>{existing.title}</dd></div>
              {existing.author && <div><dt>Author</dt><dd>{existing.author}</dd></div>}
              {existing.isbn && <div><dt>ISBN</dt><dd>{existing.isbn}</dd></div>}
              {existing.editionLabel && <div><dt>Edition</dt><dd>{existing.editionLabel}</dd></div>}
              {existing.publisher && <div><dt>Publisher</dt><dd>{existing.publisher}</dd></div>}
              {existing.publicationYear && <div><dt>Publication year</dt><dd>{existing.publicationYear}</dd></div>}
            </dl>
            {!initialEdition && (
              <button type="button" className="button button-secondary intake-minor" onClick={() => {
                setExisting(null);
                setBookField("isbn", "");
                setLookupStatus("");
              }}>Use another ISBN</button>
            )}
          </>
        ) : (
          <>
            <div className="intake-isbn">
              <label className="field">
                <span>ISBN <small>Optional</small></span>
                <input name="isbn" maxLength={32} value={book.isbn} readOnly={looking} onChange={(event) => {
                  setBookField("isbn", event.target.value);
                  setLookupStatus("");
                }} />
              </label>
              <button type="button" className="button button-secondary" disabled={looking || scanning || !book.isbn.trim()} onClick={() => void lookup(book.isbn)}>Look up ISBN</button>
              <button ref={scanButton} type="button" className="button button-soft" disabled={looking || scanning} onClick={() => setScanning(true)}>Scan barcode</button>
            </div>
            {scanning && <Scanner onScan={(isbn) => { setScanning(false); void lookup(isbn); }} onClose={() => {
              setScanning(false);
              requestAnimationFrame(() => scanButton.current?.focus());
            }} />}
            <div className="intake-book-fields">
              {bookInputs.map(({ name, label, limit }) => (
                <label key={name} className={"field" + (name === "title" ? " intake-full" : "")}>
                  <span>{label}</span>
                  <input name={name} maxLength={limit} required={name === "title"}
                    inputMode={name === "publicationYear" ? "numeric" : undefined} value={book[name]}
                    onChange={(event) => setBookField(name, event.target.value)} />
                </label>
              ))}
            </div>
            <fieldset className="intake-departments">
              <legend>Departments</legend>
              {departments.length ? (
                <div className="department-options">
                  {departments.map(({ id, name }) => (
                    <label key={id}>
                      <input type="checkbox" name="department" value={id} checked={selected.includes(id)}
                        disabled={!selected.includes(id) && selected.length >= maxDepartments}
                        onChange={(event) => setSelected(event.target.checked
                          ? [...selected, id] : selected.filter((item) => item !== id))} />
                      <span>{name}</span>
                    </label>
                  ))}
                </div>
              ) : <p>No departments added yet. <Link prefetch={false} className="catalog-link" href={catalogPath + "/departments"}>Add a department</Link></p>}
            </fieldset>
          </>
        )}
        {lookupStatus && <p className="catalog-notice" role="status">{lookupStatus}</p>}
      </section>
      <section className="card intake-card" aria-labelledby="copy-heading">
        <div className="catalog-heading">
          <h2 id="copy-heading">Physical copies</h2>
          <button type="button" className="button button-secondary" disabled={copies.length >= maxCopies}
            onClick={() => {
              const key = nextKey.current++;
              setCopies((current) => [...current, newCopy(key)]);
            }}>Add another copy</button>
        </div>
        {copies.map((copy, index) => (
          <fieldset className="intake-copy" key={copy.key}>
            <legend>Copy {index + 1}</legend>
            <label className="field">
              <span>Accession number</span>
              <input name="accession" value={copy.accession} maxLength={40}
                onChange={(event) => updateCopy(copy.key, "accession", event.target.value)} required />
            </label>
            <label className="field">
              <span>Shelf</span>
              <input name="shelf" value={copy.shelf} maxLength={80}
                onChange={(event) => updateCopy(copy.key, "shelf", event.target.value)} required />
            </label>
            <div className="field">
              <label htmlFor={"copy-condition-" + copy.key}>Condition</label>
              <select id={"copy-condition-" + copy.key} name="condition" value={copy.condition} onChange={(event) => updateCopy(copy.key, "condition", event.target.value)}>
                {copyConditions.map((condition) => <option value={condition} key={condition}>{condition[0].toUpperCase() + condition.slice(1)}</option>)}
              </select>
            </div>
            {copies.length > 1 && <button type="button" className="button button-secondary"
              aria-label={"Remove copy " + (index + 1)}
              onClick={() => setCopies((current) => current.filter(({ key }) => key !== copy.key))}>Remove</button>}
          </fieldset>
        ))}
      </section>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="catalog-actions">
        <button className="button button-primary" disabled={saving || looking || scanning}>{saving ? "Saving…" : "Save intake"}</button>
        <Link className="button button-secondary" prefetch={false} href={catalogPath}>Cancel</Link>
      </div>
    </form>
  );
}
