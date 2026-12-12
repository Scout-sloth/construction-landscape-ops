import Link from "next/link";
import type { ReactNode } from "react";
import { logoutAction } from "@/actions/auth";
import type { Viewer } from "@/lib/auth";
import type { AppEnvironment } from "@/lib/environment";
import { ENV_LABELS } from "@/lib/environment";
import { EnvironmentSwitch } from "./environment-switch";
import { NavLinks } from "./nav-links";

export function AppShell({
  children,
  viewer,
  environment,
}: {
  children: ReactNode;
  viewer: Viewer;
  environment: AppEnvironment;
}) {
  const isSandbox = environment === "sandbox";
  const roleLabel = viewer.role === "owner" ? "Owner" : "Dev";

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
              margin: "0.65rem 0 0",
              display: "flex",
              alignItems: "center",
              gap: "0.45rem",
            }}
          >
            <span className={isSandbox ? "badge badge-warn" : "badge badge-live"}>
              {ENV_LABELS[environment]}
            </span>
            <span
              style={{
                color: "rgba(238,243,240,0.55)",
                fontSize: "0.8rem",
              }}
            >
              data
            </span>
          </p>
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

        <div
          style={{
            marginTop: "auto",
            paddingTop: "2rem",
            display: "grid",
            gap: "0.75rem",
          }}
        >
          <EnvironmentSwitch environment={environment} role={viewer.role} />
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
              @{viewer.username} · {roleLabel}
            </p>
            <form action={logoutAction} style={{ marginTop: "0.75rem" }} autoComplete="off">
              <button
                type="submit"
                className="btn env-btn"
                style={{
                  width: "100%",
                  background: "transparent",
                  border: "1px solid rgba(255,255,255,0.22)",
                }}
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </aside>
      <div className="main">{children}</div>
    </div>
  );
}
