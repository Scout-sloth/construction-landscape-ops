import Link from "next/link";
import type { ReactNode } from "react";
import type { Viewer } from "@/lib/auth";
import { NavLinks } from "./nav-links";

export function AppShell({
  children,
  viewer,
}: {
  children: ReactNode;
  viewer: Viewer | null;
}) {
  return (
    <div className="shell">
      <aside className="sidebar animate-fade">
        <div>
          <p className="eyebrow" style={{ color: "rgba(238,243,240,0.55)" }}>
            Construction & landscape
          </p>
          <Link href="/" className="brand-mark" style={{ display: "inline-block" }}>
            <h1
              className="h-display"
              style={{
                margin: "0.35rem 0 0",
                fontSize: "1.85rem",
                color: "white",
                lineHeight: 1.1,
              }}
            >
              Plotline
            </h1>
          </Link>
          <p
            style={{
              margin: "1rem 0 0",
              color: "rgba(238,243,240,0.68)",
              fontSize: "0.92rem",
            }}
          >
            Admin workspace for leads, jobs, and campaign intake.
          </p>
        </div>

        <NavLinks />

        <div style={{ marginTop: "auto", paddingTop: "2rem" }}>
          {viewer ? (
            <div
              style={{
                padding: "0.85rem",
                borderRadius: 14,
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              <p style={{ margin: 0, fontWeight: 600 }}>{viewer.name}</p>
              <p
                style={{
                  margin: "0.25rem 0 0",
                  color: "rgba(238,243,240,0.55)",
                  fontSize: "0.85rem",
                }}
              >
                {viewer.email || "Signed in"}
                {viewer.simulated ? " · simulated viewer" : ""}
              </p>
            </div>
          ) : (
            <p style={{ color: "rgba(238,243,240,0.55)", fontSize: "0.9rem" }}>
              Sign in through Cursor to use Plotline.
            </p>
          )}
        </div>
      </aside>
      <div className="main">{children}</div>
    </div>
  );
}
