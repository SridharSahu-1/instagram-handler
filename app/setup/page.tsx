import Link from "next/link";
import { deploymentIssues } from "@/lib/deployment";
export const dynamic = "force-dynamic";
export default function Setup() {
  const issues = deploymentIssues();
  return (
    <main className="login-page">
      <section className="login-card">
        <span className="eyebrow">INSTAGRAM HANDLER / DEPLOYMENT</span>
        <h1>
          {issues.length
            ? "Your studio needs its cloud connections."
            : "Your configuration is ready."}
        </h1>
        <p>
          {issues.length
            ? "The web deployment is responding. Configure these values privately in the hosting dashboard to unlock the studio. This page does not collect credentials."
            : "Continue to owner login. Database migrations and integration checks must still pass before live use."}
        </p>
        {issues.length ? (
          <ul className="suggestion-reasons">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        ) : (
          <Link className="button primary" href="/login">
            Open owner login ↗
          </Link>
        )}
        <p className="muted">
          Initial deployment keeps posting disabled. Your separate worker,
          Instagram authorization, generation providers, and billing limits are
          configured after the web app and database are ready.
        </p>
      </section>
      <div className="login-art" aria-hidden="true">
        <div className="art-circle" />
        <span>
          YOUR STUDIO.
          <br />
          READY FOR THE CLOUD.
        </span>
      </div>
    </main>
  );
}
