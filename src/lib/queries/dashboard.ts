import { sql } from "../db";
import { ensureSeedData } from "../seed";
import type { Contact, FollowUp, Project } from "../types";

export async function getDashboardStats() {
  await ensureSeedData();
  const [contacts, projects, campaigns, followUps] = await Promise.all([
    sql<{ count: string }>("select count(*)::text as count from contacts"),
    sql<{ count: string }>(
      "select count(*)::text as count from projects where status = 'active'",
    ),
    sql<{ count: string }>(
      "select count(*)::text as count from campaigns where status = 'active'",
    ),
    sql<{ count: string }>(
      "select count(*)::text as count from follow_ups where status = 'open'",
    ),
  ]);

  const pipeline = await sql<{ pipeline_stage: string; count: string }>(
    `select pipeline_stage, count(*)::text as count
     from contacts
     where status != 'inactive'
     group by pipeline_stage`,
  );

  const recentContacts = await sql<Contact>(
    `select c.*, cam.name as campaign_name
     from contacts c
     left join campaigns cam on cam.id = c.campaign_id
     order by c.updated_at desc
     limit 5`,
  );

  const activeProjects = await sql<Project>(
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
     where p.status = 'active'
     order by p.updated_at desc
     limit 5`,
  );

  const openFollowUps = await sql<FollowUp>(
    `select f.*,
            ct.name as contact_name,
            p.name as project_name
     from follow_ups f
     left join contacts ct on ct.id = f.contact_id
     left join projects p on p.id = f.project_id
     where f.status = 'open'
     order by f.due_at nulls last, f.created_at desc
     limit 8`,
  );

  return {
    counts: {
      contacts: Number(contacts[0]?.count ?? 0),
      projects: Number(projects[0]?.count ?? 0),
      campaigns: Number(campaigns[0]?.count ?? 0),
      followUps: Number(followUps[0]?.count ?? 0),
    },
    pipeline,
    recentContacts,
    activeProjects,
    openFollowUps,
  };
}
