import { envSql, sharedTables } from "../repo";
import { ensureSeedData } from "../seed";
import type { Contact, FollowUp, Project } from "../types";

export async function getDashboardStats() {
  await ensureSeedData();
  const shared = sharedTables();

  const [contacts, projects, campaigns, followUps] = await Promise.all([
    envSql<{ count: string }>((t) => ({
      text: `select count(*)::text as count from ${t.contacts}`,
    })),
    envSql<{ count: string }>((t) => ({
      text: `select count(*)::text as count from ${t.projects} where status = 'active'`,
    })),
    envSql<{ count: string }>((t) => ({
      text: `select count(*)::text as count from ${t.campaigns} where status = 'active'`,
    })),
    envSql<{ count: string }>((t) => ({
      text: `select count(*)::text as count from ${t.follow_ups} where status = 'open'`,
    })),
  ]);

  const pipeline = await envSql<{ pipeline_stage: string; count: string }>(
    (t) => ({
      text: `select pipeline_stage, count(*)::text as count
             from ${t.contacts}
             where status != 'inactive'
             group by pipeline_stage`,
    }),
  );

  const recentContacts = await envSql<Contact>((t, environment) => ({
    text: `select c.*, cam.name as campaign_name, $1::text as environment
           from ${t.contacts} c
           left join ${t.campaigns} cam on cam.id = c.campaign_id
           order by c.updated_at desc
           limit 5`,
    params: [environment],
  }));

  const activeProjects = await envSql<Project>((t, environment) => ({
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
     where p.status = 'active'
     order by p.updated_at desc
     limit 5`,
    params: [environment],
  }));

  const openFollowUps = await envSql<FollowUp>((t, environment) => ({
    text: `select f.*,
            ct.name as contact_name,
            p.name as project_name,
            $1::text as environment
     from ${t.follow_ups} f
     left join ${t.contacts} ct on ct.id = f.contact_id
     left join ${t.projects} p on p.id = f.project_id
     where f.status = 'open'
     order by f.due_at nulls last, f.created_at desc
     limit 8`,
    params: [environment],
  }));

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
