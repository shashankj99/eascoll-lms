"use client";

import { useState, type FormEvent } from "react";
import QRCode from "react-qr-code";

type Step = "signIn" | "verify" | "enroll" | "confirm";
type Setup = { totpURI: string; backupCodes: string[] };

export function SignInForm({ needsEnrollment }: { needsEnrollment: boolean }) {
  const [step, setStep] = useState<Step>(needsEnrollment ? "enroll" : "signIn");
  const [setup, setSetup] = useState<Setup>();
  const [backup, setBackup] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const passwordStep = step === "signIn" || step === "enroll";
  const heading = step === "signIn" ? "Sign in" :
    step === "verify" ? "Verify your sign-in" : "Set up two-step verification";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    setError("");
    setPending(true);
    const password = fields.get("password");
    const code = String(fields.get("code") ?? "").trim();
    const action = step === "signIn" ? "sign-in/email" :
      step === "enroll" ? "two-factor/enable" :
        backup ? "two-factor/verify-backup-code" : "two-factor/verify-totp";
    const body = step === "signIn" ? { email: String(fields.get("email")).trim(), password } :
      step === "enroll" ? { password } : { code };

    try {
      const response = await fetch("/api/auth/" + action, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        setError(response.status === 429 ? "Too many attempts. Wait a minute and try again." :
          response.status >= 500 ? "The library sign-in service is unavailable. Try again shortly." :
            step === "signIn" ? "The email or password is incorrect, or the account is unavailable." :
              step === "enroll" ? "Setup could not start. Check your password or sign in again." :
                "That code could not be verified. Check the code or sign in again.");
        return;
      }
      if (step === "signIn" && (await response.json()).challenge) {
        setStep("verify");
        return;
      }
      if (step === "enroll") {
        setSetup(await response.json());
        setStep("confirm");
        return;
      }
      window.location.replace("/");
    } catch {
      setError("Could not connect. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  async function restart() {
    setPending(true);
    try {
      const response = await fetch("/api/auth/sign-out", { method: "POST" });
      if (!response.ok) throw new Error("Sign-out failed.");
      window.location.replace("/sign-in");
    } catch {
      setError("Could not sign out. Try again.");
      setPending(false);
    }
  }

  const prompt = {
    signIn: "Use the account provided by the college.",
    enroll: "Administrators use an authenticator app. Confirm your password to continue.",
    confirm: "Scan the QR code with your authenticator app, then enter the six-digit code.",
    verify: backup ? "Enter one of the recovery codes you saved." : "Enter the six-digit code from your authenticator app.",
  }[step];

  return (
    <>
      <header className="auth-heading">
        <h1>{heading}</h1>
        <p>{prompt}</p>
      </header>
      {error && <p className="alert" role="alert">{error}</p>}
      {step === "confirm" && setup && (
        <div className="auth-setup">
          <QRCode value={setup.totpURI} size={152} title="Authenticator setup QR code" />
          <details>
            <summary>Enter the setup key manually</summary>
            <code className="setup-key">{new URL(setup.totpURI).searchParams.get("secret")}</code>
          </details>
          <details>
            <summary>Save your recovery codes</summary>
            <p>Keep these somewhere private. Each code works once.</p>
            <ul>{setup.backupCodes.map((code) => <li key={code}><code>{code}</code></li>)}</ul>
          </details>
        </div>
      )}
      <form key={step} method="post" className="form-stack" onSubmit={submit}>
        {step === "signIn" && (
          <label className="field">
            <span>Email</span>
            <input name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={254} required />
          </label>
        )}
        {passwordStep ? (
          <div className="field">
            <label htmlFor="password">Password</label>
            <div className="password-field">
              <input id="password" name="password" type={reveal ? "text" : "password"} autoComplete="current-password" maxLength={128} required />
              <button type="button" className="text-button reveal" onClick={() => setReveal(!reveal)}>{reveal ? "Hide" : "Show"}</button>
            </div>
          </div>
        ) : (
          <label className="field">
            <span>{backup ? "Recovery code" : "Verification code"}</span>
            <input key={String(backup)} name="code" autoComplete="one-time-code" inputMode={backup ? "text" : "numeric"} pattern={backup ? undefined : "[0-9]{6}"} maxLength={backup ? 32 : 6} required />
          </label>
        )}
        <button className="button button-primary" disabled={pending} type="submit">
          {pending ? "Please wait…" : step === "signIn" ? "Sign in" : step === "enroll" ? "Continue" : "Verify code"}
        </button>
      </form>
      {step === "verify" && (
        <button type="button" className="text-button auth-secondary" disabled={pending} onClick={() => { setBackup(!backup); setError(""); }}>
          {backup ? "Use authenticator code" : "Use a recovery code"}
        </button>
      )}
      {step !== "signIn" && (
        step === "verify" ?
          <button type="button" className="text-button auth-secondary" disabled={pending} onClick={() => { setStep("signIn"); setBackup(false); setError(""); }}>Back to sign-in</button> :
          <button type="button" className="text-button auth-secondary" disabled={pending} onClick={restart}>Sign out</button>
      )}
    </>
  );
}
