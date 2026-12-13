import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { completeFollowUp, createFollowUp } from "@/actions/contacts";
import { advanceProjectStage, updateProject } from "@/actions/projects";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { PageHeader } from "@/components/page-header";
import { formatDate } from "@/lib/format";
import { listContacts } from "@/lib/queries/contacts";
import {
  getProject,
  listFollowUpsForProject,
  listProjectStages,
} from "@/lib/queries/projects";

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<p className="muted">Loading project…</p>}>
      <ProjectDetail id={id} />
    </Suspense>
  );
}

async function ProjectDetail({ id }: { id: string }) {
  await connection();
  const [project, stages, followUps, contacts] = await Promise.all([
    getProject(id),
    listProjectStages(id),
    listFollowUpsForProject(id),
    listContacts(),
  ]);
  if (!project) notFound();

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Projects · Job"
        title={project.name}
        description={`${project.template_name || "Custom workflow"} · ${project.address || "No address"}`}
        actions={
          <Link className="btn btn-secondary" href="/projects">
            All projects
          </Link>
        }
      />

      <section
        style={{ display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: "1rem" }}
      >
        <div className="panel animate-rise" style={{ padding: "1.25rem" }}>
          <div className="row space-between wrap" style={{ marginBottom: "1rem" }}>
            <h2 className="h-display" style={{ margin: 0, fontSize: "1.3rem" }}>
              Stage timeline
            </h2>
            <span className="badge">{project.status}</span>
          </div>
          {stages.length === 0 ? (
            <p className="muted">This project has no stages.</p>
          ) : (
            <div className="stage-rail">
              {stages.map((stage) => (
                <div
                  key={stage.id}
                  className={`stage-item ${stage.status}`}
                >
                  <span className={`dot ${stage.status}`} />
                  <div>
                    <strong>{stage.name}</strong>
                    <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.9rem" }}>
                      {stage.checklist || "No checklist"}
                    </p>
                  </div>
                  <div>
                    {stage.status === "active" ? (
                      <form action={advanceProjectStage} autoComplete="off">
                        <input type="hidden" name="project_id" value={project.id} />
                        <input type="hidden" name="stage_id" value={stage.id} />
                        <button className="btn" type="submit">
                          Complete
                        </button>
                      </form>
                    ) : (
                      <span className="badge badge-muted">{stage.status}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="stack">
          <div className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
            <h2 className="h-display" style={{ margin: "0 0 0.75rem", fontSize: "1.2rem" }}>
              Details
            </h2>
            <p className="muted" style={{ margin: "0 0 1rem", fontSize: "0.9rem" }}>
              Template: {project.template_name || "Custom workflow"}
              {project.contact_id ? (
                <>
                  {" · "}
                  <Link href={`/crm/${project.contact_id}`}>
                    View client
                  </Link>
                </>
              ) : null}
            </p>
            <form action={updateProject} className="stack" autoComplete="off">
              <input type="hidden" name="id" value={project.id} />
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="name">Project name</label>
                  <input
                    id="name"
                    name="name"
                    defaultValue={project.name}
                    required
                    autoComplete="off"
                  />
                </div>
                <div className="field">
                  <label htmlFor="address">Address</label>
                  <input
                    id="address"
                    name="address"
                    defaultValue={project.address}
                    placeholder="Site address"
                    autoComplete="off"
                  />
                </div>
                <div className="field">
                  <label htmlFor="contact_id">Client / lead</label>
                  <select
                    id="contact_id"
                    name="contact_id"
                    defaultValue={project.contact_id ?? ""}
                    autoComplete="off"
                  >
                    <option value="">Unassigned</option>
                    {contacts.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contact.name}
                        {contact.company ? ` · ${contact.company}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="status">Status</label>
                  <select
                    id="status"
                    name="status"
                    defaultValue={project.status}
                    autoComplete="off"
                  >
                    <option value="active">Active</option>
                    <option value="on_hold">On hold</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
              </div>
              <div className="field">
                <label htmlFor="notes">Scope / details</label>
                <textarea
                  id="notes"
                  name="notes"
                  defaultValue={project.notes}
                  placeholder="Scope summary"
                  autoComplete="off"
                />
              </div>
              <div>
                <button className="btn" type="submit">
                  Save changes
                </button>
              </div>
            </form>
          </div>

          <div className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
            <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.2rem" }}>
              Project follow-ups
            </h2>
            <form action={createFollowUp} className="stack" style={{ marginBottom: "1rem" }} autoComplete="off">
              <input type="hidden" name="project_id" value={project.id} />
              <div className="field">
                <label htmlFor="title">Action</label>
                <input id="title" name="title" required placeholder="Confirm material delivery" autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="due_at">Due</label>
                <input id="due_at" name="due_at" type="date" autoComplete="off" />
              </div>
              <button className="btn" type="submit">
                Add follow-up
              </button>
            </form>
            {followUps.length === 0 ? (
              <p className="muted">No follow-ups yet.</p>
            ) : (
              <div className="stack">
                {followUps.map((item) => {
                  const isOpen = item.status === "open";
                  return (
                    <div
                      key={item.id}
                      className="row space-between wrap"
                      style={{
                        padding: "0.65rem 0",
                        borderBottom: "1px solid var(--line)",
                        opacity: isOpen ? 1 : 0.72,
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
                          <span className={isOpen ? "badge" : "badge badge-muted"}>
                            {isOpen ? "open" : "done"}
                          </span>
                          {item.due_at ? <span>due {formatDate(item.due_at)}</span> : null}
                        </p>
                      </div>
                      {isOpen ? (
                        <form action={completeFollowUp} autoComplete="off">
                          <input type="hidden" name="id" value={item.id} />
                          <ConfirmSubmitButton
                            className="btn btn-secondary"
                            label="Mark done"
                            confirmMessage={`Mark “${item.title}” as done?`}
                          />
                        </form>
                      ) : (
                        <span className="muted" style={{ fontSize: "0.85rem" }}>
                          Completed
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
