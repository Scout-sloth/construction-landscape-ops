import { getActiveEnvironment } from "../environment";
import { envSql, sharedTables, sql } from "../repo";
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
  const shared = sharedTables();
  return envSql<Project>((t, environment) => ({
    text: `select p.*,
            ct.name as contact_name,
            wt.name as template_name,
            $1::text as environment,
            (
              select ps.name from ${t.project_stages} ps
              where ps.project_id = p.id and ps.status = 'active'
              order by ps.sort_order limit 1
            ) as active_stage
     from ${t.projects} p
     left join ${t.contacts} ct on ct.id = p.contact_id
     left join ${shared.workflow_templates} wt on wt.id = p.template_id
     order by p.updated_at desc`,
    params: [environment],
  }));
}

export async function getProject(id: string) {
  await ensureSeedData();
  const shared = sharedTables();
  const rows = await envSql<Project>((t, environment) => ({
    text: `select p.*,
            ct.name as contact_name,
            ct.email as contact_email,
            wt.name as template_name,
            $2::text as environment
     from ${t.projects} p
     left join ${t.contacts} ct on ct.id = p.contact_id
     left join ${shared.workflow_templates} wt on wt.id = p.template_id
     where p.id = $1`,
    params: [id, environment],
  }));
  return rows[0] ?? null;
}

export async function listProjectStages(projectId: string) {
  return envSql<ProjectStage>((t) => ({
    text: `select ps.*
           from ${t.project_stages} ps
           where ps.project_id = $1
           order by ps.sort_order asc`,
    params: [projectId],
  }));
}

export async function listFollowUpsForProject(projectId: string) {
  const environment = await getActiveEnvironment();
  return envSql<FollowUp>(
    (t) => ({
      text: `select *, $2::text as environment
             from ${t.follow_ups}
             where project_id = $1
             order by case when status = 'open' then 0 else 1 end,
                      due_at nulls last, created_at desc`,
      params: [projectId, environment],
    }),
    environment,
  );
}

export async function listTemplates() {
  await ensureSeedData();
  const shared = sharedTables();
  return sql<WorkflowTemplate>(
    `select * from ${shared.workflow_templates} order by trade, name`,
  );
}

export async function listTemplateStages(templateId: string) {
  const shared = sharedTables();
  return sql<WorkflowTemplateStage>(
    `select * from ${shared.workflow_template_stages}
     where template_id = $1
     order by sort_order asc`,
    [templateId],
  );
}
