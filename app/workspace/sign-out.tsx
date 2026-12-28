"use client";

import { useState } from "react";

export function SignOut() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function signOut() {
    setError(false);
    setPending(true);
    try {
      const response = await fetch("/api/auth/sign-out", { method: "POST" });
      if (!response.ok) throw new Error("Sign-out failed.");
      window.location.replace("/sign-in");
    } catch {
      setError(true);
      setPending(false);
    }
  }

  return (
    <div className="account-actions">
      <button type="button" className="button button-secondary" disabled={pending} onClick={signOut}>
        {pending ? "Signing out…" : "Sign out"}
      </button>
      {error && <span className="account-error" role="alert">Could not sign out. Try again.</span>}
    </div>
  );
}
