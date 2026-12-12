import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { createProject } from "@/actions/projects";
import { PageHeader } from "@/components/page-header";
import { listContacts } from "@/lib/queries/contacts";
import { listProjects, listTemplates } from "@/lib/queries/projects";

export default function ProjectsPage() {
  return (
    <Suspense fallback={<p className="muted">Loading projects…</p>}>
      <ProjectsContent />
    </Suspense>
  );
}

async function ProjectsContent() {
  await connection();
  const [projects, templates, contacts] = await Promise.all([
    listProjects(),
    listTemplates(),
    listContacts(),
  ]);

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Projects"
        title="Lifecycle workflows"
        description="Apply construction or landscaping stage templates and advance jobs from inquiry to completion."
      />

      <section className="panel animate-rise" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          New project
        </h2>
        <form action={createProject} className="stack" autoComplete="off">
          <div className="form-grid">
            <div className="field">
              <label htmlFor="name">Project name</label>
              <input id="name" name="name" required placeholder="Patio rebuild" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="address">Address</label>
              <input id="address" name="address" placeholder="Site address" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="contact_id">Client / lead</label>
              <select id="contact_id" name="contact_id" defaultValue="" autoComplete="off">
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
              <label htmlFor="template_id">Stage template</label>
              <select id="template_id" name="template_id" required defaultValue="" autoComplete="off">
                <option value="" disabled>
                  Select template
                </option>
                {templates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name} ({template.trade})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="notes">Notes</label>
            <textarea id="notes" name="notes" placeholder="Scope summary" autoComplete="off" />
          </div>
          <div>
            <button className="btn" type="submit">
              Create project
            </button>
          </div>
        </form>
      </section>

      <section className="panel animate-rise stagger-1" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 1rem", fontSize: "1.3rem" }}>
          All projects
        </h2>
        {projects.length === 0 ? (
          <p className="muted">No projects yet.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>Active stage</th>
                <th>Template</th>
                <th>Client</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((project) => (
                <tr key={project.id}>
                  <td>
                    <Link href={`/projects/${project.id}`}>{project.name}</Link>
                  </td>
                  <td>
                    <span className="badge">{project.status}</span>
                  </td>
                  <td>{project.active_stage || "—"}</td>
                  <td className="muted">{project.template_name || "—"}</td>
                  <td className="muted">{project.contact_name || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="panel animate-rise stagger-2" style={{ padding: "1.25rem" }}>
        <h2 className="h-display" style={{ margin: "0 0 0.5rem", fontSize: "1.3rem" }}>
          Reusable templates
        </h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Seeded construction and landscaping lifecycles ready to apply to new jobs.
        </p>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: "0.85rem",
            marginTop: "1rem",
          }}
        >
          {templates.map((template) => (
            <div
              key={template.id}
              style={{
                padding: "1rem",
                borderRadius: 14,
                border: "1px solid var(--line)",
                background: "rgba(255,255,255,0.7)",
              }}
            >
              <p className="eyebrow">{template.trade}</p>
              <h3 className="h-display" style={{ margin: "0.35rem 0", fontSize: "1.15rem" }}>
                {template.name}
              </h3>
              <p className="muted" style={{ margin: 0 }}>
                {template.description}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
