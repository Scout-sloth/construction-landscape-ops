"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { newId } from "@/lib/db";
import { parseAudienceUpload } from "@/lib/parse-audience-spreadsheet";
import { envSql } from "@/lib/repo";
import type { AudienceSourceKind, IntegrationKey } from "@/lib/types";

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function revalidateAudiences(audienceId?: string) {
  revalidatePath("/assets");
  if (audienceId) revalidatePath(`/assets/audiences/${audienceId}`);
}

async function insertAudienceMembers(
  audienceId: string,
  members: { contact_id: string | null; email: string; display_name: string }[],
) {
  for (const member of members) {
    await envSql((t) => ({
      text: `insert into ${t.audience_members}
        (id, audience_id, contact_id, email, display_name)
       values ($1, $2, $3, $4, $5)`,
      params: [
        newId(),
        audienceId,
        member.contact_id,
        member.email,
        member.display_name,
      ],
    }));
  }
}

export async function createAudienceFromCrm(formData: FormData) {
  const viewer = await requireViewer();
  const name = str(formData, "name") || "Untitled audience";
  const description = str(formData, "description");
  const contactIds = formData.getAll("contact_id").map((v) => String(v).trim()).filter(Boolean);

  if (contactIds.length === 0) {
    throw new Error("Select at least one CRM client.");
  }

  const contacts = await envSql<{
    id: string;
    name: string;
    email: string;
  }>((t) => ({
    text: `select id, name, email from ${t.contacts} where id = any($1::text[])`,
    params: [contactIds],
  }));

  const audienceId = newId();
  await envSql((t) => ({
    text: `insert into ${t.audiences}
      (id, name, description, source_kind, source_meta, created_by)
     values ($1, $2, $3, 'manual_crm', $4::jsonb, $5)`,
    params: [
      audienceId,
      name,
      description,
      JSON.stringify({ selected_contact_ids: contacts.map((c) => c.id) }),
      viewer.sub,
    ],
  }));

  await insertAudienceMembers(
    audienceId,
    contacts.map((c) => ({
      contact_id: c.id,
      email: c.email.trim().toLowerCase(),
      display_name: c.name,
    })),
  );

  revalidateAudiences(audienceId);
  redirect(`/assets/audiences/${audienceId}`);
}

export async function createAudienceFromExcel(formData: FormData) {
  const viewer = await requireViewer();
  const name = str(formData, "name") || "Imported audience";
  const description = str(formData, "description");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    throw new Error("Choose an Excel or CSV file to upload.");
  }

  const bytes = await file.arrayBuffer();
  const parsed = parseAudienceUpload(bytes, file.name || "upload.xlsx");
  if (parsed.rows.length === 0) {
    throw new Error("No valid email rows found in the file.");
  }

  const crmByEmail = await envSql<{ id: string; email: string; name: string }>((t) => ({
    text: `select id, lower(trim(email)) as email, name from ${t.contacts}
           where trim(email) <> ''`,
  }));
  const emailToContact = new Map(
    crmByEmail.map((row) => [row.email, { id: row.id, name: row.name }]),
  );

  const members = parsed.rows.map((row) => {
    const match = emailToContact.get(row.email);
    return {
      contact_id: match?.id ?? null,
      email: row.email,
      display_name: row.displayName || match?.name || row.email,
    };
  });

  const audienceId = newId();
  await envSql((t) => ({
    text: `insert into ${t.audiences}
      (id, name, description, source_kind, source_meta, created_by)
     values ($1, $2, $3, 'excel', $4::jsonb, $5)`,
    params: [
      audienceId,
      name,
      description,
      JSON.stringify({
        filename: parsed.filename,
        row_count: parsed.rows.length,
        skipped_rows: parsed.skipped,
        headers: parsed.headers,
      }),
      viewer.sub,
    ],
  }));

  await insertAudienceMembers(audienceId, members);
  revalidateAudiences(audienceId);
  redirect(`/assets/audiences/${audienceId}`);
}

const AUDIENCE_INTEGRATION_KEYS = new Set<IntegrationKey>(["sms", "sharepoint"]);

export async function createAudienceFromIntegration(formData: FormData) {
  const viewer = await requireViewer();
  const name = str(formData, "name") || "Integration audience";
  const description = str(formData, "description");
  const integrationKey = str(formData, "integration_key") as IntegrationKey;

  if (!AUDIENCE_INTEGRATION_KEYS.has(integrationKey)) {
    throw new Error(
      "Only SMS and SharePoint integration stubs can define audiences for now.",
    );
  }

  const audienceId = newId();
  await envSql((t) => ({
    text: `insert into ${t.audiences}
      (id, name, description, source_kind, integration_key, integration_status, source_meta, created_by)
     values ($1, $2, $3, 'integration', $4, 'stub', $5::jsonb, $6)`,
    params: [
      audienceId,
      name,
      description,
      integrationKey,
      JSON.stringify({ connector: integrationKey, live_import: false }),
      viewer.sub,
    ],
  }));

  revalidateAudiences(audienceId);
  redirect(`/assets/audiences/${audienceId}`);
}

export async function deleteAudience(formData: FormData) {
  await requireViewer();
  const id = str(formData, "id");
  if (!id) throw new Error("Audience id is required");

  await envSql((t) => ({
    text: `delete from ${t.audiences} where id = $1`,
    params: [id],
  }));

  revalidateAudiences();
  redirect("/assets");
}