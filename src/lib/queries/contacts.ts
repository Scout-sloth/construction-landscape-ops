import { getActiveEnvironment } from "../environment";
import { envSql } from "../repo";
import { ensureSeedData } from "../seed";
import type { Contact, ContactInteraction, FollowUp, PipelineStage } from "../types";

export async function listContacts() {
  await ensureSeedData();
  return envSql<Contact>((t, environment) => ({
    text: `select c.*, cam.name as campaign_name, $1::text as environment
           from ${t.contacts} c
           left join ${t.campaigns} cam on cam.id = c.campaign_id
           order by c.updated_at desc`,
    params: [environment],
  }));
}

export async function getContact(id: string) {
  await ensureSeedData();
  const rows = await envSql<Contact>((t, environment) => ({
    text: `select c.*, cam.name as campaign_name, $2::text as environment
           from ${t.contacts} c
           left join ${t.campaigns} cam on cam.id = c.campaign_id
           where c.id = $1`,
    params: [id, environment],
  }));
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
  return envSql<FollowUp>(
    (t) => ({
      text: `select *, $2::text as environment
             from ${t.follow_ups}
             where contact_id = $1
             order by case when status = 'open' then 0 else 1 end,
                      due_at nulls last, created_at desc`,
      params: [contactId, environment],
    }),
    environment,
  );
}

export async function listInteractionsForContact(contactId: string) {
  return envSql<ContactInteraction>((t) => ({
    text: `select i.*
           from ${t.contact_interactions} i
           where i.contact_id = $1
           order by i.occurred_at desc, i.created_at desc`,
    params: [contactId],
  }));
}
