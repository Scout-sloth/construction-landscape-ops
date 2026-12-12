import type { ReactNode } from "react";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="row space-between wrap animate-rise" style={{ marginBottom: "1.5rem", gap: "1rem" }}>
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="h-display" style={{ margin: "0.35rem 0 0.4rem", fontSize: "2.15rem" }}>
          {title}
        </h1>
        <p className="muted" style={{ margin: 0, maxWidth: 560 }}>
          {description}
        </p>
      </div>
      {actions ? <div className="row wrap">{actions}</div> : null}
    </header>
  );
}
