"use client";

import { useActionState, useState } from "react";
import { createDepartment } from "../actions";

export function DepartmentForm() {
  const [name, setName] = useState("");
  const [result, submit, pending] = useActionState(async (_previous: string | null, data: FormData) => {
    const error = await createDepartment(data);
    if (!error) setName("");
    return error;
  }, null);

  return (
    <form action={submit} className="card department-form">
      <label className="field">
        <span>Department name</span>
        <input name="name" maxLength={100} required value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <button className="button button-primary" disabled={pending}>{pending ? "Adding…" : "Add department"}</button>
      {result && <p className="alert" role="alert">{result}</p>}
      {result === "" && <p className="catalog-notice" role="status">Department added.</p>}
    </form>
  );
}
