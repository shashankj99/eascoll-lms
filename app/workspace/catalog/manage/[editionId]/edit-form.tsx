"use client";

import { useActionState, useState } from "react";
import { catalogPath, maxDepartments, type BookFields, type Department } from "@/lib/catalog/types";
import { bookInputs } from "@/lib/catalog/validation";
import Link from "next/link";
import { saveEdition } from "../../tools-actions";

export function EditForm({ edition, departments }: {
  edition: BookFields & { id: number; revision: number; departments: number[] };
  departments: Department[];
}) {
  const [record, setRecord] = useState(edition);
  const [error, submit, pending] = useActionState((_previous: string, data: FormData) => saveEdition(data), "");

  return (
    <form action={submit} className="card catalog-surface editorial-form">
      <h2>Edition details</h2>
      <input type="hidden" name="editionId" value={edition.id} />
      <input type="hidden" name="revision" value={edition.revision} />
      <div className="intake-book-fields">
        {[...bookInputs, { name: "isbn", label: "ISBN", limit: 32 } as const].map(({ name, label, limit }) => (
          <label key={name} className={"field" + (name === "title" ? " intake-full" : "")}>
            <span>{label}</span>
            <input name={name} maxLength={limit} required={name === "title"} value={record[name]}
              onChange={(event) => setRecord({ ...record, [name]: event.target.value })} />
          </label>
        ))}
      </div>
      <fieldset className="intake-departments">
        <legend>Departments</legend>
        {departments.length ? <div className="department-options">
          {departments.map(({ id, name }) => (
            <label key={id}><input type="checkbox" name="department" value={id}
              checked={record.departments.includes(id)}
              disabled={!record.departments.includes(id) && record.departments.length >= maxDepartments}
              onChange={(event) => setRecord({ ...record, departments: event.target.checked
                ? [...record.departments, id] : record.departments.filter((selected) => selected !== id) })} />
              <span>{name}</span>
            </label>
          ))}
        </div> : <Link prefetch={false} href={catalogPath + "/departments"} className="catalog-link">Add a department</Link>}
      </fieldset>
      {error && <p className="alert" role="alert">{error}</p>}
      <button className="button button-primary" disabled={pending}>Save edition</button>
    </form>
  );
}
