"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { newId, sql } from "@/lib/db";
import { getActiveEnvironment } from "@/lib/environment";
import type { ProjectStatus } from "@/lib/types";

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

export async function createProject(formData: FormData) {
  const viewer = await requireViewer();
  const environment = await getActiveEnvironment();
  const projectId = newId();
  const templateId = str(formData, "template_id") || null;
  const contactId = str(formData, "contact_id") || null;

  if (contactId) {
    const contact = await sql<{ id: string }>(
      `select id from contacts where id = $1 and environment = $2`,
      [contactId, environment],
    );
    if (!contact[0]) throw new Error("Contact not found in this environment");
  }

  await sql(
    `insert into projects
      (id, name, contact_id, template_id, address, notes, environment, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      projectId,
      str(formData, "name") || "Untitled project",
      contactId,
      templateId,
      str(formData, "address"),
      str(formData, "notes"),
      environment,
      viewer.sub,
    ],
  );

  if (templateId) {
    const stages = await sql<{ name: string; sort_order: number; checklist: string }>(
      `select name, sort_order, checklist from workflow_template_stages
       where template_id = $1 order by sort_order`,
      [templateId],
    );
    for (const [index, stage] of stages.entries()) {
      await sql(
        `insert into project_stages
          (id, project_id, name, sort_order, status, checklist)
         values ($1,$2,$3,$4,$5,$6)`,
        [
          newId(),
          projectId,
          stage.name,
          stage.sort_order,
          index === 0 ? "active" : "pending",
          stage.checklist,
        ],
      );
    }
  }

  revalidatePath("/");
  revalidatePath("/projects");
  redirect(`/projects/${projectId}`);
}

export async function advanceProjectStage(formData: FormData) {
  await requireViewer();
  const environment = await getActiveEnvironment();
  const projectId = str(formData, "project_id");
  const stageId = str(formData, "stage_id");

  const project = await sql<{ id: string }>(
    `select id from projects where id = $1 and environment = $2`,
    [projectId, environment],
  );
  if (!project[0]) throw new Error("Project not found in this environment");

  await sql(
    `update project_stages
     set status = 'done', completed_at = now()
     where id = $1 and project_id = $2`,
    [stageId, projectId],
  );

  const next = await sql<{ id: string }>(
    `select id from project_stages
     where project_id = $1 and status = 'pending'
     order by sort_order asc
     limit 1`,
    [projectId],
  );

  if (next[0]) {
    await sql(
      `update project_stages set status = 'active' where id = $1`,
      [next[0].id],
    );
  } else {
    await sql(
      `update projects
       set status = 'completed', updated_at = now()
       where id = $1 and environment = $2`,
      [projectId, environment],
    );
  }

  await sql(
    `update projects set updated_at = now() where id = $1 and environment = $2`,
    [projectId, environment],
  );
  revalidatePath("/");
  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
}

export async function updateProjectStatus(formData: FormData) {
  await requireViewer();
  const environment = await getActiveEnvironment();
  const id = str(formData, "id");
  const status = str(formData, "status") as ProjectStatus;
  await sql(
    `update projects
     set status = $2, updated_at = now()
     where id = $1 and environment = $3`,
    [id, status, environment],
  );
  revalidatePath("/");
  revalidatePath("/projects");
  revalidatePath(`/projects/${id}`);
}
