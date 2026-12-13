"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { newId } from "@/lib/db";
import { envSql, sharedTables, sql } from "@/lib/repo";
import type { ProjectStatus } from "@/lib/types";

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

export async function createProject(formData: FormData) {
  const viewer = await requireViewer();
  const projectId = newId();
  const templateId = str(formData, "template_id") || null;
  const contactId = str(formData, "contact_id") || null;
  const shared = sharedTables();

  if (contactId) {
    const contact = await envSql<{ id: string }>((t) => ({
      text: `select id from ${t.contacts} where id = $1`,
      params: [contactId],
    }));
    if (!contact[0]) throw new Error("Contact not found in this environment");
  }

  await envSql((t) => ({
    text: `insert into ${t.projects}
      (id, name, contact_id, template_id, address, notes, created_by)
     values ($1,$2,$3,$4,$5,$6,$7)`,
    params: [
      projectId,
      str(formData, "name") || "Untitled project",
      contactId,
      templateId,
      str(formData, "address"),
      str(formData, "notes"),
      viewer.sub,
    ],
  }));

  if (templateId) {
    const stages = await sql<{ name: string; sort_order: number; checklist: string }>(
      `select name, sort_order, checklist from ${shared.workflow_template_stages}
       where template_id = $1 order by sort_order`,
      [templateId],
    );
    for (const [index, stage] of stages.entries()) {
      await envSql((t) => ({
        text: `insert into ${t.project_stages}
          (id, project_id, name, sort_order, status, checklist)
         values ($1,$2,$3,$4,$5,$6)`,
        params: [
          newId(),
          projectId,
          stage.name,
          stage.sort_order,
          index === 0 ? "active" : "pending",
          stage.checklist,
        ],
      }));
    }
  }

  revalidatePath("/");
  revalidatePath("/projects");
  redirect(`/projects/${projectId}`);
}

export async function advanceProjectStage(formData: FormData) {
  await requireViewer();
  const projectId = str(formData, "project_id");
  const stageId = str(formData, "stage_id");

  const project = await envSql<{ id: string }>((t) => ({
    text: `select id from ${t.projects} where id = $1`,
    params: [projectId],
  }));
  if (!project[0]) throw new Error("Project not found in this environment");

  await envSql((t) => ({
    text: `update ${t.project_stages}
           set status = 'done', completed_at = now()
           where id = $1 and project_id = $2`,
    params: [stageId, projectId],
  }));

  const next = await envSql<{ id: string }>((t) => ({
    text: `select id from ${t.project_stages}
           where project_id = $1 and status = 'pending'
           order by sort_order asc
           limit 1`,
    params: [projectId],
  }));

  if (next[0]) {
    await envSql((t) => ({
      text: `update ${t.project_stages} set status = 'active' where id = $1`,
      params: [next[0].id],
    }));
  } else {
    await envSql((t) => ({
      text: `update ${t.projects}
             set status = 'completed', updated_at = now()
             where id = $1`,
      params: [projectId],
    }));
  }

  await envSql((t) => ({
    text: `update ${t.projects} set updated_at = now() where id = $1`,
    params: [projectId],
  }));
  revalidatePath("/");
  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
}

export async function updateProjectStatus(formData: FormData) {
  await requireViewer();
  const id = str(formData, "id");
  const status = str(formData, "status") as ProjectStatus;
  await envSql((t) => ({
    text: `update ${t.projects}
           set status = $2, updated_at = now()
           where id = $1`,
    params: [id, status],
  }));
  revalidatePath("/");
  revalidatePath("/projects");
  revalidatePath(`/projects/${id}`);
}

export async function updateProject(formData: FormData) {
  await requireViewer();
  const id = str(formData, "id");
  const contactId = str(formData, "contact_id") || null;
  const status = str(formData, "status") as ProjectStatus;
  const name = str(formData, "name") || "Untitled project";

  const project = await envSql<{ id: string }>((t) => ({
    text: `select id from ${t.projects} where id = $1`,
    params: [id],
  }));
  if (!project[0]) throw new Error("Project not found in this environment");

  if (contactId) {
    const contact = await envSql<{ id: string }>((t) => ({
      text: `select id from ${t.contacts} where id = $1`,
      params: [contactId],
    }));
    if (!contact[0]) throw new Error("Contact not found in this environment");
  }

  await envSql((t) => ({
    text: `update ${t.projects} set
      name = $2, contact_id = $3, address = $4, notes = $5, status = $6,
      updated_at = now()
     where id = $1`,
    params: [
      id,
      name,
      contactId,
      str(formData, "address"),
      str(formData, "notes"),
      status,
    ],
  }));

  revalidatePath("/");
  revalidatePath("/projects");
  revalidatePath(`/projects/${id}`);
}
