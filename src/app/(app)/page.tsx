import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { completeFollowUp } from "@/actions/contacts";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { PageHeader } from "@/components/page-header";
import { formatDate } from "@/lib/format";
import { getDashboardStats } from "@/lib/queries/dashboard";
import { PIPELINE_STAGES } from "@/lib/types";

export default function HomePage() {
  return (
    <Suspense fallback={<p className="muted">Loading overview…</p>}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  await connection();
  const data = await getDashboardStats();

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Overview"
        title="Job book at a glance"
        description="Track inbound leads, active jobs, and open follow-ups across construction and landscaping."
        actions={
          <>
            <Link className="btn" href="/crm">
              Open CRM
            </Link>
            <Link className="btn btn-secondary" href="/projects">
              View projects
            </Link>
          </>
        }
      />

      <section
        className="animate-rise stagger-1 responsive-4"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: "0.9rem",
        }}
      >
        {[
          { label: "Contacts", value: data.counts.contacts },
          { label: "Active projects", value: data.counts.projects },
          { label: "Live campaigns", value: data.counts.campaigns },
          { label: "Open follow-ups", value: data.counts.followUps },
        ].map((item) => (
          <div key={item.label} className="panel" style={{ padding: "1.1rem 1.2rem" }}>
            <p className="eyebrow">{item.label}</p>
            <p
              className="h-display"
              style={{ margin: "0.4rem 0 0", fontSize: "2rem" }}
            >
              {item.value}
            </p>
          </div>
        ))}
      </section>

      <section
        className="animate-rise stagger-2 panel"
        style={{ padding: "1.25rem" }}
      >
        <div className="row space-between wrap" style={{ marginBottom: "1rem" }}>
          <div>
            <h2 className="h-display" style={{ margin: 0, fontSize: "1.35rem" }}>
              Sales pipeline
            </h2>
            <p className="muted" style={{ margin: "0.25rem 0 0" }}>
              Where prospects sit before they become jobs.
            </p>
          </div>
          <Link className="btn btn-secondary" href="/crm">
            Manage pipeline
          </Link>
        </div>
        <div
          className="responsive-6"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(6, minmax(0, 1fr))",
            gap: "0.65rem",
          }}
        >
          {PIPELINE_STAGES.map((stage) => {
            const count = Number(
              data.pipeline.find((row) => row.pipeline_stage === stage.id)?.count ?? 0,
            );
            return (
              <div
                key={stage.id}
                style={{
                  padding: "0.85rem",
                  borderRadius: 14,
                  background: "rgba(255,255,255,0.65)",
                  border: "1px solid var(--line)",
                }}
              >
                <p className="eyebrow">{stage.label}</p>
                <p className="h-display" style={{ margin: "0.35rem 0 0", fontSize: "1.6rem" }}>
                  {count}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section
        style={{
          display: "grid",
          gridTemplateColumns: "1.1fr 0.9fr",
          gap: "1rem",
        }}
        className="animate-rise stagger-3 responsive-2"
      >
        <div className="panel" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.35rem" }}>
            Active projects
          </h2>
          {data.activeProjects.length === 0 ? (
            <p className="muted">No active projects yet. Convert a won lead or create one.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Stage</th>
                  <th>Client</th>
                </tr>
              </thead>
              <tbody>
                {data.activeProjects.map((project) => (
                  <tr key={project.id}>
                    <td>
                      <Link href={`/projects/${project.id}`}>{project.name}</Link>
                    </td>
                    <td>
                      <span className="badge">{project.active_stage || "Queued"}</span>
                    </td>
                    <td className="muted">{project.contact_name || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="panel" style={{ padding: "1.25rem" }}>
          <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.35rem" }}>
            Follow-ups
          </h2>
          {data.openFollowUps.length === 0 ? (
            <p className="muted">No open follow-ups.</p>
          ) : (
            <div className="stack">
              {data.openFollowUps.map((item) => (
                <div
                  key={item.id}
                  className="row space-between wrap"
                  style={{
                    padding: "0.75rem 0",
                    borderBottom: "1px solid var(--line)",
                  }}
                >
                  <div>
                    <p style={{ margin: 0, fontWeight: 600 }}>{item.title}</p>
                    <p
                      className="muted"
                      style={{
                        margin: "0.35rem 0 0",
                        fontSize: "0.9rem",
                        display: "flex",
                        alignItems: "center",
                        gap: "0.45rem",
                        flexWrap: "wrap",
                      }}
                    >
                      <span className="badge">open</span>
                      <span>{item.contact_name || item.project_name || "Linked record"}</span>
                      {item.due_at ? <span>due {formatDate(item.due_at)}</span> : null}
                    </p>
                  </div>
                  <form action={completeFollowUp} autoComplete="off">
                    <input type="hidden" name="id" value={item.id} />
                    <ConfirmSubmitButton
                      className="btn btn-secondary"
                      label="Mark done"
                      confirmMessage={`Mark “${item.title}” as done?`}
                    />
                  </form>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
