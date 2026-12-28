"use client";

import { useActionState, useState } from "react";
import { registerBorrower } from "../actions";

export function MemberForm() {
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [role, setRole] = useState("student");
  const [email, setEmail] = useState("");
  const [result, submit, pending] = useActionState(async (_previous: string | null, data: FormData) => {
    const error = await registerBorrower(data);
    if (!error) {
      setName("");
      setNumber("");
      setEmail("");
    }
    return error;
  }, null);

  return (
    <form action={submit} className="card">
      <h2>Add or link a borrower</h2>
      <label className="field">
        <span>Full name</span>
        <input name="name" maxLength={100} required value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <div className="field">
        <label htmlFor="borrower-type">Borrower type</label>
        <select id="borrower-type" name="role" value={role} onChange={(event) => setRole(event.target.value)}>
          <option value="student">Student</option><option value="teacher">Teacher</option>
        </select>
      </div>
      <label className="field">
        <span>{role === "student" ? "PU registration number" : "Staff number"}</span>
        <input name="memberNumber" maxLength={60} required value={number} onChange={(event) => setNumber(event.target.value)} />
      </label>
      <label className="field">
        <span>Existing sign-in email (optional)</span>
        <input type="email" name="accountEmail" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)}
          aria-describedby="linked-account-help" />
      </label>
      <p id="linked-account-help">Link an account to show the borrower’s history in My loans.</p>
      {result && <p className="alert" role="alert">{result}</p>}
      {result === "" && <p className="catalog-notice" role="status">Borrower saved.</p>}
      <div className="catalog-actions"><button className="button button-primary" disabled={pending}>{pending ? "Saving…" : "Save borrower"}</button></div>
    </form>
  );
}
