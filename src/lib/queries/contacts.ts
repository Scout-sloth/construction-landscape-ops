import { sql } from "../db";
import { ensureSeedData } from "../seed";
import type { Contact, ContactInteraction, FollowUp, PipelineStage } from "../types";

export async function listContacts() {
  await ensureSeedData();
  return sql<Contact>(
    `select c.*, cam.name as campaign_name
     from contacts c
     left join campaigns cam on cam.id = c.campaign_id
     order by c.updated_at desc`,
  );
}

export async function getContact(id: string) {
  await ensureSeedData();
  const rows = await sql<Contact>(
    `select c.*, cam.name as campaign_name
     from contacts c
     left join campaigns cam on cam.id = c.campaign_id
     where c.id = $1`,
    [id],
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
  return sql<FollowUp>(
    `select * from follow_ups
     where contact_id = $1
     order by case when status = 'open' then 0 else 1 end,
              due_at nulls last, created_at desc`,
    [contactId],
  );
}

export async function listInteractionsForContact(contactId: string) {
  return sql<ContactInteraction>(
    `select * from contact_interactions
     where contact_id = $1
     order by occurred_at desc, created_at desc`,
    [contactId],
  );
}
