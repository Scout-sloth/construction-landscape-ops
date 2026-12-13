import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { getActiveEnvironment, ENV_LABELS } from "@/lib/environment";

const EXPORTS = [
  {
    href: "/api/export/clients",
    title: "Clients + interaction history",
    description:
      "All contacts in this environment, with interaction rows joined (clients without history still appear once).",
    filenameHint: "plotline-{env}-clients-interactions-*.csv",
  },
  {
    href: "/api/export/projects",
    title: "Projects",
    description:
      "Project records with client name, template, status, address, and active stage.",
    filenameHint: "plotline-{env}-projects-*.csv",
  },
  {
    href: "/api/export/campaigns",
    title: "Campaigns",
    description:
      "Campaign records with channel, budget, dates, status, and lead counts.",
    filenameHint: "plotline-{env}-campaigns-*.csv",
  },
] as const;

export default function ExportsPage() {
  return (
    <Suspense fallback={<p className="muted">Loading exports…</p>}>
      <ExportsContent />
    </Suspense>
  );
}

async function ExportsContent() {
  await connection();
  const environment = await getActiveEnvironment();
  const envLabel = ENV_LABELS[environment];

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Data"
        title="Export CSV"
        description={`Downloads include only ${envLabel.toLowerCase()} schema data for your signed-in session. Live and sandbox never mix.`}
      />

      <section
        className="panel animate-rise stagger-1"
        style={{ padding: "1.15rem 1.25rem" }}
      >
        <p className="muted" style={{ margin: 0 }}>
          Active environment:{" "}
          <span className={environment === "sandbox" ? "badge badge-warn" : "badge badge-live"}>
            {envLabel}
          </span>
          . Each file embeds an <code>environment</code> column matching this schema.
        </p>
      </section>

      <section
        className="animate-rise stagger-2"
        style={{
          display: "grid",
          gap: "1rem",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
        }}
      >
        {EXPORTS.map((item, index) => (
          <article
            key={item.href}
            className={`panel stagger-${index + 1}`}
            style={{
              padding: "1.35rem",
              animation: "rise-in 0.55s ease-out both",
              display: "grid",
              gap: "0.85rem",
              alignContent: "start",
            }}
          >
            <div>
              <p className="eyebrow">CSV</p>
              <h2
                className="h-display"
                style={{ margin: "0.35rem 0 0.45rem", fontSize: "1.4rem" }}
              >
                {item.title}
              </h2>
              <p className="muted" style={{ margin: 0, minHeight: "3.2rem" }}>
                {item.description}
              </p>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: "0.82rem" }}>
              {item.filenameHint.replace("{env}", environment)}
            </p>
            <a className="btn" href={item.href} download>
              Download CSV
            </a>
          </article>
        ))}
      </section>
    </div>
  );
}
