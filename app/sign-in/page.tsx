import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/session";
import { SignInForm } from "./sign-in-form";

export const metadata = { title: "Sign in" };

async function SignInContent() {
  const viewer = await getViewer();
  if (viewer && !viewer.mfaRequired) redirect("/workspace");
  return <SignInForm needsEnrollment={Boolean(viewer?.mfaRequired && !viewer.mfaEnrolled)} />;
}

export default function SignInPage() {
  return (
    <main className="auth">
      <aside className="auth-aside">
        <span className="college-mark" aria-hidden="true">EC</span>
        <p>Eastern College<br />of Engineering</p>
        <span className="auth-aside-label">Library</span>
      </aside>
      <section className="auth-main" aria-label="Library sign-in">
        <div className="auth-form-wrap">
          <div className="mobile-brand">
            <span className="college-mark" aria-hidden="true">EC</span>
            <span>Eastern College Library</span>
          </div>
          <Suspense fallback={<p role="status">Checking your session…</p>}>
            <SignInContent />
          </Suspense>
        </div>
      </section>
    </main>
  );
}
