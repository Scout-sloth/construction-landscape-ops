import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginForm } from "@/components/login-form";
import { getViewer } from "@/lib/auth";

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
            Local username and password. Prod uses live data; Dev uses sandbox.
          </p>
        </div>

        <LoginForm />
      </div>
    </div>
  );
}
