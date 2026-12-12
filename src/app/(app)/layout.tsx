import type { ReactNode } from "react";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { requireAuth } from "@/lib/auth";
import { getActiveEnvironment } from "@/lib/environment";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <DynamicShell>{children}</DynamicShell>
    </Suspense>
  );
}

async function DynamicShell({ children }: { children: ReactNode }) {
  await connection();
  const [viewer, environment] = await Promise.all([
    requireAuth(),
    getActiveEnvironment(),
  ]);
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
