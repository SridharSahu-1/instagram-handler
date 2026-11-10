import { login } from "@/lib/auth/actions";
import { redirect } from "next/navigation";
import { deploymentIssues } from "@/lib/deployment";
export const dynamic = "force-dynamic";
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (deploymentIssues().length) redirect("/setup");
  const { error } = await searchParams;
  return (
    <main className="login-page">
      <section className="login-card">
        <span className="eyebrow">INSTAGRAM HANDLER</span>
        <h1>
          A little structure.
          <br />A lot of possibility.
        </h1>
        <p>
          Your content, creative process, and next experiment. All in one
          independent studio.
        </p>
        <form action={login}>
          <label htmlFor="password">Owner password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={512}
          />
          {error ? (
            <p role="alert" className="error">
              {error === "limited"
                ? "Too many attempts. Try again in 15 minutes."
                : "That password did not match. Try again."}
            </p>
          ) : null}
          <button className="button primary">
            Enter your studio <span>↗</span>
          </button>
        </form>
        <small>Use the owner password in your app configuration.</small>
      </section>
      <div className="login-art" aria-hidden="true">
        <div className="art-circle" />
        <span>
          MAKE SOMETHING
          <br />
          WORTH SHARING.
        </span>
      </div>
    </main>
  );
}
