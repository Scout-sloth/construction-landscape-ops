"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/crm", label: "Clients" },
  { href: "/projects", label: "Projects" },
  { href: "/campaigns", label: "Campaigns" },
  { href: "/assets", label: "Assets" },
  { href: "/exports", label: "Exports" },
  { href: "/integrations", label: "Integrations" },
] as const;

export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav>
      {NAV.map((item) => {
        const active =
          item.href === "/"
            ? pathname === "/"
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`nav-link${active ? " active" : ""}`}
          >
            <span
              aria-hidden
              style={{
                width: 8,
                height: 8,
                borderRadius: 99,
                background: active ? "#c47b2d" : "rgba(238,243,240,0.35)",
              }}
            />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
