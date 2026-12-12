import type { CSSProperties, ReactNode } from "react";
import type { Metadata } from "next";
import { Fraunces, Outfit } from "next/font/google";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { getViewer } from "@/lib/auth";
import { getActiveEnvironment } from "@/lib/environment";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Plotline · Construction & Landscape Ops",
  description:
    "Admin workspace for CRM, project workflows, campaigns, and integration stubs.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fraunces.variable} ${outfit.variable}`}>
      <body
        style={
          {
            "--font-display": "var(--font-fraunces), Georgia, serif",
            "--font-body": "var(--font-outfit), 'Segoe UI', sans-serif",
          } as CSSProperties
        }
      >
        <Suspense fallback={<ShellFallback />}>
          <DynamicShell>{children}</DynamicShell>
        </Suspense>
      </body>
    </html>
  );
}

async function DynamicShell({ children }: { children: ReactNode }) {
  await connection();
  const [viewer, environment] = await Promise.all([
    getViewer(),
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
