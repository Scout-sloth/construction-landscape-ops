import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginForm } from "@/components/login-form";
import { DEMO_CREDENTIALS, getViewer } from "@/lib/auth";
import { ENV_LABELS } from "@/lib/environment";

export const instant = false;

export default async function LoginPage() {
  await connection();
  // Only bounce away when the session maps to a real user (not a stale cookie).
  const viewer = await getViewer();
  if (viewer) {
    redirect("/");
  }

  return (
    <Suspense fallback={<p className="muted">Loading sign-in…</p>}>
      <LoginScreen />
    </Suspense>
  );
}

function LoginScreen() {
  return (
    <div
      className="animate-fade"
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: "2rem 1.25rem",
      }}
    >
      <div
        className="panel animate-rise"
        style={{
          width: "min(440px, 100%)",
          padding: "1.75rem",
          display: "grid",
          gap: "1.25rem",
        }}
      >
        <div>
          <p className="eyebrow">Plotline</p>
          <h1
            className="h-display"
            style={{ margin: "0.35rem 0 0", fontSize: "2rem" }}
          >
            Sign in
          </h1>
          <p className="muted" style={{ margin: "0.5rem 0 0" }}>
            Local username and password. Owner uses live data; Dev uses sandbox.
          </p>
        </div>

        <LoginForm />

        <section
          style={{
            padding: "1rem",
            borderRadius: 14,
            background: "rgba(22, 53, 40, 0.05)",
            border: "1px solid var(--line)",
          }}
        >
          <p className="eyebrow" style={{ marginBottom: "0.65rem" }}>
            Demo credentials
          </p>
          <div className="stack" style={{ gap: "0.75rem" }}>
            {DEMO_CREDENTIALS.map((cred) => (
              <div key={cred.username}>
                <p style={{ margin: 0, fontWeight: 650 }}>
                  {cred.displayName} · {ENV_LABELS[cred.environment]} only
                </p>
                <p
                  className="muted"
                  style={{ margin: "0.25rem 0 0", fontFamily: "ui-monospace, monospace" }}
                >
                  username: {cred.username}
                  <br />
                  password: {cred.password}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
