import { sql } from "../db";
import { ensureSeedData } from "../seed";
import type {
  FollowUp,
  Project,
  ProjectStage,
  WorkflowTemplate,
  WorkflowTemplateStage,
} from "../types";

export async function listProjects() {
  await ensureSeedData();
  return sql<Project>(
    `select p.*,
            ct.name as contact_name,
            wt.name as template_name,
            (
              select ps.name from project_stages ps
              where ps.project_id = p.id and ps.status = 'active'
              order by ps.sort_order limit 1
            ) as active_stage
     from projects p
     left join contacts ct on ct.id = p.contact_id
     left join workflow_templates wt on wt.id = p.template_id
     order by p.updated_at desc`,
  );
}

export async function getProject(id: string) {
  await ensureSeedData();
  const rows = await sql<Project>(
    `select p.*,
            ct.name as contact_name,
            wt.name as template_name
     from projects p
     left join contacts ct on ct.id = p.contact_id
     left join workflow_templates wt on wt.id = p.template_id
     where p.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function listProjectStages(projectId: string) {
  return sql<ProjectStage>(
    `select * from project_stages
     where project_id = $1
     order by sort_order asc`,
    [projectId],
  );
}

export async function listFollowUpsForProject(projectId: string) {
  return sql<FollowUp>(
    `select * from follow_ups
     where project_id = $1
     order by case when status = 'open' then 0 else 1 end,
              due_at nulls last, created_at desc`,
    [projectId],
  );
}

export async function listTemplates() {
  await ensureSeedData();
  return sql<WorkflowTemplate>(
    `select * from workflow_templates order by trade, name`,
  );
}

export async function listTemplateStages(templateId: string) {
  return sql<WorkflowTemplateStage>(
    `select * from workflow_template_stages
     where template_id = $1
     order by sort_order asc`,
    [templateId],
  );
}
