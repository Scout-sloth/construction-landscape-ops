import { sql } from "../db";
import { getActiveEnvironment } from "../environment";
import { ensureSeedData } from "../seed";
import type { Contact, ContactInteraction, FollowUp, PipelineStage } from "../types";

export async function listContacts() {
  await ensureSeedData();
  const environment = await getActiveEnvironment();
  return sql<Contact>(
    `select c.*, cam.name as campaign_name
     from contacts c
     left join campaigns cam
       on cam.id = c.campaign_id and cam.environment = c.environment
     where c.environment = $1
     order by c.updated_at desc`,
    [environment],
  );
}

export async function getContact(id: string) {
  await ensureSeedData();
  const environment = await getActiveEnvironment();
  const rows = await sql<Contact>(
    `select c.*, cam.name as campaign_name
     from contacts c
     left join campaigns cam
       on cam.id = c.campaign_id and cam.environment = c.environment
     where c.id = $1 and c.environment = $2`,
    [id, environment],
  );
  return rows[0] ?? null;
}

export async function listContactsByStage() {
  const contacts = await listContacts();
  const grouped: Record<PipelineStage, Contact[]> = {
    new: [],
    contacted: [],
    qualified: [],
    estimate: [],
    won: [],
    lost: [],
  };
  for (const contact of contacts) {
    grouped[contact.pipeline_stage]?.push(contact);
  }
  return grouped;
}

export async function listFollowUpsForContact(contactId: string) {
  const environment = await getActiveEnvironment();
  return sql<FollowUp>(
    `select * from follow_ups
     where contact_id = $1 and environment = $2
     order by case when status = 'open' then 0 else 1 end,
              due_at nulls last, created_at desc`,
    [contactId, environment],
  );
}

export async function listInteractionsForContact(contactId: string) {
  const environment = await getActiveEnvironment();
  return sql<ContactInteraction>(
    `select i.*
     from contact_interactions i
     inner join contacts c on c.id = i.contact_id
     where i.contact_id = $1 and c.environment = $2
     order by i.occurred_at desc, i.created_at desc`,
    [contactId, environment],
  );
}
