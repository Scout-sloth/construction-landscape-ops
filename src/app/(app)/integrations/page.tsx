import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { listIntegrations } from "@/lib/queries/integrations";

export default function IntegrationsPage() {
  return (
    <Suspense fallback={<p className="muted">Loading integrations…</p>}>
      <IntegrationsContent />
    </Suspense>
  );
}

async function IntegrationsContent() {
  await connection();
  const integrations = await listIntegrations();

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Integrations"
        title="Platform stubs"
        description="MVP1 reserves connector surfaces for email, SMS, and SharePoint. Live providers come later."
      />

      <section
        className="animate-rise responsive-3"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: "1rem",
        }}
      >
        {integrations.map((item, index) => (
          <article
            key={item.id}
            className={`panel stagger-${index + 1}`}
            style={{ padding: "1.35rem", animation: "rise-in 0.55s ease-out both" }}
          >
            <p className="eyebrow">{item.key}</p>
            <h2 className="h-display" style={{ margin: "0.4rem 0", fontSize: "1.45rem" }}>
              {item.name}
            </h2>
            <p className="muted" style={{ minHeight: "3.2rem" }}>
              {item.description}
            </p>
            <div className="row space-between wrap" style={{ marginTop: "1.1rem" }}>
              <span className="badge badge-warn">Coming later</span>
              <button className="btn btn-secondary" type="button" disabled>
                Connect
              </button>
            </div>
          </article>
        ))}
      </section>

      <section className="panel animate-rise stagger-3" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.25rem" }}>
          What this module is for
        </h2>
        <p className="muted" style={{ margin: 0, maxWidth: 720 }}>
          Keep outbound messaging and document sync behind a single integration layer so CRM
          follow-ups and project folders can plug in without rewriting core workflows. No live
          API keys or provider traffic in MVP1.
        </p>
      </section>
    </div>
  );
}
