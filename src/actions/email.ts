"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { newId } from "@/lib/db";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { envSql } from "@/lib/repo";

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function textToHtml(text: string): string {
  return `<p>${escapeHtml(text).replaceAll("\n", "<br />")}</p>`;
}

type ContactRecipient = {
  id: string;
  name: string;
  email: string;
};

async function loadContactRecipient(
  contactId: string,
): Promise<ContactRecipient | null> {
  const contacts = await envSql<ContactRecipient>((t) => ({
    text: `select id, name, email from ${t.contacts} where id = $1`,
    params: [contactId],
  }));
  return contacts[0] ?? null;
}

async function logEmailInteraction(
  contactId: string,
  to: string,
  subject: string,
  messageId: string,
  createdBy: string,
) {
  await envSql((t) => ({
    text: `insert into ${t.contact_interactions}
      (id, contact_id, type, occurred_at, summary, created_by)
     values ($1,$2,'email',$3,$4,$5)`,
    params: [
      newId(),
      contactId,
      new Date().toISOString(),
      `Sent email to ${to}: ${subject} (id ${messageId})`,
      createdBy,
    ],
  }));
}

async function deliverToContact(input: {
  contact: ContactRecipient;
  subject: string;
  body: string;
  createdBy: string;
}): Promise<{ ok: true; messageId: string } | { ok: false; error: string }> {
  const to = input.contact.email.trim();
  if (!to) {
    return { ok: false, error: "missing_to" };
  }

  try {
    const result = await sendEmail({
      to,
      subject: input.subject,
      text: input.body,
      html: textToHtml(input.body),
    });
    await logEmailInteraction(
      input.contact.id,
      to,
      input.subject,
      result.id,
      input.createdBy,
    );
    return { ok: true, messageId: result.id };
  } catch (err) {
    const sendError = err instanceof Error ? err.message : "send_failed";
    // Never log API keys; provider messages only.
    console.error("[email] send failed:", sendError);
    return { ok: false, error: "send_failed" };
  }
}

/** Production send from a client detail page. Recipient is always contact.email. */
export async function sendContactEmail(formData: FormData) {
  const viewer = await requireViewer();
  const contactId = str(formData, "contact_id");
  if (!contactId) throw new Error("Contact is required");

  if (!isEmailConfigured()) {
    redirect(`/crm/${contactId}?email=error&reason=not_configured`);
  }

  const contact = await loadContactRecipient(contactId);
  if (!contact) throw new Error("Contact not found in this environment");

  const subject = str(formData, "subject");
  const body = str(formData, "body");

  if (!contact.email.trim()) {
    redirect(`/crm/${contactId}?email=error&reason=missing_to`);
  }
  if (!subject || !body) {
    redirect(`/crm/${contactId}?email=error&reason=missing_fields`);
  }

  const result = await deliverToContact({
    contact,
    subject,
    body,
    createdBy: viewer.sub,
  });

  if (!result.ok) {
    redirect(`/crm/${contactId}?email=error&reason=${result.error}`);
  }

  revalidatePath("/crm");
  revalidatePath(`/crm/${contactId}`);
  redirect(`/crm/${contactId}?email=sent`);
}

/**
 * Campaign send: pick one or more clients; each To address is loaded from
 * that client record's email field (never free-typed).
 */
export async function sendCampaignEmails(formData: FormData) {
  const viewer = await requireViewer();
  const campaignId = str(formData, "campaign_id");
  if (!campaignId) throw new Error("Campaign is required");

  if (!isEmailConfigured()) {
    redirect(`/campaigns/${campaignId}?email=error&reason=not_configured`);
  }

  const subject = str(formData, "subject");
  const body = str(formData, "body");
  const contactIds = formData
    .getAll("contact_ids")
    .map((value) => String(value).trim())
    .filter(Boolean);

  if (contactIds.length === 0) {
    redirect(`/campaigns/${campaignId}?email=error&reason=missing_clients`);
  }
  if (!subject || !body) {
    redirect(`/campaigns/${campaignId}?email=error&reason=missing_fields`);
  }

  let sent = 0;
  let failed = 0;
  let missingTo = 0;

  for (const contactId of contactIds) {
    const contact = await loadContactRecipient(contactId);
    if (!contact) {
      failed += 1;
      continue;
    }
    if (!contact.email.trim()) {
      missingTo += 1;
      continue;
    }
    const result = await deliverToContact({
      contact,
      subject,
      body,
      createdBy: viewer.sub,
    });
    if (result.ok) {
      sent += 1;
      revalidatePath(`/crm/${contact.id}`);
    } else {
      failed += 1;
    }
  }

  revalidatePath("/crm");
  revalidatePath(`/campaigns/${campaignId}`);

  if (sent === 0) {
    const reason =
      missingTo > 0 && failed === 0 ? "missing_to" : "send_failed";
    redirect(`/campaigns/${campaignId}?email=error&reason=${reason}`);
  }

  redirect(
    `/campaigns/${campaignId}?email=sent&sent=${sent}&failed=${failed}`,
  );
}

/**
 * Project send when the job is linked to a client. Recipient is that
 * client's record email — never a free-typed address.
 */
export async function sendProjectEmail(formData: FormData) {
  const viewer = await requireViewer();
  const projectId = str(formData, "project_id");
  if (!projectId) throw new Error("Project is required");

  if (!isEmailConfigured()) {
    redirect(`/projects/${projectId}?email=error&reason=not_configured`);
  }

  const projects = await envSql<{
    id: string;
    contact_id: string | null;
  }>((t) => ({
    text: `select id, contact_id from ${t.projects} where id = $1`,
    params: [projectId],
  }));
  const project = projects[0];
  if (!project) throw new Error("Project not found in this environment");

  if (!project.contact_id) {
    redirect(`/projects/${projectId}?email=error&reason=no_client`);
  }

  const contact = await loadContactRecipient(project.contact_id);
  if (!contact) {
    redirect(`/projects/${projectId}?email=error&reason=no_client`);
  }

  const subject = str(formData, "subject");
  const body = str(formData, "body");

  if (!contact.email.trim()) {
    redirect(`/projects/${projectId}?email=error&reason=missing_to`);
  }
  if (!subject || !body) {
    redirect(`/projects/${projectId}?email=error&reason=missing_fields`);
  }

  const result = await deliverToContact({
    contact,
    subject,
    body,
    createdBy: viewer.sub,
  });

  if (!result.ok) {
    redirect(`/projects/${projectId}?email=error&reason=${result.error}`);
  }

  revalidatePath("/crm");
  revalidatePath(`/crm/${contact.id}`);
  revalidatePath(`/projects/${projectId}`);
  redirect(`/projects/${projectId}?email=sent`);
}

/**
 * Admin Integrations test: still requires picking a client so the To
 * address always comes from a contact record email field.
 */
export async function sendTestEmail(formData: FormData) {
  const viewer = await requireViewer();

  if (!isEmailConfigured()) {
    redirect("/integrations?email=error&reason=not_configured");
  }

  const contactId = str(formData, "contact_id");
  if (!contactId) {
    redirect("/integrations?email=error&reason=missing_clients");
  }

  const contact = await loadContactRecipient(contactId);
  if (!contact) {
    redirect("/integrations?email=error&reason=missing_clients");
  }

  const subject = str(formData, "subject") || "Plotline admin test email";
  const body =
    str(formData, "body") ||
    "This is an admin test message from Plotline Integrations.";

  if (!contact.email.trim()) {
    redirect("/integrations?email=error&reason=missing_to");
  }

  const result = await deliverToContact({
    contact,
    subject,
    body,
    createdBy: viewer.sub,
  });

  if (!result.ok) {
    redirect(`/integrations?email=error&reason=${result.error}`);
  }

  console.info("[email] admin test send ok, message id:", result.messageId);
  revalidatePath("/integrations");
  revalidatePath(`/crm/${contact.id}`);
  redirect("/integrations?email=sent");
}
