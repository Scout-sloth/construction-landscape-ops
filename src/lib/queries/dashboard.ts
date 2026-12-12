import { sql } from "../db";
import { getActiveEnvironment } from "../environment";
import { ensureSeedData } from "../seed";
import type { Contact, FollowUp, Project } from "../types";

export async function getDashboardStats() {
  await ensureSeedData();
  const environment = await getActiveEnvironment();
  const [contacts, projects, campaigns, followUps] = await Promise.all([
    sql<{ count: string }>(
      "select count(*)::text as count from contacts where environment = $1",
      [environment],
    ),
    sql<{ count: string }>(
      "select count(*)::text as count from projects where status = 'active' and environment = $1",
      [environment],
    ),
    sql<{ count: string }>(
      "select count(*)::text as count from campaigns where status = 'active' and environment = $1",
      [environment],
    ),
    sql<{ count: string }>(
      "select count(*)::text as count from follow_ups where status = 'open' and environment = $1",
      [environment],
    ),
  ]);

  const pipeline = await sql<{ pipeline_stage: string; count: string }>(
    `select pipeline_stage, count(*)::text as count
     from contacts
     where status != 'inactive' and environment = $1
     group by pipeline_stage`,
    [environment],
  );

  const recentContacts = await sql<Contact>(
    `select c.*, cam.name as campaign_name
     from contacts c
     left join campaigns cam
       on cam.id = c.campaign_id and cam.environment = c.environment
     where c.environment = $1
     order by c.updated_at desc
     limit 5`,
    [environment],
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
     left join contacts ct
       on ct.id = p.contact_id and ct.environment = p.environment
     left join workflow_templates wt on wt.id = p.template_id
     where p.status = 'active' and p.environment = $1
     order by p.updated_at desc
     limit 5`,
    [environment],
  );

  const openFollowUps = await sql<FollowUp>(
    `select f.*,
            ct.name as contact_name,
            p.name as project_name
     from follow_ups f
     left join contacts ct
       on ct.id = f.contact_id and ct.environment = f.environment
     left join projects p
       on p.id = f.project_id and p.environment = f.environment
     where f.status = 'open' and f.environment = $1
     order by f.due_at nulls last, f.created_at desc
     limit 8`,
    [environment],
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
