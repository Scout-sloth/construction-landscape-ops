import type { ReactNode } from "react";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { requireAuth, type Viewer } from "@/lib/auth";
import { getActiveEnvironment } from "@/lib/environment";

/** Auth + env cookies make this route inherently dynamic; avoid instant retry thrash. */
export const instant = false;

export default async function AppLayout({ children }: { children: ReactNode }) {
  await connection();
  // Auth must run outside Suspense. A redirect inside the Suspense boundary
  // returns 200 HTML + an instant-validation retry loop instead of a real
  // HTTP redirect — and with a stale session cookie after DB recreate,
  // proxy keeps bouncing /login → / forever.
  const viewer = await requireAuth();
  return (
    <Suspense fallback={<ShellFallback />}>
      <DynamicShell viewer={viewer}>{children}</DynamicShell>
    </Suspense>
  );
}

async function DynamicShell({
  viewer,
  children,
}: {
  viewer: Viewer;
  children: ReactNode;
}) {
  const environment = await getActiveEnvironment();
  return (
    <AppShell viewer={viewer} environment={environment}>
      {children}
    </AppShell>
  );
}

function ShellFallback() {
  return (
    <div className="shell">
      <aside className="sidebar" />
      <div className="main">
        <p className="muted">Loading workspace…</p>
      </div>
    </div>
  );
}
